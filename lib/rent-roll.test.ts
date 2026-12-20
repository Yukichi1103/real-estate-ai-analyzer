import { expect, it } from "vitest";
import { rentRollHeader, parseRentRoll, summarizeRentRoll } from "./rent-roll";
import { defaultInvestmentInput, simulateInvestment } from "./investment-simulation";
import { monthlyCashFlow } from "./monthly-cash-flow";
import { emptyFocusProperty, propertyOperations } from "./property-finance";

it("does not charge vacancy twice or fill missing vacant rent", () => {
  const rooms = parseRentRoll(rentRollHeader + "\n101,1K,20,50000,2000,入居,,0,\n102,1K,20,,2000,空室,,2,60000");
  expect(summarizeRentRoll(rooms)).toEqual({ current: 52000, full: 114000, occupied: 1, units: 2 });
  expect(propertyOperations({ ...emptyFocusProperty("一棟アパート"), rentRoll: rooms }).currentAnnual).toBe(624000);
  expect(summarizeRentRoll([{ ...rooms[1], askingRent: null }]).full).toBeNull();
});

it("reconciles monthly debt, one-time work and recurring costs with each annual total", () => {
  const input = { ...defaultInvestmentInput, years: 3, operatingCostIncreases: [{ year: 2, amount: 120000 }],
    majorRepairs: [{ year: 2, amount: 500000 }], loans: defaultInvestmentInput.loans.map((loan) => ({
      ...loan, prepayments: [{ month: 14, amount: 200000 }],
    })) };
  const { years } = simulateInvestment(input);
  const monthly = monthlyCashFlow(input, years);
  expect(years[1].operatingExpense - simulateInvestment({ ...input, operatingCostIncreases: [] }).years[1].operatingExpense).toBe(120000);
  for (const annual of years) {
    const months = monthly.filter((row) => row.year === annual.year);
    expect(months.reduce((sum, row) => sum + row.payment, 0)).toBeCloseTo(annual.debtService);
    expect(months.reduce((sum, row) => sum + row.afterTax, 0)).toBeCloseTo(annual.afterTaxCashFlow);
  }
});
