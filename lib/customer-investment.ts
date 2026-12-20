import { loanSchedule } from "./investment-simulation";
import type { LoanProduct } from "./property-finance";
import { monthlyRent, type RentAssumption } from "./rent-market";

export function indicativeTerm(product: LoanProduct, age: number | null) {
  if (!product.source.trim() || !product.confirmedAt || age == null ||
      product.minAge == null || product.maxAgeAtMaturity == null || product.maxYears == null) {
    return { years: null, message: "年齢・商品条件・出典の不足。期間を手入力してください。" };
  }
  const years = Math.floor(Math.min(50, product.maxYears, product.maxAgeAtMaturity - age));
  return age < product.minAge || years < 1
    ? { years: null, message: "登録された年齢条件では試算期間を設定できません。" }
    : { years, message: "年齢と登録上限による参考期間。築年・構造・その他の審査条件は要確認。" };
}

export type Purchase = {
  name: string; price: number | null; costs: number | null; annualRent: number | null;
  annualExpenses: number | null; loan: number | null; rate: number | null; years: number | null;
  startMonth: string;
  rentAssumption?: RentAssumption;
};

export function analyzePurchases(purchases: Purchase[]) {
  const calendar = new Map<number, { rent: number; expenses: number; payment: number; equity: number }>();
  const results = purchases.map((purchase, index) => {
    const {price, costs, annualRent, annualExpenses, loan, rate, years, startMonth} = purchase;
    if (price == null || price <= 0 || costs == null || (annualRent == null && !purchase.rentAssumption) || annualExpenses == null ||
        loan == null || loan > price + costs || !/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth) ||
        (loan > 0 && (rate == null || years == null || !Number.isInteger(years) || years < 1 || years > 50))) return null;
    const payments: number[] = [];
    const schedule = loanSchedule({
      id: String(index), name: purchase.name, principal: loan, annualRate: rate ?? 0, years: years ?? 1,
      method: "annuity", rateType: "fixed", rateRise: 0, prepayments: [],
    }, 50, (month, payment) => { payments[month - 1] = payment; });
    const equity = price + costs - loan;
    const [year, month] = startMonth.split("-").map(Number);
    const start = year * 12 + month - 1;
    for (let elapsed = 0; elapsed < 600; elapsed++) {
      const key = start + elapsed;
      const row = calendar.get(key) ?? { rent: 0, expenses: 0, payment: 0, equity: 0 };
      row.rent += monthlyRent(annualRent ?? 0, elapsed, purchase.rentAssumption);
      row.expenses += annualExpenses / 12;
      row.payment += payments[elapsed] ?? 0;
      if (elapsed === 0) row.equity += equity;
      calendar.set(key, row);
    }
    const annualPayment = schedule[0]?.payment ?? 0;
    const noi = monthlyRent(annualRent ?? 0, 0, purchase.rentAssumption) * 12 - annualExpenses;
    return { price, loan, equity, annualPayment, annualCashFlow: noi - annualPayment,
      interest: schedule.reduce((sum, year) => sum + year.interest, 0),
      dscr: annualPayment > 0 ? noi / annualPayment : null };
  });
  const startMonths = new Set(purchases.map((p) => p.startMonth));
  const total = results.every((row) => row !== null) ? results.reduce((sum, row) => ({
    price: sum.price + row.price, loan: sum.loan + row.loan, equity: sum.equity + row.equity,
    annualPayment: sum.annualPayment + row.annualPayment, annualCashFlow: sum.annualCashFlow + row.annualCashFlow,
    interest: sum.interest + row.interest,
  }), { price: 0, loan: 0, equity: 0, annualPayment: 0, annualCashFlow: 0, interest: 0 }) : null;
  let cumulative = 0;
  const months = total ? [...calendar].sort(([a], [b]) => a - b).map(([key, row]) => {
    const cashFlow = row.rent - row.expenses - row.payment;
    cumulative += cashFlow - row.equity;
    return { ...row, key, month: `${Math.floor(key / 12)}-${String(key % 12 + 1).padStart(2, "0")}`, cashFlow, cumulative };
  }) : [];
  return { results, total, months, sameMonth: startMonths.size === 1 };
}
