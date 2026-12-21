import type { compareRepayment, RepaymentLoan, RepaymentPurchase } from "./repayment-strategy";
import { loanSchedule } from "./investment-simulation";
import { annualTaxImpact, type TaxCustomer, type TaxPurchase } from "./customer-tax";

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
  if (!nonnegative(price) || !nonnegative(evaluation) || price === 0) return null;
  const mainExpected = Math.min(evaluation, price);
  const secondaryExpected = supplement ? Math.max(0, price - evaluation) : 0;
  const cap = (amount: number, limit: number | null) => nonnegative(limit) ? Math.min(amount, limit) : amount;
  const mainLoan = cap(main.amount ?? mainExpected, main.limit);
  const secondaryLoan = supplement ? cap(secondary.amount ?? secondaryExpected, secondary.limit) : 0;
  const total = mainLoan + secondaryLoan;
  const invalid = total > price || !nonnegative(mainLoan) || !nonnegative(secondaryLoan);
  const expense = nonnegative(expenses) ? expenses : null;
  return { mainExpected, secondaryExpected, mainLoan, secondaryLoan, invalid, total,
    purchaseEquity: Math.max(0, price - total),
    equity: expense == null || invalid ? null : price + expense - total,
    capShortfall: Math.max(0, Math.min(price, (main.amount ?? mainExpected) + (supplement ? secondary.amount ?? secondaryExpected : 0)) - total) };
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
