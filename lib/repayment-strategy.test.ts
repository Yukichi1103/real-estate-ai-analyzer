import { expect, it } from "vitest";
import { analyzePurchases, indicativeTerm } from "./customer-investment";
import { emptyLoanProduct } from "./property-finance";
import { compareRepayment, type RepaymentPurchase } from "./repayment-strategy";
import { monthlyRent } from "./rent-market";

const purchase: RepaymentPurchase = { name: "架空", startMonth: "2027-01", price: 12000000, costs: 0,
  annualRent: 1200000, annualExpenses: 120000, loan: 1200000, rate: 0, years: 1 };

it("matches PMT and hand-calculated zero-rate prepayment benchmarks", () => {
  // 12,000,000 * .001 / (1 - 1.001^(-120)) gives 106,169.9030 yen.
  const fixed = compareRepayment([{ ...purchase, loan: 12000000, years: 10, rate: 1.2 }], "通常", 0, 0);
  expect(fixed.months[0].payment).toBeCloseTo(106169.9030, 3);
  const extra = { ...purchase, extras: [{ month: "2027-01", amount: 300000, repeat: "一回" as const }] };
  const short = compareRepayment([extra], "任意", 0, 0, 350000);
  const reduced = compareRepayment([{ ...extra, reducePayment: true }], "任意", 0, 0, 350000);
  expect(short.months[0].balance).toBe(800000);
  expect(short.months[1].payment).toBe(100000);
  expect(short.lastPayoff - short.months[0].key).toBe(8);
  expect(reduced.months[1].payment).toBeCloseTo(800000 / 11);
  expect(reduced.lastPayoff - reduced.months[0].key).toBe(11);
  expect(monthlyRent(0, 420, { grossAnnual: 1200000, change: -1, vacancy: 10 })).toBeCloseTo(63310.2925, 3);
});

it("matches the existing fixed-rate first-year schedule", () => {
  const loans = [purchase, { ...purchase, startMonth: "2027-02", rate: 2, years: 10 }];
  const existing = analyzePurchases(loans);
  const normal = compareRepayment(loans, "通常", 0, 0);
  expect(normal.interest).toBeCloseTo(existing.total!.interest);
  expect(normal.months[0].balance).toBe(1100000);
  expect(normal.months.every((m) => m.balance >= 0)).toBe(true);
});

it("uses released cash from the next month and caps automatic spending including fees", () => {
  const short = { ...purchase, loan: 120000, extras: [{ month: "2027-01", amount: 120000, repeat: "一回" as const }] };
  const long = { ...purchase, loan: 600000, years: 10, extraFee: 1000 };
  const result = compareRepayment([short, long, { ...long, startMonth: "2027-03" }], "完済物件連鎖", 100, 10000, 100000);
  expect(result.months[0].extra).toBeCloseTo(110000);
  expect(result.months[1].extra + result.months[1].fees).toBeCloseTo(90000);
  expect(result.months.at(-1)?.balance).toBe(0);
  const negative = compareRepayment([{ ...long, annualRent: 0 }], "指定順", 100, 0);
  expect(negative.months.every((m) => m.extra === 0)).toBe(true);
  expect(compareRepayment([{ ...short, annualRent: 0 }], "任意", 100, 0, 10000).injection).toBe(10000);
});

it("withholds indicative terms when the age conditions are missing or fail", () => {
  const product = { ...emptyLoanProduct(), source: "確認用", confirmedAt: "2026-01-01", minAge: 20, maxAgeAtMaturity: 80, maxYears: 35 };
  expect(indicativeTerm(product, 55).years).toBe(25);
  expect(indicativeTerm(product, 80).years).toBeNull();
  expect(indicativeTerm({ ...product, minAge: null }, 55).years).toBeNull();
});
