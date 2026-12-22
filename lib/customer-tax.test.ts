import { expect, it } from "vitest";
import { annualTaxImpact, conservativeTaxReserve, customerTax, estimateEmployeeSocial, propertyTaxMonth, salaryIncome, type TaxCustomer, type TaxPurchase } from "./customer-tax";
import { compareRepayment } from "./repayment-strategy";

const household: TaxCustomer = { salary: 5000000, social: 600000, otherIncome: 0,
  otherNational: 100000, otherLocal: 0, dependents: [2, 0, 0, 0], spouseIncome: 0, spouseSenior: false };
const property: TaxPurchase = { name: "架空", price: 20000000, costs: 0, annualRent: 1440000,
  annualExpenses: 240000, loan: 6000000, rate: 2, years: 10, startMonth: "2026-07",
  tax: { building: 6000000, life: 10, deductibleExpenses: 240000, landInterestPercent: 30 } };

it("matches the NTA salary and household worked example and keeps local deductions separate", () => {
  expect([4000000, 6000000, 10000000].map(salaryIncome)).toEqual([2760000, 4360000, 8050000]);
  const row = customerTax(household, 2026);
  expect(row).toMatchObject({ salary: 3560000, nationalBasic: 1040000, nationalTaxable: 680000,
    localBasic: 430000, national: 34000, reconstruction: 714 });
  expect(Math.floor((row.national + row.reconstruction) / 100) * 100).toBe(34700);
  expect(customerTax({ ...household, spouseIncome: 1000000 }, 2026).nationalSpouse).toBe(360000);
  expect(customerTax({ ...household, spouseIncome: 1340000 }, 2026).nationalSpouse).toBe(0);
});

it("prorates different acquisition months, caps depreciation and restricts aggregate land-interest loss", () => {
  const second = { ...property, startMonth: "2026-10" };
  const third = { ...property, startMonth: "2027-01" };
  expect(annualTaxImpact(household, 2026, [property]).after.propertyIncome).toBe(300000);
  expect(annualTaxImpact(household, 2026, [property, second, third]).after.propertyIncome).toBe(450000);
  expect(propertyTaxMonth(property, 2037 * 12, 0).depreciation).toBe(0);
  expect(annualTaxImpact(household, 2026, [{ ...property, annualRent: 0 }]).after.propertyIncome).toBeLessThan(0);
  expect(customerTax(household, 2026, -200000, 300000).excludedLoss).toBe(200000);
  expect(customerTax(household, 2026, 200000, 300000).excludedLoss).toBe(0);
});

it("reduces automatic repayment from a positive annual tax reserve and recomputes interest", () => {
  const properties = [property];
  const base = compareRepayment(properties, "指定順", 100, 0);
  const reserve = conservativeTaxReserve(household, properties);
  const adjusted = compareRepayment(properties, "指定順", 100, 0, 0, reserve);
  expect(adjusted.months[0].extra).toBeLessThan(base.months[0].extra);
  expect(adjusted.interest).toBeGreaterThan(base.interest);
  expect(adjusted.months.every((row) => row.balance >= 0)).toBe(true);
});

it("caps chain principal and fees against after-reserve operating surplus across staggered acquisitions", () => {
  const properties = [
    { ...property, loan: 120000, years: 1, rate: 0 },
    { ...property, startMonth: "2026-10", extraFee: 500 },
    { ...property, startMonth: "2027-02", rentAssumption: { grossAnnual: 1200000, change: -1, vacancy: 100 } },
  ];
  const reserve = conservativeTaxReserve(household, properties);
  const result = compareRepayment(properties, "完済物件連鎖", 100, 20000, 0, reserve);
  expect(result.injection).toBe(0);
  expect(result.months.some((row) => row.automaticPrincipal > 0)).toBe(true);
  for (const row of result.months) {
    expect(row.manualPrincipal).toBe(0);
    expect(row.automaticPrincipal + row.fees).toBeLessThanOrEqual(
      Math.max(0, row.netOperations - row.payment - row.taxReserve - 20000) + 1e-6);
    expect(row.balances.every((value) => value >= 0)).toBe(true);
  }
});

it("estimates employee premiums using the age bracket and honors source-document overrides",()=>{
  expect(estimateEmployeeSocial(6_000_000,null)).toBe(851400);
  expect(estimateEmployeeSocial(6_000_000,40)).toBe(900000);
  expect(estimateEmployeeSocial(6_000_000,65)).toBe(851400);
  expect(estimateEmployeeSocial(6_000_000,70)).toBeNull();
  const overridden=customerTax({...household,salary:6_000_000,salaryIncomeOverride:4_300_000,social:700_000},2026);
  expect(overridden.salary).toBe(4_300_000);
  expect(overridden.salaryDeduction).toBe(1_700_000);
});
