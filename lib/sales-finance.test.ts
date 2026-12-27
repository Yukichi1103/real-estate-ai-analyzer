import { expect, test } from "vitest";
import { emptySalesLoan, financingPlans, firstYearPayments, purchaseRepaymentScenarios, repaymentRatio, salesFunding, taxComparison } from "./sales-finance";
import { compareRepayment, monthKey } from "./repayment-strategy";
import type { TaxCustomer, TaxPurchase } from "./customer-tax";

const purchase: TaxPurchase = {name:"架空",startMonth:"2027-01",price:2_000_000,costs:100_000,
  annualRent:1_440_000,annualExpenses:240_000,loan:1_500_000,rate:null,years:null,
  loans:[{loan:1_200_000,rate:0,years:1},{loan:300_000,rate:0,years:1}],
  tax:{building:600_000,life:10,deductibleExpenses:240_000,landInterestPercent:30}};
const customer: TaxCustomer = {salary:6_000_000,social:800_000,otherIncome:0,otherLocal:0,otherNational:0,dependents:[0,0,0,0],spouseIncome:null,spouseSenior:false};

test.each(financingPlans)("%s の評価差額・自己資金・融資上限", (_name, _bank, secondary) => {
  const funding=salesFunding(24_000_000,800_000,19_000_000,!!secondary,emptySalesLoan,emptySalesLoan)!;
  expect(funding.mainLoan).toBe(19_000_000);
  expect(funding.secondaryExpected).toBe(secondary ? 5_000_000 : 0);
  expect(funding.equity).toBe(secondary ? 800_000 : 5_800_000);
  const limited=salesFunding(24_000_000,800_000,19_000_000,!!secondary,{ ...emptySalesLoan,limit:18_000_000 },
    { ...emptySalesLoan,limit:2_000_000 })!;
  expect(limited.capShortfall).toBe(secondary ? 4_000_000 : 1_000_000);
  expect(limited.equity).toBe(secondary ? 4_800_000 : 6_800_000);
  expect(salesFunding(24_000_000,0,26_000_000,!!secondary,emptySalesLoan,emptySalesLoan)!.secondaryLoan).toBe(0);
});

test("評価と実行額を分け、過大借入・空欄を検出する",()=>{
  expect(salesFunding(100,20,60,true,{...emptySalesLoan,amount:50},{...emptySalesLoan,amount:35})?.equity).toBe(35);
  expect(salesFunding(100,20,60,true,{...emptySalesLoan,amount:80},{...emptySalesLoan,amount:35})?.invalid).toBe(true);
  expect(salesFunding(100,20,null,true,emptySalesLoan,emptySalesLoan)).toBeNull();
  expect(salesFunding(100,20,null,true,{...emptySalesLoan,amount:50,limit:40},{...emptySalesLoan,amount:35})).toMatchObject({
    mainExpected:null,secondaryExpected:null,total:85,equity:35,approvalAboveLimit:true,
  });
  expect(repaymentRatio(6_000_000,null,1_200_000)).toBeNull();
  expect(repaymentRatio(6_000_000,300_000,1_500_000)).toBe(30);
});

test("物件CFを二重計上せず、主融資と補完が共に完済した後の月から連鎖する",()=>{
  const first={...purchase,loan:240_000,loans:[{loan:120_000,rate:0,years:1},{loan:120_000,rate:0,years:2}]};
  const second={...purchase,startMonth:"2027-02",loan:1_200_000,loans:[{loan:1_200_000,rate:0,years:10}]};
  const base=compareRepayment([first,second],"通常",0,0);
  const linked=compareRepayment([first,second],"完済物件連鎖",100,0);
  expect(firstYearPayments(first)).toEqual([120_000,60_000]);
  expect(base.months[0].rent).toBe(120_000);
  expect(base.months[0].payment).toBe(15_000);
  expect(base.months[1].rent).toBe(240_000);
  expect(base.states[0].paidOff).toBe(monthKey("2028-12"));
  expect(linked.months.slice(0,24).every((row)=>row.automaticPrincipal===0)).toBe(true);
  expect(linked.months[24].automaticPrincipal).toBeGreaterThan(0);
  expect(linked.states[1].paidOff!).toBeLessThan(base.states[1].paidOff!);
  expect(taxComparison(customer,[first,second],base)[0].cashAfterTax).toBeCloseTo(
    base.months.slice(0,12).reduce((sum,row)=>sum+row.cashFlow,0)-taxComparison(customer,[first,second],base)[0].delta);
});

test("通常返済の利息と税務の物件集計に補完融資を含める",()=>{
  const p={...purchase,loans:[{loan:1_200_000,rate:2,years:10},{loan:300_000,rate:10,years:3}]};
  const base=compareRepayment([p],"通常",0,0);
  expect(base.months[0].interestByProperty[0]).toBeCloseTo(4500);
  const tax=taxComparison(customer,[p],base);
  expect(tax[0].interest).toBeCloseTo(base.months.slice(0,12).reduce((sum,row)=>sum+row.interestByProperty[0],0));
});

test.each([1,2,3])("%i戸で現金・入力期間の融資・繰り上げの元利と35年資金収支を比較", count=>{
  const properties=Array.from({length:count},(_,i):TaxPurchase=>({
    ...purchase,startMonth:i===0?"2027-01":"2027-07",
    loans:[{loan:1_200_000,rate:2,years:10,extras:[{month:"2028-01",amount:500_000,repeat:"一回"}]},
      {loan:300_000,rate:0,years:3}],
  }));
  const [cash,standard,early]=purchaseRepaymentScenarios(properties,customer,500_000);
  expect(cash.loan).toBe(0);
  expect(cash.monthly).toBe(0);
  expect(cash.result.interest).toBe(0);
  expect(cash.equity-standard.equity).toBe(1_500_000*count);
  expect(standard.result.states[0].loans.map(l=>l.term)).toEqual([120,36]);
  expect(early.result.states[0].loans.map(l=>l.term)).toEqual([120,36]);
  expect(early.extra).toBeGreaterThan(0);
  expect(early.interestSaved).toBeGreaterThan(0);
  for (const scenario of [cash,standard,early]) {
    const equity=scenario.result.months.slice(0,420).reduce((sum,m)=>sum+m.equity,0);
    expect(scenario.years[34].capitalAfter).toBeCloseTo(scenario.years[34].afterAccumulated!-equity);
    expect(scenario.years[34].capitalBefore).toBeCloseTo(scenario.years[34].accumulated-equity);
  }
});

test.each(financingPlans)("%s の元利均等返済を独立式で照合",(_name,_bank,secondary)=>{
 const main={loan:19_250_000,rate:2.73,years:35};
 const supplement={loan:4_750_000,rate:4.19,years:12};
 const loans=secondary?[main,supplement]:[main];
 const model={...purchase,loan:loans.reduce((sum,loan)=>sum+loan.loan,0),loans};
 const expected=loans.map(({loan,rate,years})=>{
   const r=rate/1200;
   return loan*r/(1-Math.pow(1+r,-years*12));
 });
 const result=compareRepayment([model],"通常",0,0);
 expect(result.months[0].payment).toBeCloseTo(expected.reduce((a,b)=>a+b,0),6);
 expect(result.interest).toBeCloseTo(loans.reduce((sum,loan,i)=>sum+expected[i]*loan.years*12-loan.loan,0),4);
 expect(result.lastPayoff).toBe(monthKey(model.startMonth)+419);
});
