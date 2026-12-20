"use client";

import { useState } from "react";
import { loanSchedule, simulateInvestment, defaultInvestmentInput, type InvestmentInput, type InvestmentLoan } from "@/lib/investment-simulation";
import { loanProductQuality, propertyOperations, type FocusProperty, type LoanProduct } from "@/lib/property-finance";
import { summarizeRentRoll } from "@/lib/rent-roll";
import CustomerProposal from "./CustomerProposal";
import { buildCustomerProposal, type ProposalPlan } from "@/lib/proposal-report";

type Plan = { id: string; name: string; loans: InvestmentLoan[]; internal: boolean; customerApproved?: boolean };
const money = (value: number) => Math.round(value).toLocaleString("ja-JP") + "円";
const newLoan = (): InvestmentLoan => ({
  id: crypto.randomUUID(), name: "物件購入ローン", principal: 0, annualRate: 0, years: 35,
  method: "annuity", rateType: "fixed", rateRise: 0, prepayments: [],
});

export default function FinancePlans({ property, products }: { property: FocusProperty; products: LoanProduct[] }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [cost, setCost] = useState<number | null>(null);
  const [annualExpense, setAnnualExpense] = useState<number | null>(null);
  const [rateShock, setRateShock] = useState(0);
  const [rentShock, setRentShock] = useState(0);
  const [vacancyShock, setVacancyShock] = useState(0);
  const [managementIncrease, setManagementIncrease] = useState(0);
  const [repairIncrease, setRepairIncrease] = useState(0);
  const [saleShock, setSaleShock] = useState(0);
  const [saleYear, setSaleYear] = useState(10);
  const [buildingPrice, setBuildingPrice] = useState<number | null>(null);
  const [taxableIncome, setTaxableIncome] = useState<number | null>(null);
  const [usefulLife, setUsefulLife] = useState<number | null>(null);
  const [saleCostRate, setSaleCostRate] = useState<number | null>(null);
  const [discountRate, setDiscountRate] = useState<number | null>(null);
  const [salePriceChange, setSalePriceChange] = useState<number | null>(null);
  const [availableEquity, setAvailableEquity] = useState<number | null>(null);
  const [sort, setSort] = useState("収支");
  const [productId, setProductId] = useState("");
  const price = property.askingPrice;
  const operations = propertyOperations(property);
  const rent = operations.currentAnnual;
  const expense = annualExpense ?? operations.annualExpense;
  const recordedBuildingPrice = buildingPrice ?? property.acquisitionBuildingPrice ?? null;
  const roll = property.rentRoll?.length ? summarizeRentRoll(property.rentRoll) : null;
  const futureCosts = property.futureCosts ?? [];
  const update = (planId: string, transform: (plan: Plan) => Plan) =>
    setPlans((old) => old.map((plan) => plan.id === planId ? { ...transform(plan), customerApproved: false } : plan));
  const addPlan = () => {
    const product = products.find((item) => item.id === productId);
    if (productId && (!product || loanProductQuality(product) || product.appliedRate == null || product.ltv == null || !product.maxYears || price == null)) return;
    const loan = newLoan();
    if (product) Object.assign(loan, {
      name: [product.institution, product.productName].join(" / "),
      principal: price! * product.ltv! / 100, annualRate: product.appliedRate,
      years: Math.min(50, product.maxYears!), rateType: product.rateType === "変動" ? "variable" : "fixed",
    });
    setPlans((old) => [...old, { id: crypto.randomUUID(), name: product ? loan.name : `融資プラン ${old.length + 1}`, loans: [loan], internal: product?.visibility === "社内限定" }]);
  };
  const rows = plans.map((plan) => {
    const borrowed = plan.loans.reduce((sum, loan) => sum + loan.principal, 0);
    const equity = price == null || cost == null ? null : price + cost - borrowed;
    const schedules = plan.loans.map((loan) => loanSchedule(loan));
    const input: InvestmentInput | null = price != null && price > 0 && rent != null && expense != null && equity != null && equity >= 0
      ? {
          ...defaultInvestmentInput, propertyType: property.type, propertyPrice: price,
          landPrice: price, buildingPrice: 0, equity, downPayment: Math.max(0, price - borrowed),
          brokerage: 0, registration: 0, loanFee: 0, acquisitionTax: 0, insuranceInitial: 0, otherInitial: cost!,
          units: roll?.units ?? property.units ?? 0, occupiedUnits: roll?.occupied ?? property.occupiedUnits ?? 0, monthlyFullRent: rent / 12,
          vacancyRate: 0, annualRentDecline: 0, managementRate: 0, utilitiesAnnual: 0, cleaningAnnual: 0,
          repairAnnual: 0, reserveAnnual: 0, advertisingAnnual: 0, turnoverAnnual: 0, propertyTaxAnnual: 0,
          cityPlanningTaxAnnual: 0, insuranceAnnual: 0, otherAnnual: expense,
          majorRepairs: futureCosts.filter((cost) => !cost.recurring),
          operatingCostIncreases: futureCosts.filter((cost) => cost.recurring),
          propertyDetails: {
            name: property.name, address: property.address, area: property.area, landArea: property.landArea,
            builtDate: property.builtDate ?? property.builtYear?.toString(), structure: property.structure,
            fullAnnualRent: operations.fullAnnual, managementFee: property.managementFee, repairReserve: property.repairReserve,
          },
          loans: plan.loans, years: 50, investorAge: 0, salaryIncome: 0, otherIncome: 0,
          incomeDeductions: 0, salePriceChange: 0, saleCostRate: 0, discountRate: 0,
        }
      : null;
    const result = input && simulateInvestment(input);
    const taxInput = input && recordedBuildingPrice != null && recordedBuildingPrice <= price! &&
      (property.acquisitionLandPrice == null || property.acquisitionLandPrice + recordedBuildingPrice === price) &&
      taxableIncome != null && usefulLife != null && usefulLife >= 2 &&
      saleCostRate != null && discountRate != null && salePriceChange != null
      ? { ...input, buildingPrice: recordedBuildingPrice, landPrice: price! - recordedBuildingPrice, usefulLife,
          otherIncome: taxableIncome, saleCostRate, discountRate, salePriceChange, years: saleYear }
      : null;
    const exit = taxInput && simulateInvestment(taxInput);
    const long = taxInput && simulateInvestment({ ...taxInput, years: 50 });
    const stressExit = taxInput && simulateInvestment({
      ...taxInput, monthlyFullRent: rent! / 12 * (1 - rentShock / 100), vacancyRate: vacancyShock,
      otherAnnual: expense! + managementIncrease + repairIncrease,
      salePriceChange: ((1 + taxInput.salePriceChange / 100) * Math.pow(1 - saleShock / 100, 1 / saleYear) - 1) * 100,
      loans: taxInput.loans.map((loan) => ({ ...loan, rateRise: loan.rateRise + rateShock })),
    });
    const stressDebt = plan.loans.reduce((sum, loan) => sum +
      (loanSchedule({ ...loan, rateRise: loan.rateRise + rateShock }, 1)[0]?.payment ?? 0), 0);
    const stressed = result && rent! * (1 - rentShock / 100) * (1 - vacancyShock / 100)
      - expense! - managementIncrease - repairIncrease - stressDebt;
    const stressNoi = rent == null || expense == null ? null : rent * (1 - rentShock / 100) * (1 - vacancyShock / 100) - expense - managementIncrease - repairIncrease;
    const cashAt = (rise: number) => stressNoi! - plan.loans.reduce((sum, loan) => sum +
      (loanSchedule({ ...loan, rateRise: loan.rateRise + rise }, 1)[0]?.payment ?? 0), 0);
    let threshold = "賃料・経費が未確認";
    if (stressNoi != null) {
      if (cashAt(0) <= 0) threshold = "上昇前から収支が非黒字";
      else if (!plan.loans.some((loan) => loan.rateType === "variable" && loan.principal > 0 && (loan.rateResetMonth ?? 1) <= 12)) threshold = "初年度の変動金利対象なし";
      else if (cashAt(30) > 0) threshold = "+30ポイント以内に転落なし";
      else {
        let low = 0, high = 30;
        for (let i = 0; i < 24; i++) {
          const mid = (low + high) / 2;
          if (cashAt(mid) > 0) low = mid; else high = mid;
        }
        threshold = `変動金利 +${high.toFixed(2)}ポイント`;
      }
    }
    return { plan, equity, schedules, result, input, stressed, threshold, taxInput, exit, long, stressExit };
  });
  const horizons = [5, 10, 20, 35];
  const rank = (row: typeof rows[number]) => {
    const year = Number(sort.match(/^\d+/)?.[0]);
    if (year) return row.long?.years[year - 1]?.saleProfitAfterTax;
    switch (sort) {
      case "自己資金": return row.equity != null && row.equity >= 0 ? -row.equity : null;
      case "税引後収支": return row.exit?.years[0].afterTaxCashFlow;
      case "IRR": return row.exit?.irr;
      case "NPV": return row.exit?.npv;
      case "DSCR": return row.result && Number.isFinite(row.result.dscr) ? row.result.dscr : null;
      case "ストレス後": return row.stressed;
      default: return row.result?.annualCashFlow;
    }
  };
  rows.sort((a, b) => (rank(b) ?? -Infinity) - (rank(a) ?? -Infinity));
  const numeric = (label: string, value: number | null, change: (value: number | null) => void, max?: number) =>
    <label>{label}<input type="number" min="0" max={max} step="any" value={value ?? ""} onChange={(event) => {
      const next = event.currentTarget.valueAsNumber;
      change(Number.isFinite(next) ? Math.max(0, Math.min(max ?? Infinity, next)) : null);
    }} /></label>;

  const reportPlans: ProposalPlan[] = rows.flatMap((row) => {
    const input = row.taxInput ?? row.input;
    const result = row.exit ?? row.result;
    const long = row.long ?? row.result;
    if (!row.plan.customerApproved || row.plan.internal || !input || !result || !long) return [];
    return [{ label: row.plan.name, input, result, long, taxReady: !!row.taxInput, stress: row.stressed }];
  });
  return <div className="customerMatch">
    <h3>複数ローン・金融機関別50年収支</h3>
    <p>{property.name || "物件名未取得"}／{property.address || "所在地未取得"}／{property.type}／現況年間賃料 {rent == null ? "未取得" : money(rent)}</p>
    <p>区分の年間運営費には管理費・修繕積立金を含めて入力してください。変動金利は指定月から変更し、元利均等は残元本と残期間で再計算します。赤字転落は初年度の税引前収支で判定します。</p>
    <p>税引後は令和8年の税率を全期間に適用する概算です。所得税・復興特別所得税と住民税所得割を合算し、譲渡の長期区分は6年目からと簡略化します。購入諸費用は全額取得費に含める仮定です。</p>
    <div>{numeric("購入諸費用合計", cost, setCost)}
      {numeric("年間運営費合計", expense, setAnnualExpense)}
      {numeric("変動金利上昇幅（ポイント）", rateShock, (v) => setRateShock(v ?? 0), 3)}
      {numeric("賃料下落率（%）", rentShock, (v) => setRentShock(v ?? 0), 20)}
      {numeric("追加空室控除（%）", vacancyShock, (v) => setVacancyShock(v ?? 0), 100)}
      {numeric("年間管理費増額", managementIncrease, (v) => setManagementIncrease(v ?? 0))}
      {numeric("年間修繕費増額", repairIncrease, (v) => setRepairIncrease(v ?? 0))}
      {numeric("売却価格下落率（%）", saleShock, (v) => setSaleShock(v ?? 0), 100)}
      {numeric("売却年", saleYear, (v) => setSaleYear(Math.max(1, Math.floor(v ?? 1))), 50)}
      {numeric("建物取得価格", recordedBuildingPrice, setBuildingPrice)}
      {numeric("投資前の課税所得", taxableIncome, setTaxableIncome)}
      {numeric("償却期間（年）", usefulLife, setUsefulLife, 50)}
      {numeric("売却費用率（%）", saleCostRate, setSaleCostRate, 100)}
      {numeric("割引率（%）", discountRate, setDiscountRate, 100)}
      <label>売却価格の年変動率（%）<input type="number" min="-100" step="any" value={salePriceChange ?? ""} onChange={(event) => { const value = event.currentTarget.valueAsNumber; setSalePriceChange(Number.isFinite(value) ? Math.max(-100, value) : null); }} /></label>
      {numeric("用意できる自己資金", availableEquity, setAvailableEquity)}
      <label>並び替え<select value={sort} onChange={(e) => setSort(e.target.value)}>{["収支", "自己資金", "税引後収支", ...horizons.map((year) => `${year}年後投資利益`), "IRR", "NPV", "DSCR", "ストレス後"].map((option) => <option key={option}>{option}</option>)}</select></label>
      <label>融資商品<select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">手入力</option>{products.filter((p) => p.ltv != null && !loanProductQuality(p)).map((p) => <option key={p.id} value={p.id}>{p.institution} {p.productName}</option>)}</select></label>
    </div>
    <button onClick={addPlan}>融資プランを追加</button>
    <CustomerProposal sheets={reportPlans.length ? buildCustomerProposal(property, reportPlans, availableEquity) : null} />
    {rows.length > 0 && <div className="longTable"><table><thead><tr><th>プラン</th><th>初期自己資金</th><th>初年度平均月返済</th><th>年間収支</th><th>DSCR</th><th>ストレス後年間収支</th><th>総利息</th></tr></thead><tbody>
      {rows.map(({plan, equity, result, stressed, schedules}) => <tr key={plan.id}><th>{plan.name}</th><td>{equity == null ? "未取得" : equity < 0 ? "借入が資金使途を超過" : money(equity)}</td><td>{money(schedules.reduce((sum, schedule) => sum + (schedule[0]?.payment ?? 0), 0) / 12)}</td><td>{result ? money(result.annualCashFlow) : "算定不能"}</td><td>{result && Number.isFinite(result.dscr) ? result.dscr.toFixed(2) : "—"}</td><td>{stressed == null ? "算定不能" : money(stressed)}</td><td>{money(schedules.flat().reduce((sum, year) => sum + year.interest, 0))}</td></tr>)}
    </tbody></table></div>}
    {rows.length > 0 && <div className="longTable"><table><thead><tr><th>税引後・出口比較</th>{rows.map(({plan}) => <th key={plan.id}>{plan.name}</th>)}</tr></thead><tbody>
      {[
        ["自己資金との差", (r: typeof rows[number]) => availableEquity == null || r.equity == null || r.equity < 0 ? null : availableEquity - r.equity],
        ["初年度税引後CF", (r: typeof rows[number]) => r.exit?.years[0].afterTaxCashFlow],
        ["初年度所得税・住民税等", (r: typeof rows[number]) => r.exit?.years[0].taxWith],
        ["初年度減価償却", (r: typeof rows[number]) => r.exit?.annualDepreciation],
        ...horizons.map((year) => [`${year}年後投資利益`, (r: typeof rows[number]) => r.long?.years[year - 1].saleProfitAfterTax] as const),
        ["売却価格", (r: typeof rows[number]) => r.exit?.years[saleYear - 1].estimatedSalePrice],
        ["売却費用", (r: typeof rows[number]) => r.exit && r.exit.years[saleYear - 1].estimatedSalePrice * saleCostRate! / 100],
        ["売却時残債", (r: typeof rows[number]) => r.exit?.years[saleYear - 1].loanBalance],
        ["譲渡税", (r: typeof rows[number]) => r.exit?.years[saleYear - 1].saleTax],
        ["売却時手取り", (r: typeof rows[number]) => r.exit?.years[saleYear - 1].saleNet],
        ["累積税引後CF", (r: typeof rows[number]) => { const year = r.exit?.years[saleYear - 1]; return year && year.cumulativeCashFlow + year.cumulativeTaxDifference; }],
        ["税引後投資総利益", (r: typeof rows[number]) => r.exit?.years[saleYear - 1].saleProfitAfterTax],
        ["NPV", (r: typeof rows[number]) => r.exit?.npv],
        ["ストレス後税引後投資総利益", (r: typeof rows[number]) => r.stressExit?.years[saleYear - 1].saleProfitAfterTax],
      ].map(([label, calculate]) => <tr key={label as string}><th>{label as string}</th>{rows.map((row) => {
        const value = (calculate as (row: typeof rows[number]) => number | null | undefined)(row);
        return <td key={row.plan.id}>{value == null ? "未確認・算定不能" : money(value)}</td>;
      })}</tr>)}
      <tr><th>IRR</th>{rows.map(({plan, exit}) => <td key={plan.id}>{exit?.irr == null ? "算定不能" : `${exit.irr.toFixed(2)}%`}</td>)}</tr>
      <tr><th>損益分岐入居率（満室賃料基準）</th>{rows.map(({plan, result}) => <td key={plan.id}>
        {result && !!operations.fullAnnual ? `${((result.years[0].operatingExpense + result.years[0].majorRepair + result.annualDebtService) / operations.fullAnnual * 100).toFixed(1)}%` : "算定不能"}
      </td>)}</tr>
      <tr><th>赤字転落条件</th>{rows.map(({plan, threshold}) => <td key={plan.id}>{threshold}</td>)}</tr>
    </tbody></table></div>}
    {rows.map(({ plan, schedules, result, input, taxInput }) => <details key={plan.id}><summary>{plan.name}の条件・年次返済</summary>
      <label>顧客向け帳票に含める<input type="checkbox" disabled={plan.internal || !input} checked={!!plan.customerApproved} onChange={(event) => {
        const checked = event.target.checked;
        setPlans((old) => old.map((p) => p.id === plan.id ? { ...p, customerApproved: checked } : p));
      }} /></label>
      <button disabled={!input} onClick={() => {
        if (!input) return;
        window.dispatchEvent(new CustomEvent("rea-investment-plan", { detail: taxInput ?? { ...input, landPrice: 0 } }));
        document.getElementById("investment-simulator")?.scrollIntoView();
      }}>投資シミュレーターへ反映</button>
      <label>プラン名<input value={plan.name} onChange={(e) => update(plan.id, (p) => ({ ...p, name: e.target.value }))} /></label>
      {plan.loans.map((loan, index) => {
        const patch = (changes: Partial<InvestmentLoan>) => update(plan.id, (p) => ({ ...p, loans: p.loans.map((item) => item.id === loan.id ? { ...item, ...changes } : item) }));
        return <fieldset key={loan.id} className="focusForm"><legend>借入 {index + 1}</legend>
          <label>金融機関・借入目的<input value={loan.name} onChange={(e) => patch({ name: e.target.value })} /></label>
          {numeric("借入額", loan.principal, (v) => patch({ principal: v ?? 0 }))}
          {numeric("適用金利（%）", loan.annualRate, (v) => patch({ annualRate: v ?? 0 }))}
          {numeric("期間（年）", loan.years, (v) => patch({ years: Math.max(1, Math.floor(v ?? 1)) }), 50)}
          <label>返済方式<select value={loan.method} onChange={(e) => patch({ method: e.target.value as InvestmentLoan["method"] })}><option value="annuity">元利均等</option><option value="equalPrincipal">元金均等</option></select></label>
          <label>金利タイプ<select value={loan.rateType} onChange={(e) => patch({ rateType: e.target.value as InvestmentLoan["rateType"] })}><option value="fixed">固定</option><option value="variable">変動</option></select></label>
          {loan.rateType === "variable" && numeric("金利改定月", loan.rateResetMonth ?? 1, (v) => patch({ rateResetMonth: Math.max(1, Math.floor(v ?? 1)) }), 600)}
          {numeric("繰上返済月", loan.prepayments[0]?.month ?? null, (v) => patch({ prepayments: [{ month: Math.floor(v ?? 0), amount: loan.prepayments[0]?.amount ?? 0 }] }), 600)}
          {numeric("繰上返済額", loan.prepayments[0]?.amount ?? null, (v) => patch({ prepayments: [{ month: loan.prepayments[0]?.month ?? 0, amount: v ?? 0 }] }))}
          <button onClick={() => update(plan.id, (p) => ({ ...p, loans: p.loans.filter((item) => item.id !== loan.id) }))}>借入を削除</button>
        </fieldset>;
      })}
      <button onClick={() => update(plan.id, (p) => ({ ...p, loans: [...p.loans, { ...newLoan(), name: "追加借入" }] }))}>組み合わせに借入を追加</button>
      <button onClick={() => setPlans((old) => old.filter((p) => p.id !== plan.id))}>プランを削除</button>
      <div className="longTable"><table><thead><tr><th>年</th><th>合算元金</th><th>合算利息</th><th>合算残高</th><th>累積収支</th></tr></thead><tbody>{Array.from({ length: 50 }, (_, index) => {
        const sum = (key: "principal" | "interest" | "balance") => schedules.reduce((total, schedule) => total + (schedule.find((year) => year.year === index + 1)?.[key] ?? 0), 0);
        return <tr key={index}><th>{index + 1}</th><td>{money(sum("principal"))}</td><td>{money(sum("interest"))}</td><td>{money(sum("balance"))}</td><td>{result ? money(result.years[index].cumulativeCashFlow) : "算定不能"}</td></tr>;
      })}</tbody></table></div>
      {schedules.map((schedule, index) => <details key={plan.loans[index].id}><summary>借入 {index + 1} 個別返済予定表</summary>
        <div className="longTable"><table><thead><tr><th>年</th><th>元金</th><th>利息</th><th>残高</th></tr></thead><tbody>
          {schedule.map((year) => <tr key={year.year}><th>{year.year}</th><td>{money(year.principal)}</td><td>{money(year.interest)}</td><td>{money(year.balance)}</td></tr>)}
        </tbody></table></div>
      </details>)}
    </details>)}
  </div>;
}
