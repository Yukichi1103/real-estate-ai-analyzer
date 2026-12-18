import { describe, expect, it } from "vitest";
import { calculateDeal, stressDeal, type DealInput } from "./calculator";
const base: DealInput = { purchase:30000000,sale:40000000,renovation:2000000,demolition:0,brokerage:1000000,registration:300000,acquisitionTax:500000,propertyTax:100000,annualInterestRate:2,holdingMonths:6,managementMonthly:10000,reserveMonthly:10000,salesCost:500000,other:100000 };
describe("deal calculator",()=>{
  it("calculates costs and pre-tax profit",()=>{ const r=calculateDeal(base); expect(r.totalCost).toBe(34920000); expect(r.profit).toBe(5080000); expect(r.marginOnSales).toBeCloseTo(12.7); });
  it("stress scenario never improves profit",()=>{ expect(stressDeal(base,10,1,6,20).profit).toBeLessThan(calculateDeal(base).profit); });
  it("returns a non-negative maximum purchase price",()=>{ expect(calculateDeal(base).maxPurchase).toBeGreaterThanOrEqual(0); });
  it("handles a loss case",()=>{ const r=calculateDeal({...base,sale:30000000}); expect(r.profit).toBeLessThan(0); expect(r.marginOnSales).toBeLessThan(0); });
  it("handles zero sale and purchase boundaries",()=>{ const r=calculateDeal({...base,purchase:0,sale:0}); expect(r.marginOnSales).toBe(0); expect(Number.isFinite(r.roi)).toBe(true); });
  it("reflects interest and combined stress",()=>{ const mild=stressDeal(base,5,.5,3,5);const severe=stressDeal(base,30,2,12,30);expect(severe.profit).toBeLessThan(mild.profit); });
});
