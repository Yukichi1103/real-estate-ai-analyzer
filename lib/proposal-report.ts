import type { FocusProperty } from "./property-finance";
import type { InvestmentInput, SimulationResult } from "./investment-simulation";
import { monthlyCashFlow } from "./monthly-cash-flow";

export type Value = string | number | null;
export type ReportCell = { value: Value; formula?: string };
export type ReportSheet = { title: string; rows: ReportCell[][]; pdfRows?: number; preview?: boolean;
  chart?: { label: string; series: { label: string; values: number[] }[] } };
export type ProposalPlan = {
  label: string;
  input: InvestmentInput;
  result: SimulationResult;
  long: SimulationResult;
  taxReady: boolean;
  stress: number | null;
};

const amount = (v: number | null | undefined) => v != null && Number.isFinite(v) ? v : null;
const cell = (value: Value, formula?: string): ReportCell => ({ value, formula });

export function buildCustomerProposal(property: FocusProperty, plans: ProposalPlan[], availableEquity: number | null): ReportSheet[] {
  const sheets: ReportSheet[] = [];
  const add = (title: string, rows: Value[][]) => sheets.push({ title, rows: rows.map((row) => row.map((v) => cell(v))) });
  add("物件概要", [
    ["項目", "登録内容"], ["物件名", property.name || null], ["所在地", property.address || null],
    ["物件種別", property.type], ["販売価格（円）", property.askingPrice], ["面積（㎡）", property.area],
    ["土地面積（㎡）", property.landArea], ["築年月", property.builtDate || (property.builtYear ? `${property.builtYear}年` : null)],
    ["構造", property.structure || null], ["管理費（月額・円）", property.managementFee],
    ["修繕積立金（月額・円）", property.repairReserve],
  ]);
  add("購入資金計画", [["プラン", "販売価格（円）", "諸費用（円）", "借入合計（円）", "必要自己資金（円）", "自己資金差額（円）"],
    ...plans.map(({label, input, result}) => [label, input.propertyPrice, result.initialCost, result.loanAmount, input.equity, availableEquity == null ? null : availableEquity - input.equity])]);
  sheets[1].rows.slice(1).forEach((row, index) => { const n = index + 2; row[4].formula = `B${n}+C${n}-D${n}`; });
  add("融資比較", [["プラン", "借入（円）", "平均月返済（円）", "初年度CF（円）", "税引後CF（円）", "DSCR", "5年利益（円）", "10年利益（円）", "20年利益（円）", "35年利益（円）", "IRR（%）", "NPV（円）"],
    ...plans.map(({label, result, long, taxReady}) => [label, result.loanAmount, result.annualDebtService / 12, result.annualCashFlow,
      taxReady ? result.years[0].afterTaxCashFlow : null, amount(result.dscr),
      ...[5,10,20,35].map((year) => taxReady ? amount(long.years[year - 1]?.saleProfitAfterTax) : null),
      taxReady ? amount(result.irr) : null, taxReady ? amount(result.npv) : null])]);
  add("年次収支", [["プラン", "年", "実効賃料（円）", "運営費（円）", "大規模修繕（円）", "返済（円）", "税引前CF（円）", "税引後CF（円）", "残債（円）"],
    ...plans.flatMap(({label, long, taxReady}) => long.years.map((year) => [label, year.year, year.effectiveRent, year.operatingExpense,
      year.majorRepair, year.debtService, year.cashFlow, taxReady ? year.afterTaxCashFlow : null, year.loanBalance]))]);
  sheets[3].rows.slice(1).forEach((row, index) => { const n = index + 2; row[6].formula = `C${n}-D${n}-E${n}-F${n}`; });
  add("月次収支", [["プラン", "年", "月", "賃料（円）", "費用（円）", "返済（円）", "税引前CF（円）", "税引後CF（円）"],
    ...plans.flatMap(({label, input, long, taxReady}) => monthlyCashFlow(input, long.years).map((m) =>
      [label, m.year, m.month, m.rent, m.expense, m.payment, m.beforeTax, taxReady ? m.afterTax : null]))]);
  sheets[4].rows.slice(1).forEach((row, index) => { const n = index + 2; row[6].formula = `D${n}-E${n}-F${n}`; });
  add("税負担比較", [["プラン", "年", "減価償却（円）", "投資前税額（円）", "投資後税額（円）", "差額（円）"],
    ...plans.flatMap<Value[]>(({label, long, taxReady}) => taxReady ? long.years.map((y) => [label, y.year, y.depreciation, y.taxWithout, y.taxWith, y.taxDifference]) : [[label, null, null, null, null, null]])]);
  add("売却戦略", [["プラン", "売却年", "売却価格（円）", "売却費用（円）", "残債（円）", "譲渡税（円）", "手取り（円）", "税引後投資総利益（円）"],
    ...plans.map(({label, input, result, taxReady}) => {
      const y = result.years.at(-1)!;
      return [label, taxReady ? y.year : null, taxReady ? y.estimatedSalePrice : null, taxReady ? y.estimatedSalePrice * input.saleCostRate / 100 : null,
        taxReady ? y.loanBalance : null, taxReady ? y.saleTax : null, taxReady ? y.saleNet : null, taxReady ? y.saleProfitAfterTax : null];
    })]);
  add("ストレステスト", [["プラン", "ストレス後年間税引前CF（円）"], ...plans.map(({label, stress}) => [label, stress])]);
  add("レントロール", [["住戸", "間取り", "面積（㎡）", "現況賃料（円）", "共益費（円）", "入居状況", "募集賃料（円）"],
    ...(property.rentRoll ?? []).map((r, index) => [`住戸 ${index + 1}`, r.layout || null, r.area, r.rent, r.fee, r.occupied ? "入居" : "空室", r.askingRent])]);
  add("計算前提・出典", [["項目", "前提・出典"], ["物件・融資条件", "画面で確認した登録情報"],
    ["税務", "令和8年税率を全期間に適用した概算。譲渡の長期区分は6年目からとする簡略計算。"],
    ["月次配賦", "通常経費・賃料・概算税差を12等分。修繕は年末計上。"],
    ["Excelの更新範囲", "自己資金と税引前CFの算式を収録。金利や税務条件の変更はWebで再計算・再出力。"],
    ["外部変動", "金利、賃料、空室、修繕、再売却価格の変動で収支は変わります。"],
    ["所得税率", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm"],
    ["譲渡所得", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1440.htm"],
    ...plans.flatMap(({label,input}) => input.loans.map((l) => [label, `${l.name || "借入"} ${Math.round(l.principal).toLocaleString("ja-JP")}円／${l.annualRate}%／${l.years}年`])),
    ...(property.futureCosts ?? []).map((cost) => ["将来費用", `${cost.year}年目 ${cost.amount.toLocaleString("ja-JP")}円 ${cost.recurring ? "以後毎年" : "一回"}`])]);
  return sheets;
}
