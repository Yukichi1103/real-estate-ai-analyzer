export type DealInput = {
  purchase: number; sale: number; renovation: number; demolition: number;
  brokerage: number; registration: number; acquisitionTax: number;
  propertyTax: number; annualInterestRate: number; holdingMonths: number;
  managementMonthly: number; reserveMonthly: number; salesCost: number; other: number;
};

export type DealResult = { totalCost: number; profit: number; marginOnSales: number; roi: number; breakEvenSale: number; maxPurchase: number };

export function calculateDeal(input: DealInput, targetMargin = 0.12): DealResult {
  const holding = Math.max(0, input.holdingMonths);
  const interest = input.purchase * Math.max(0, input.annualInterestRate) / 100 * holding / 12;
  const recurring = (input.managementMonthly + input.reserveMonthly) * holding;
  const costsWithoutPurchase = input.renovation + input.demolition + input.brokerage + input.registration + input.acquisitionTax + input.propertyTax + interest + recurring + input.salesCost + input.other;
  const totalCost = input.purchase + costsWithoutPurchase;
  const profit = input.sale - totalCost;
  return {
    totalCost, profit,
    marginOnSales: input.sale > 0 ? profit / input.sale * 100 : 0,
    roi: totalCost > 0 ? profit / totalCost * 100 : 0,
    breakEvenSale: totalCost,
    maxPurchase: Math.max(0, input.sale * (1 - targetMargin) - (costsWithoutPurchase - interest) ) / (1 + Math.max(0, input.annualInterestRate) / 100 * holding / 12),
  };
}

export function stressDeal(input: DealInput, saleDropPct: number, rateRisePct: number, extraMonths: number, renovationOverrunPct: number) {
  return calculateDeal({ ...input, sale: input.sale * (1 - saleDropPct / 100), annualInterestRate: input.annualInterestRate + rateRisePct, holdingMonths: input.holdingMonths + extraMonths, renovation: input.renovation * (1 + renovationOverrunPct / 100) });
}
