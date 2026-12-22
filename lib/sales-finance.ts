import { compareRepayment, monthKey, type RepaymentLoan, type RepaymentPurchase } from "./repayment-strategy";
import { loanSchedule } from "./investment-simulation";
import { annualTaxImpact, conservativeTaxReserve, type TaxCustomer, type TaxPurchase } from "./customer-tax";

export const financingPlans = [
  ["SBJのみ", "SBJ", null], ["SBJ＋アプラス", "SBJ", "アプラス"],
  ["滋賀＋滋賀無担保", "滋賀", "滋賀無担保"], ["滋賀＋アプラス", "滋賀", "アプラス"],
  ["UIのみ", "UI", null], ["UI＋アプラス", "UI", "アプラス"],
  ["楽天のみ", "楽天", null], ["楽天＋アプラス", "楽天", "アプラス"],
] as const;
export type SalesLoanInput = { amount: number | null; limit: number | null; rate: number | null; years: number | null };
export const emptySalesLoan: SalesLoanInput = { amount: null, limit: null, rate: null, years: null };
export const loanReady = (loan: RepaymentLoan) => loan.loan === 0 || (loan.loan != null && loan.rate != null && loan.rate >= 0 && loan.rate <= 100 &&
  loan.years != null && Number.isInteger(loan.years) && loan.years >= 1 && loan.years <= 50);
const nonnegative = (value: number | null): value is number => value != null && Number.isFinite(value) && value >= 0;

export function salesFunding(price: number | null, expenses: number | null, evaluation: number | null, supplement: boolean,
  main: SalesLoanInput, secondary: SalesLoanInput) {
  if (!nonnegative(price) || price === 0) return null;
  const mainExpected = nonnegative(evaluation) ? Math.min(evaluation, price) : null;
  const secondaryExpected = !supplement ? 0 : nonnegative(evaluation) ? Math.max(0, price - evaluation) : null;
  if ((main.amount ?? mainExpected) == null || (supplement && (secondary.amount ?? secondaryExpected) == null)) return null;
  const cap = (amount: number, limit: number | null) => nonnegative(limit) ? Math.min(amount, limit) : amount;
  const mainLoan = main.amount ?? cap(mainExpected!, main.limit);
  const secondaryLoan = supplement ? secondary.amount ?? cap(secondaryExpected!, secondary.limit) : 0;
  const approvalAboveLimit = (nonnegative(main.limit) && mainLoan > main.limit) ||
    (supplement && nonnegative(secondary.limit) && secondaryLoan > secondary.limit);
  const total = mainLoan + secondaryLoan;
  const invalid = total > price || !nonnegative(mainLoan) || !nonnegative(secondaryLoan);
  const expense = nonnegative(expenses) ? expenses : null;
  return { mainExpected, secondaryExpected, mainLoan, secondaryLoan, invalid, approvalAboveLimit, total,
    purchaseEquity: Math.max(0, price - total),
    equity: expense == null || invalid ? null : price + expense - total,
    capShortfall: Math.max(0, Math.min(price, (main.amount ?? mainExpected!) + (supplement ? secondary.amount ?? secondaryExpected! : 0)) - total) };
}

export function repaymentRatio(salary: number | null, existingAnnual: number | null, newAnnual = 0) {
  return nonnegative(salary) && salary > 0 && nonnegative(existingAnnual) && nonnegative(newAnnual) ? (existingAnnual + newAnnual) / salary * 100 : null;
}

export function firstYearPayments(purchase: RepaymentPurchase) {
  return (purchase.loans ?? []).map((loan) => {
    if (!loanReady(loan)) return null;
    if (!loan.loan) return 0;
    return loanSchedule({ id: "sales", name: purchase.name, principal: loan.loan,
      annualRate: loan.rate!, years: loan.years!, method:"annuity", rateType:"fixed", rateRise:0, prepayments:[] }, 1)[0]?.payment ?? 0;
  });
}

export function taxComparison(customer: TaxCustomer, properties: TaxPurchase[], result: ReturnType<typeof compareRepayment>) {
  if (!result.months.length || !properties.every((p) => p.tax)) return [];
  const first = Math.floor(result.months[0].key / 12);
  const last = Math.floor(result.months.at(-1)!.key / 12);
  const lookup = new Map(result.months.map((row) => [row.key, row]));
  let cumulative = 0;
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const year = first + index;
    const months = Array.from({ length: 12 }, (_, month) => lookup.get(year * 12 + month));
    const taxes = annualTaxImpact(customer, year, properties, months.map((row) => row?.interestByProperty ?? []));
    cumulative += taxes.delta;
    const before = months.reduce((sum, row) => sum + (row ? row.cashFlow + row.taxReserve : 0), 0);
    return { year, ...taxes, cumulative, cashAfterTax: before - taxes.delta };
  });
}

export function purchaseRepaymentScenarios(purchases: TaxPurchase[], customer: TaxCustomer | null, budget: number) {
  const capital = purchases.map(p => ({...p, loan:0, loans:[]}));
  const financed = purchases.map(p => ({...p, loans:p.loans?.map((loan,i) =>
    i === 0 && loan.loan ? {...loan,years:35} : loan)}));
  const reserve = customer && financed.every(p => p.tax) ? conservativeTaxReserve(customer,financed) : undefined;
  const setups = [
    {label:"全額自己資金",purchases:capital,result:compareRepayment(capital,"通常",0,0)},
    {label:"35年ローン",purchases:financed,result:compareRepayment(financed,"通常",0,0)},
    {label:"繰り上げ返済あり",purchases:financed,result:compareRepayment(financed,"任意",0,0,budget,reserve)},
  ];
  const baseline = setups[1].result;
  return setups.map(({label,purchases,result},index) => {
    const tax = customer ? taxComparison(customer,purchases,result) : [];
    const taxByYear = new Map(tax.map(row => [row.year,row.delta]));
    const activeMonths = new Map<number,number>();
    for (const month of result.months) {
      const year = Math.floor(month.key/12);
      if (purchases.some(p => month.key >= monthKey(p.startMonth) && month.key < monthKey(p.startMonth)+600))
        activeMonths.set(year,(activeMonths.get(year) ?? 0)+1);
    }
    const first = result.months[0].key;
    let accumulated = 0, afterAccumulated = 0, invested = 0;
    const years = Array.from({length:35},(_,i) => {
      const months = result.months.slice(i*12,(i+1)*12);
      const pre = months.reduce((sum,m) => sum + m.netOperations-m.payment-m.extra-m.fees,0);
      const equity = months.reduce((sum,m) => sum+m.equity,0);
      const incrementalTax = months.reduce((sum,m) => {
        const year = Math.floor(m.key/12);
        const active = purchases.some(p => m.key >= monthKey(p.startMonth) && m.key < monthKey(p.startMonth)+600);
        return sum+(active ? (taxByYear.get(year) ?? 0)/(activeMonths.get(year) ?? 1) : 0);
      },0);
      accumulated += pre;
      afterAccumulated += pre-incrementalTax;
      invested += equity;
      return {year:i+1,balance:months.at(-1)!.balance,pre,accumulated,
        after:tax.length ? pre-incrementalTax : null,afterAccumulated:tax.length ? afterAccumulated : null,
        capitalAfter:tax.length ? afterAccumulated-invested : null, capitalBefore:accumulated-invested};
    });
    const loan = purchases.reduce((sum,p)=>sum+(p.loan ?? 0),0);
    return {label,result,years,loan,equity:result.months.reduce((sum,m)=>sum+m.equity,0),
      monthly:firstYearPaymentsTotal(purchases),paymentMonths:Number.isFinite(result.lastPayoff) ? result.lastPayoff-first+1 : 0,
      shortened:index===2 && Number.isFinite(baseline.lastPayoff) && Number.isFinite(result.lastPayoff) ? baseline.lastPayoff-result.lastPayoff : null,
      interestSaved:index===2 ? baseline.interest-result.interest : null,
      extra:result.months.reduce((sum,m)=>sum+m.extra,0)};
  });
}

function firstYearPaymentsTotal(purchases: TaxPurchase[]) {
  return purchases.reduce((sum,p)=>sum+firstYearPayments(p).reduce<number>((year,payment)=>year+(payment ?? 0),0),0)/12;
}
