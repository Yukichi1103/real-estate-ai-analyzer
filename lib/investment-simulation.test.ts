import{describe,expect,it}from"vitest";import{defaultInvestmentInput,incomeTax,loanSchedule,simulateInvestment,usedUsefulLife}from"./investment-simulation";

it("applies a variable rate from the chosen month and preserves fixed rates", () => {
  const loan = { ...defaultInvestmentInput.loans[0], principal: 120_000, annualRate: 0,
    years: 2, method: "equalPrincipal" as const, rateRise: 12, rateResetMonth: 12 };
  const variable = loanSchedule({ ...loan, rateType: "variable" });
  expect(variable[0].interest).toBeCloseTo(650);
  expect(variable[1].balance).toBe(0);
  expect(loanSchedule({ ...loan, rateType: "fixed" })[0].interest).toBe(0);
});

it("reconciles an early exit with residual debt and a sale loss", () => {
  const input = { ...defaultInvestmentInput, years: 5, salePriceChange: -12, discountRate: 0 };
  const result = simulateInvestment(input);
  const last = result.years[4];
  expect(last.loanBalance).toBeGreaterThan(0);
  expect(last.saleTax).toBe(0);
  expect(last.saleNet).toBeCloseTo(last.estimatedSalePrice * (1 - input.saleCostRate / 100) - last.loanBalance);
  expect(result.npv).toBeCloseTo(last.saleProfitAfterTax);
});

it("reconciles an early repayment and a 50-year loan through maturity", () => {
  const base = { ...defaultInvestmentInput.loans[0], principal: 600_000, annualRate: 0 };
  const first = { ...base, years: 1, prepayments: [{ month: 1, amount: 550_000 }] };
  const second = { ...base, id: "second", years: 50 };
  const result = simulateInvestment({ ...defaultInvestmentInput, years: 50, loans: [first, second] });
  expect(result.loanSchedules[first.id][0].balance).toBe(0);
  expect(result.years[0].loanBalance).toBeCloseTo(588_000);
  expect(result.years[49].loanBalance).toBe(0);
  expect(result.years.reduce((total, year) => total + year.principal, 0)).toBeCloseTo(1_200_000);
  expect(loanSchedule({ ...base, principal: 0 })).toEqual([]);
});
describe("investment simulation",()=>{it("handles zero interest",()=>{const s=loanSchedule({...defaultInvestmentInput.loans[0],principal:12000000,annualRate:0,years:1});expect(s[0].interest).toBe(0);expect(s[0].principal).toBeCloseTo(12000000)});it("handles 100 percent vacancy as a loss",()=>{const r=simulateInvestment({...defaultInvestmentInput,vacancyRate:100});expect(r.years[0].effectiveRent).toBe(0);expect(r.years[0].cashFlow).toBeLessThan(0)});it("supports multiple loans and repairs",()=>{const second={...defaultInvestmentInput.loans[0],id:"2",principal:2000000,method:"equalPrincipal" as const};const r=simulateInvestment({...defaultInvestmentInput,loans:[defaultInvestmentInput.loans[0],second],majorRepairs:[{year:2,amount:10000000}]});expect(r.loanAmount).toBe(56000000);expect(r.years[1].majorRepair).toBe(10000000)});it("stops depreciation",()=>{const r=simulateInvestment({...defaultInvestmentInput,usefulLife:2,years:3});expect(r.years[2].depreciation).toBe(0)});it("uses progressive tax",()=>{expect(incomeTax(5000000)).toBe(572500);expect(incomeTax(10000000)).toBe(1764000)});it("uses used asset life floor",()=>expect(usedUsefulLife("wood",40)).toBe(4));it("separates principal from deductible income",()=>{const r=simulateInvestment(defaultInvestmentInput);expect(r.years[0].realEstateIncome).toBeCloseTo(r.years[0].effectiveRent-r.years[0].operatingExpense-r.years[0].interest-r.years[0].depreciation)})});
