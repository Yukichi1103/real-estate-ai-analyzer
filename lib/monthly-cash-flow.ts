import { loanSchedule, type InvestmentInput, type SimulationYear } from "./investment-simulation";

export function monthlyCashFlow(input: InvestmentInput, years: SimulationYear[]) {
  const payments = Array<number>(years.length * 12).fill(0);
  for (const loan of input.loans) {
    loanSchedule(loan, years.length, (month, payment) => { payments[month - 1] += payment; });
  }
  let cumulative = 0;
  return years.flatMap((year) => Array.from({ length: 12 }, (_, index) => {
    const month = (year.year - 1) * 12 + index + 1;
    const rent = year.effectiveRent / 12;
    const expense = year.operatingExpense / 12 + (index === 11 ? year.majorRepair : 0);
    const payment = payments[month - 1];
    const beforeTax = rent - expense - payment;
    const afterTax = beforeTax + year.taxDifference / 12;
    cumulative += afterTax;
    return { year: year.year, month: index + 1, rent, expense, payment, beforeTax, afterTax, cumulative };
  }));
}
