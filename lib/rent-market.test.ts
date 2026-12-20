import { expect, it } from "vitest";
import { comparableRents, monthlyRent, parseObservations, privateRentIndex, type RentalObservation } from "./rent-market";
import { analyzePurchases } from "./customer-investment";
import { compareRepayment } from "./repayment-strategy";
import { propertyTaxMonth, type TaxPurchase } from "./customer-tax";

const sample: RentalObservation = { area:"架空市", station:"架空駅", walk:5, layout:"1K", sqm:20, age:15,
  structure:"RC", month:"2025-03", rent:50000, kind:"成約", source:"テスト" };

it("keeps missing data explicit and relaxes search without mixing regions or years", () => {
  expect(privateRentIndex).toHaveLength(30);
  expect(comparableRents([], sample, 0)).toEqual([]);
  expect(comparableRents([sample], { ...sample, sqm:0 }, 0)).toEqual([]);
  const old = { ...sample, age:50, station:"別の駅" };
  expect(comparableRents([old], { ...sample, age:50 }, 0)).toEqual([]);
  expect(comparableRents([old], { ...sample, age:50 }, 2)).toEqual([old]);
  expect(comparableRents([old], { ...sample, age:50 }, 2, "2026-01")).toEqual([]);
  expect(() => parseObservations('[{"rent":50000}]')).toThrow();
});

it("shares one vacancy-adjusted cash rent across finance, taxes and repayment", () => {
  const p: TaxPurchase = { name:"架空", startMonth:"2027-01", price:12000000, costs:0, annualRent:900000, annualExpenses:0,
    loan:1000000, rate:1, years:20, rentAssumption:{ grossAnnual:1200000, change:-1, vacancy:25 },
    tax:{ building:0, life:10, deductibleExpenses:0, landInterestPercent:0 } };
  const rising = { ...p, rentAssumption:{ grossAnnual:1200000, change:1, vacancy:0 } };
  const vacant = { ...p, rentAssumption:{ grossAnnual:1200000, change:1, vacancy:100 } };
  const month = 2028 * 12;
  const expected = 74250;
  expect(monthlyRent(0, 12, p.rentAssumption)).toBeCloseTo(expected);
  expect(analyzePurchases([p, rising]).months[12].rent).toBeCloseTo(expected + 101000);
  expect(compareRepayment([p, rising], "完済物件連鎖", 100, 0).months[12].rent).toBeCloseTo(expected + 101000);
  expect(propertyTaxMonth(p, month, 0).income).toBeCloseTo(expected);
  expect(compareRepayment([vacant], "指定順", 100, 0).months.every((m) => m.rent === 0 && m.extra === 0)).toBe(true);
});
