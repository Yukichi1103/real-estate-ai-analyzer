import { loanSchedule, type RepaymentMethod } from "./investment-simulation";

export type FocusType = "区分マンション" | "一棟アパート";
export type FocusProperty = {
  rentRoll?: RentUnit[];
  futureCosts?: FutureCost[];
  builtDate?: string;
  acquisitionLandPrice?: number | null;
  acquisitionBuildingPrice?: number | null;
  id: string;
  type: FocusType;
  name: string;
  prefecture: string;
  city: string;
  address: string;
  line: string;
  station: string;
  walkMinutes: number | null;
  askingPrice: number | null;
  contractPrice: number | null;
  estimatedPrice: number | null;
  builtYear: number | null;
  area: number | null;
  landArea: number | null;
  floorPlan: string;
  floor: number | null;
  totalFloors: number | null;
  structure: string;
  monthlyRent: number | null;
  askingRent: number | null;
  managementFee: number | null;
  repairReserve: number | null;
  managementCompany: string;
  occupancy: "賃貸中" | "空室" | "未確認";
  ownerChange: boolean;
  units: number | null;
  occupiedUnits: number | null;
  annualFullRent: number | null;
  annualCurrentRent: number | null;
  annualOperatingCost: number | null;
  roadAccess: string;
  buildingCoverage: number | null;
  floorAreaRatio: number | null;
  rebuildable: boolean | null;
  landValue: number | null;
  buildingValue: number | null;
  disasterRisk: string;
  source: string;
  acquiredAt: string | null;
};
export type LoanProduct = {
  id: string;
  institution: string;
  category:
    | "メガバンク"
    | "地方銀行"
    | "信用金庫"
    | "ネット銀行"
    | "ノンバンク"
    | "その他";
  productName: string;
  propertyTypes: FocusType[];
  regions: string;
  minAmount: number | null;
  maxAmount: number | null;
  baseRate: number | null;
  appliedRate: number | null;
  rateType: "固定" | "変動";
  maxYears: number | null;
  ltv: number | null;
  minIncome: number | null;
  minAge: number | null;
  maxAgeAtMaturity: number | null;
  minEmploymentYears: number | null;
  fee: number | null;
  guaranteeFee: number | null;
  expenseLoan: boolean | null;
  source: string;
  confirmedAt: string | null;
  reviewBy?: string | null;
  visibility: "公開" | "社内限定";
};
export type CustomerProfile = {
  age: number | null;
  income: number | null;
  employmentYears: number | null;
  equity: number | null;
  existingDebt: number | null;
  annualDebtPayment: number | null;
};
export type PropertyEvaluation = {
  available: boolean;
  grossYield: number | null;
  netYield: number | null;
  noi: number | null;
  dscr: number | null;
  monthlyCashFlow: number | null;
  occupancyRate: number | null;
  pricePerSqm: number | null;
  pricePerTsubo: number | null;
  reasons: string[];
};
export type LoanComparison = {
  product: LoanProduct;
  eligibility: "登録条件に合致" | "要確認" | "登録条件に不一致" | "判定不能";
  reasons: string[];
  borrowAmount: number;
  downPayment: number;
  monthlyPayment: number;
  annualPayment: number;
  totalPayment: number;
  totalInterest: number;
  monthlyCashFlow: number | null;
  dscr: number | null;
  balance5: number;
  balance10: number;
  balance20: number;
  stress05: number | null;
  stress10: number | null;
  stress20: number | null;
};

const n = (v: number | null) => v ?? 0;
export function propertyOperations(p: FocusProperty) {
  const roll = p.type === "一棟アパート" && p.rentRoll?.length ? summarizeRentRoll(p.rentRoll) : null;
  const condo = p.type === "区分マンション";
  return {
    currentAnnual: roll ? roll.current == null ? null : roll.current * 12
      : condo ? p.occupancy === "空室" ? 0 : p.monthlyRent == null ? null : p.monthlyRent * 12 : p.annualCurrentRent,
    fullAnnual: roll ? roll.full == null ? null : roll.full * 12
      : condo ? (p.askingRent ?? p.monthlyRent) == null ? null : (p.askingRent ?? p.monthlyRent)! * 12 : p.annualFullRent,
    annualExpense: condo ? p.managementFee == null || p.repairReserve == null ? null : (p.managementFee + p.repairReserve) * 12 : p.annualOperatingCost,
    occupancy: roll ? roll.occupied / roll.units * 100 : null,
  };
}
export function evaluateProperty(p: FocusProperty): PropertyEvaluation {
  const reasons: string[] = [];
  if (!p.askingPrice || p.askingPrice <= 0) reasons.push("売出価格が未取得");
  const operations = propertyOperations(p);
  const annual = operations.currentAnnual;
  if (annual == null) reasons.push("賃料が未取得");
  const operating = operations.annualExpense;
  if (operating == null) reasons.push("運営経費が未取得");
  const noi = annual == null || operating == null ? null : annual - operating;
  const price = p.askingPrice;
  const occupancy = operations.occupancy ?? (
    p.type === "一棟アパート" && p.units && p.occupiedUnits != null
      ? (p.occupiedUnits / p.units) * 100
      : p.occupancy === "賃貸中"
        ? 100
        : p.occupancy === "空室"
          ? 0
          : null);
  return {
    available: !!price && annual != null,
    grossYield: price && operations.fullAnnual != null ? (operations.fullAnnual / price) * 100 : null,
    netYield: price && noi != null ? (noi / price) * 100 : null,
    noi,
    dscr: null,
    monthlyCashFlow: null,
    occupancyRate: occupancy,
    pricePerSqm: price && p.area ? price / p.area : null,
    pricePerTsubo: price && p.area ? price / (p.area / 3.305785) : null,
    reasons,
  };
}
export function filterProperties(
  items: FocusProperty[],
  q: {
    type: FocusType;
    prefecture: string;
    keyword: string;
    station: string;
    maxPrice: number | null;
    minYield: number | null;
  },
) {
  return items.filter(
    (p) =>
      p.type === q.type &&
      (!q.prefecture || p.prefecture === q.prefecture) &&
      (!q.keyword || `${p.name}${p.city}${p.address}`.includes(q.keyword)) &&
      (!q.station || `${p.line}${p.station}`.includes(q.station)) &&
      (!q.maxPrice || (p.askingPrice ?? Infinity) <= q.maxPrice) &&
      (!q.minYield ||
        (evaluateProperty(p).grossYield ?? -Infinity) >= q.minYield),
  );
}
export function loanProductQuality(product: LoanProduct, today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" })) {
  const missing = [
    !product.institution.trim() && "金融機関名",
    !product.productName.trim() && "商品名",
    !(product.appliedRate != null && Number.isFinite(product.appliedRate) && product.appliedRate >= 0) && "金利",
    !(product.maxYears != null && Number.isInteger(product.maxYears) && product.maxYears >= 1 && product.maxYears <= 50) && "最長期間",
    !(product.minAge != null && product.minAge > 0 && product.maxAgeAtMaturity != null && product.maxAgeAtMaturity > product.minAge) && "借入時・完済時年齢",
    !product.propertyTypes.length && "対象物件種別",
    !product.source.trim() && "出典",
    !product.confirmedAt && "確認日",
    !product.reviewBy && "再確認期限",
  ].filter(Boolean);
  if (missing.length) return "要入力・確認: " + missing.join("、");
  if (product.confirmedAt! > today || product.reviewBy! < product.confirmedAt!) return "確認日と再確認期限の前後関係を確認してください";
  if (product.reviewBy! < today) return "再確認期限切れ";
  return null;
}

function eligibility(
  p: FocusProperty,
  x: LoanProduct,
  c: CustomerProfile,
  years: number,
  amount: number,
) {
  const reasons: string[] = [];
  let fail = false,
    unknown = false;
  if (!x.propertyTypes.includes(p.type)) {
    fail = true;
    reasons.push("物件種別が対象外");
  }
  if (x.maxAmount != null && amount > x.maxAmount) {
    fail = true;
    reasons.push("最高借入額超過");
  }
  if (x.minAmount != null && amount < x.minAmount) {
    fail = true;
    reasons.push("最低借入額未満");
  }
  if (x.maxYears != null && years > x.maxYears) {
    fail = true;
    reasons.push("最長期間超過");
  }
  if (x.minIncome != null) {
    if (c.income == null) {
      unknown = true;
      reasons.push("年収未入力");
    } else if (c.income < x.minIncome) {
      fail = true;
      reasons.push("年収条件外");
    }
  }
  if (x.minAge != null) {
    if (c.age == null) {
      unknown = true;
      reasons.push("年齢未入力");
    } else if (c.age < x.minAge) {
      fail = true;
      reasons.push("最低年齢未満");
    }
  }
  if (x.maxAgeAtMaturity != null) {
    if (c.age == null) {
      unknown = true;
      reasons.push("年齢未入力");
    } else if (c.age + years > x.maxAgeAtMaturity) {
      fail = true;
      reasons.push("完済時年齢条件外");
    }
  }
  const quality = loanProductQuality(x);
  if (quality) {
    unknown = true;
    reasons.push(quality);
  }
  return {
    result: fail
      ? ("登録条件に不一致" as const)
      : unknown
        ? ("判定不能" as const)
        : ("登録条件に合致" as const),
    reasons,
  };
}
export function compareLoans(
  p: FocusProperty,
  products: LoanProduct[],
  customer: CustomerProfile,
  years: number,
  ltv: number,
  method: RepaymentMethod = "annuity",
): LoanComparison[] {
  const evaluation = evaluateProperty(p),
    price = n(p.askingPrice);
  return products.map((product) => {
    const productLtv = product.ltv ?? ltv,
      borrowAmount = (price * Math.min(100, productLtv)) / 100,
      downPayment = Math.max(0, price - borrowAmount),
      rate = product.appliedRate,
      check = eligibility(p, product, customer, years, borrowAmount);
    if (rate == null)
      return {
        product,
        eligibility: "判定不能",
        reasons: [...check.reasons, "適用金利が未登録"],
        borrowAmount,
        downPayment,
        monthlyPayment: 0,
        annualPayment: 0,
        totalPayment: 0,
        totalInterest: 0,
        monthlyCashFlow: null,
        dscr: null,
        balance5: 0,
        balance10: 0,
        balance20: 0,
        stress05: null,
        stress10: null,
        stress20: null,
      };
    const schedule = loanSchedule(
        {
          id: product.id,
          name: product.productName,
          principal: borrowAmount,
          annualRate: rate,
          years,
          method,
          rateType: product.rateType === "変動" ? "variable" : "fixed",
          rateRise: 0,
          prepayments: [],
        },
        Math.min(50, years),
      ),
      annual = schedule[0]?.payment ?? 0,
      total = schedule.reduce((s, r) => s + r.payment, 0),
      noi = evaluation.noi,
      stress = (rise: number) => {
        const s = loanSchedule(
          {
            id: product.id,
            name: product.productName,
            principal: borrowAmount,
            annualRate: rate + rise,
            years,
            method,
            rateType: "fixed",
            rateRise: 0,
            prepayments: [],
          },
          1,
        );
        return noi == null ? null : (noi - (s[0]?.payment ?? 0)) / 12;
      };
    return {
      product,
      eligibility: check.result,
      reasons: check.reasons,
      borrowAmount,
      downPayment,
      monthlyPayment: annual / 12,
      annualPayment: annual,
      totalPayment: total,
      totalInterest: total - borrowAmount,
      monthlyCashFlow: noi == null ? null : (noi - annual) / 12,
      dscr: noi == null || !annual ? null : noi / annual,
      balance5: schedule.find((x) => x.year === 5)?.balance ?? 0,
      balance10: schedule.find((x) => x.year === 10)?.balance ?? 0,
      balance20: schedule.find((x) => x.year === 20)?.balance ?? 0,
      stress05: stress(0.5),
      stress10: stress(1),
      stress20: stress(2),
    };
  });
}
export const emptyFocusProperty = (type: FocusType): FocusProperty => ({
  id: `property-${Date.now()}`,
  type,
  name: "",
  prefecture: "",
  city: "",
  address: "",
  line: "",
  station: "",
  walkMinutes: null,
  askingPrice: null,
  contractPrice: null,
  estimatedPrice: null,
  builtYear: null,
  area: null,
  landArea: null,
  floorPlan: "",
  floor: null,
  totalFloors: null,
  structure: "",
  monthlyRent: null,
  askingRent: null,
  managementFee: null,
  repairReserve: null,
  managementCompany: "",
  occupancy: "未確認",
  ownerChange: false,
  units: null,
  occupiedUnits: null,
  annualFullRent: null,
  annualCurrentRent: null,
  annualOperatingCost: null,
  roadAccess: "",
  buildingCoverage: null,
  floorAreaRatio: null,
  rebuildable: null,
  landValue: null,
  buildingValue: null,
  disasterRisk: "未取得",
  source: "手入力",
  acquiredAt: null,
});
export const emptyLoanProduct = (): LoanProduct => ({
  id: `loan-${Date.now()}-${Math.random()}`,
  institution: "",
  category: "その他",
  productName: "",
  propertyTypes: ["区分マンション", "一棟アパート"],
  regions: "",
  minAmount: null,
  maxAmount: null,
  baseRate: null,
  appliedRate: null,
  rateType: "変動",
  maxYears: null,
  ltv: null,
  minIncome: null,
  minAge: null,
  maxAgeAtMaturity: null,
  minEmploymentYears: null,
  fee: null,
  guaranteeFee: null,
  expenseLoan: null,
  source: "",
  confirmedAt: null,
  reviewBy: null,
  visibility: "公開",
});
import { summarizeRentRoll, type FutureCost, type RentUnit } from "./rent-roll";
