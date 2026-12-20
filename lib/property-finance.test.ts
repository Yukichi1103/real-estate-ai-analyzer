import { describe, expect, it } from "vitest";
import {
  compareLoans,
  emptyFocusProperty,
  emptyLoanProduct,
  evaluateProperty,
  filterProperties,
  loanProductQuality,
} from "./property-finance";
const condo = {
  ...emptyFocusProperty("区分マンション"),
  id: "c",
  name: "確認用",
  prefecture: "東京都",
  askingPrice: 30000000,
  area: 50,
  monthlyRent: 150000,
  managementFee: 10000,
  repairReserve: 10000,
  occupancy: "賃貸中" as const,
};
describe("focus property and finance", () => {
  it("separates condominium running cost", () => {
    const r = evaluateProperty(condo);
    expect(r.grossYield).toBe(6);
    expect(r.noi).toBe(1560000);
    expect(r.pricePerTsubo).toBeCloseTo(1983471, 0);
  });
  it("uses apartment annual operations", () => {
    const p = {
      ...emptyFocusProperty("一棟アパート"),
      askingPrice: 60000000,
      units: 8,
      occupiedUnits: 6,
      annualCurrentRent: 4800000,
      annualOperatingCost: 1000000,
    };
    const r = evaluateProperty(p);
    expect(r.occupancyRate).toBe(75);
    expect(r.noi).toBe(3800000);
  });
  it("filters locally", () =>
    expect(
      filterProperties([condo], {
        type: "区分マンション",
        prefecture: "東京都",
        keyword: "確認",
        station: "",
        maxPrice: 35000000,
        minYield: 5,
      }),
    ).toHaveLength(1));
  it("never guesses missing rates", () => {
    const result = compareLoans(
      condo,
      [emptyLoanProduct()],
      {
        age: null,
        income: null,
        employmentYears: null,
        equity: null,
        existingDebt: null,
        annualDebtPayment: null,
      },
      35,
      80,
    );
    expect(result[0].eligibility).toBe("判定不能");
    expect(result[0].monthlyPayment).toBe(0);
  });
  it("requires review metadata and only accepts the registered inclusive deadline", () => {
    const product = { ...emptyLoanProduct(), institution: "架空銀行", productName: "試験用",
      appliedRate: 0, maxYears: 35, minAge: 20, maxAgeAtMaturity: 80,
      source: "試験出典", confirmedAt: "2026-01-01", reviewBy: "2026-06-30" };
    expect(loanProductQuality(product, "2026-06-30")).toBeNull();
    expect(loanProductQuality(product, "2026-07-01")).toBe("再確認期限切れ");
    expect(loanProductQuality({ ...product, reviewBy: undefined }, "2026-06-30")).toContain("再確認期限");
    expect(loanProductQuality(product, "2025-12-31")).toContain("前後関係");
  });
  it("compares zero-interest product accurately", () => {
    const product = {
      ...emptyLoanProduct(),
      institution: "確認銀行",
      productName: "確認商品",
      appliedRate: 0,
      maxYears: 35,
      ltv: 80,
      source: "公式",
      confirmedAt: "2026-12-20",
    };
    const result = compareLoans(
      condo,
      [product],
      {
        age: 40,
        income: 10000000,
        employmentYears: 10,
        equity: 10000000,
        existingDebt: 0,
        annualDebtPayment: 0,
      },
      35,
      80,
    )[0];
    expect(result.borrowAmount).toBe(24000000);
    expect(result.totalInterest).toBeCloseTo(0, 2);
    expect(result.monthlyPayment).toBeCloseTo(24000000 / 420, 2);
  });
});
