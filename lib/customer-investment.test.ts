import { expect, it } from "vitest";
import { analyzePurchases, type Purchase } from "./customer-investment";

const purchase: Purchase = { name: "架空物件", startMonth: "2027-01", price: 12000000,
  costs: 0, annualRent: 1200000, annualExpenses: 120000, loan: 1200000, rate: 0, years: 1 };

it("aligns purchases on the calendar and stops repayment after maturity", () => {
  const result = analyzePurchases([purchase, { ...purchase, startMonth: "2027-02" }]);
  expect(result.months[0]).toMatchObject({ payment: 100000, equity: 10800000, cashFlow: -10000 });
  expect(result.months[1]).toMatchObject({ payment: 200000, equity: 10800000, cashFlow: -20000 });
  expect(result.months[12].payment).toBe(100000);
  expect(result.months[13].payment).toBe(0);
  expect(result.total?.interest).toBe(0);
});

it("withholds totals when terms are missing or borrowing exceeds funding needs", () => {
  expect(analyzePurchases([purchase, { ...purchase, rate: null }]).total).toBeNull();
  expect(analyzePurchases([{ ...purchase, loan: 12000001 }]).months).toHaveLength(0);
});
