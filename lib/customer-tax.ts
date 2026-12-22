import { incomeTax } from "./investment-simulation";
import type { RepaymentPurchase } from "./repayment-strategy";
import { monthlyRent } from "./rent-market";

export const taxYearRules = {
  2026: {
    nationalBasic: [[4890000, 1040000], [6550000, 670000], [23500000, 620000], [24000000, 480000], [24500000, 320000], [25000000, 160000]],
    localBasic: [[24000000, 430000], [24500000, 290000], [25000000, 150000]],
    localRate: .10, reconstructionRate: .021,
  },
} as const;
const rules = taxYearRules[2026];
export type TaxCustomer = {
  salary: number; salaryIncomeOverride?: number; social: number; otherIncome: number; otherNational: number; otherLocal: number;
  dependents: [number, number, number, number]; spouseIncome: number | null; spouseSenior: boolean;
  salaryReductionYear?: number; reducedSalary?: number;
};
export type PropertyTaxInput = { building: number; life: number; deductibleExpenses: number; landInterestPercent: number };
export type TaxPurchase = RepaymentPurchase & { tax?: PropertyTaxInput };

export function salaryIncome(gross: number) {
  if (gross < 741000) return 0;
  if (gross < 2191000) return gross - 740000;
  if (gross < 2193000) return 1451000;
  if (gross < 2196000) return 1453000;
  if (gross < 2200000) return 1456000;
  const rounded = Math.floor(gross / 4000) * 4000;
  if (gross < 3600000) return rounded * .7 - 80000;
  if (gross < 6600000) return rounded * .8 - 440000;
  return gross <= 8500000 ? gross * .9 - 1100000 : gross - 1950000;
}

const spouseSpecial = [
  [950000, [38, 26, 13], [33, 22, 11]], [1000000, [36, 24, 12], [33, 22, 11]],
  [1050000, [31, 21, 11], [31, 21, 11]], [1100000, [26, 18, 9], [26, 18, 9]],
  [1150000, [21, 14, 7], [21, 14, 7]], [1200000, [16, 11, 6], [16, 11, 6]],
  [1250000, [11, 8, 4], [11, 8, 4]], [1300000, [6, 4, 2], [6, 4, 2]],
  [1330000, [3, 2, 1], [3, 2, 1]],
] as const;

export function estimateEmployeeSocial(salary: number, age: number | null) {
  if (age != null && (age < 18 || age >= 70)) return null;
  const monthly = salary / 12;
  // Approximate regular wages only. Actual premiums use standard remuneration grades and bonuses.
  const health = Math.min(1_390_000, Math.max(58_000, monthly));
  const pension = Math.min(650_000, Math.max(88_000, monthly));
  return Math.round((health * (0.0985 + 0.0023 + (age != null && age >= 40 && age < 65 ? 0.0162 : 0)) + pension * 0.183) * 6);
}

export function customerTax(customer: TaxCustomer, year: number, propertyIncome = 0, landInterest = 0) {
  const gross = customer.salaryReductionYear != null && year >= customer.salaryReductionYear
    ? customer.reducedSalary ?? customer.salary : customer.salary;
  const salary = gross === customer.salary ? customer.salaryIncomeOverride ?? salaryIncome(gross) : salaryIncome(gross);
  const excludedLoss = Math.min(Math.max(0, -propertyIncome), landInterest);
  const income = Math.max(0, salary + customer.otherIncome + propertyIncome + excludedLoss);
  const nationalBasic = rules.nationalBasic.find(([limit]) => income <= limit)?.[1] ?? 0;
  const localBasic = rules.localBasic.find(([limit]) => income <= limit)?.[1] ?? 0;
  const nationalDependent = customer.dependents.reduce((sum, count, index) => sum + count * [380000, 630000, 480000, 580000][index], 0);
  const localDependent = customer.dependents.reduce((sum, count, index) => sum + count * [330000, 450000, 380000, 450000][index], 0);
  const tier = income <= 9000000 ? 0 : income <= 9500000 ? 1 : 2;
  let nationalSpouse = 0, localSpouse = 0;
  if (customer.spouseIncome != null && income <= 10000000) {
    if (customer.spouseIncome <= 620000) {
      nationalSpouse = (customer.spouseSenior ? [48, 32, 16] : [38, 26, 13])[tier] * 10000;
      localSpouse = (customer.spouseSenior ? [38, 26, 13] : [33, 22, 11])[tier] * 10000;
    } else {
      const bracket = spouseSpecial.find(([limit]) => customer.spouseIncome! <= limit);
      nationalSpouse = (bracket?.[1][tier] ?? 0) * 10000;
      localSpouse = (bracket?.[2][tier] ?? 0) * 10000;
    }
  }
  const taxable = (deductions: number) => Math.floor(Math.max(0, income - customer.social - deductions) / 1000) * 1000;
  const nationalTaxable = taxable(nationalBasic + nationalDependent + nationalSpouse + customer.otherNational);
  const localTaxable = taxable(localBasic + localDependent + localSpouse + customer.otherLocal);
  const national = incomeTax(nationalTaxable);
  const reconstruction = Math.floor(national * rules.reconstructionRate);
  const local = Math.floor(localTaxable * rules.localRate);
  return { salary, salaryDeduction: gross - salary, propertyIncome, excludedLoss, nationalBasic, localBasic,
    nationalDependent, localDependent, nationalSpouse, localSpouse, nationalTaxable, localTaxable,
    national, reconstruction, local, total: national + reconstruction + local };
}

function acquisitionMonth(p: TaxPurchase) {
  const [year, month] = p.startMonth.split("-").map(Number);
  return year * 12 + month - 1;
}

export function propertyTaxMonth(p: TaxPurchase, month: number, interest: number) {
  const elapsed = month - acquisitionMonth(p);
  if (!p.tax || elapsed < 0 || elapsed >= 600) return { income: 0, depreciation: 0, landInterest: 0, interest: 0 };
  const { building, life, deductibleExpenses, landInterestPercent } = p.tax;
  const rate = Math.ceil(1000 / life) / 1000;
  const monthly = building * rate / 12;
  const depreciation = Math.min(monthly, Math.max(0, building - 1 - monthly * elapsed));
  return { income: monthlyRent(p.annualRent ?? 0, elapsed, p.rentAssumption) - deductibleExpenses / 12 - depreciation - interest, depreciation,
    landInterest: interest * landInterestPercent / 100, interest };
}

export function annualTaxImpact(customer: TaxCustomer, year: number, properties: TaxPurchase[], interestByMonth?: number[][]) {
  let income = 0, depreciation = 0, interest = 0, landInterest = 0;
  for (let month = 0; month < 12; month++) {
    properties.forEach((property, index) => {
      const row = propertyTaxMonth(property, year * 12 + month, interestByMonth?.[month]?.[index] ?? 0);
      income += row.income; depreciation += row.depreciation; interest += row.interest; landInterest += row.landInterest;
    });
  }
  const before = customerTax(customer, year);
  const after = customerTax(customer, year, income, landInterest);
  return { before, after, depreciation, interest, delta: after.total - before.total };
}

export function conservativeTaxReserve(customer: TaxCustomer, properties: TaxPurchase[]) {
  const cache = new Map<number, number>();
  return (key: number) => {
    const year = Math.floor(key / 12);
    if (!cache.has(year)) {
      const months = Array.from({ length: 12 }, (_, index) => year * 12 + index)
        .filter((month) => properties.some((property) => {
          const elapsed = month - acquisitionMonth(property);
          return elapsed >= 0 && elapsed < 600;
        })).length;
      cache.set(year, months ? Math.max(0, annualTaxImpact(customer, year, properties).delta) / months : 0);
    }
    return cache.get(year)!;
  };
}
