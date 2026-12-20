"use client";

import { useState } from "react";
import { loanSchedule, simulateInvestment, defaultInvestmentInput, type InvestmentInput, type InvestmentLoan } from "@/lib/investment-simulation";
import type { FocusProperty, LoanProduct } from "@/lib/property-finance";

type Plan = { id: string; name: string; loans: InvestmentLoan[] };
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
  const [sort, setSort] = useState("収支");
  const [productId, setProductId] = useState("");
  const price = property.askingPrice;
  const rent = property.type === "区分マンション"
    ? property.monthlyRent == null ? null : property.monthlyRent * 12
    : property.annualCurrentRent;
  const expense = annualExpense ?? (property.type === "一棟アパート" ? property.annualOperatingCost : null);
  const update = (planId: string, transform: (plan: Plan) => Plan) =>
    setPlans((old) => old.map((plan) => plan.id === planId ? transform(plan) : plan));
  const addPlan = () => {
    const product = products.find((item) => item.id === productId);
    if (product && (product.appliedRate == null || product.ltv == null || !product.maxYears || price == null)) return;
    const loan = newLoan();
    if (product) Object.assign(loan, {
      name: [product.institution, product.productName].join(" / "),
      principal: price! * product.ltv! / 100, annualRate: product.appliedRate,
      years: Math.min(50, product.maxYears!), rateType: product.rateType === "変動" ? "variable" : "fixed",
    });
    setPlans((old) => [...old, { id: crypto.randomUUID(), name: product ? loan.name : `融資プラン ${old.length + 1}`, loans: [loan] }]);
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
          units: property.units ?? 0, occupiedUnits: property.occupiedUnits ?? 0, monthlyFullRent: rent / 12,
          vacancyRate: 0, annualRentDecline: 0, managementRate: 0, utilitiesAnnual: 0, cleaningAnnual: 0,
          repairAnnual: 0, reserveAnnual: 0, advertisingAnnual: 0, turnoverAnnual: 0, propertyTaxAnnual: 0,
          cityPlanningTaxAnnual: 0, insuranceAnnual: 0, otherAnnual: expense, majorRepairs: [],
          loans: plan.loans, years: 50, investorAge: 0, salaryIncome: 0, otherIncome: 0,
          incomeDeductions: 0, salePriceChange: 0, saleCostRate: 0, discountRate: 0,
        }
      : null;
    const result = input && simulateInvestment(input);
    const stressDebt = plan.loans.reduce((sum, loan) => sum +
      (loanSchedule({ ...loan, rateRise: loan.rateRise + rateShock }, 1)[0]?.payment ?? 0), 0);
    const stressed = result && rent! * (1 - rentShock / 100) * (1 - vacancyShock / 100)
      - expense! - managementIncrease - repairIncrease - stressDebt;
    return { plan, equity, schedules, result, input, stressed };
  }).sort((a, b) => sort === "自己資金" ? (a.equity ?? Infinity) - (b.equity ?? Infinity)
    : sort === "ストレス後" ? (b.stressed ?? -Infinity) - (a.stressed ?? -Infinity)
    : (b.result?.annualCashFlow ?? -Infinity) - (a.result?.annualCashFlow ?? -Infinity));
  const numeric = (label: string, value: number | null, change: (value: number | null) => void, max?: number) =>
    <label>{label}<input type="number" min="0" max={max} step="any" value={value ?? ""} onChange={(event) => {
      const next = event.currentTarget.valueAsNumber;
      change(Number.isFinite(next) ? Math.max(0, Math.min(max ?? Infinity, next)) : null);
    }} /></label>;

  return <div className="customerMatch">
    <h3>複数ローン・金融機関別50年収支</h3>
    <p>{property.name || "物件名未取得"}／{property.address || "所在地未取得"}／{property.type}／現況年間賃料 {rent == null ? "未取得" : money(rent)}</p>
    <p>現況賃料を基準にした税引前比較です。区分の年間運営費には管理費・修繕積立金を含めて入力してください。変動金利の上昇幅は第1回返済から適用し、元利均等は残元本と残期間で再計算します。</p>
    <div>{numeric("購入諸費用合計", cost, setCost)}
      {numeric("年間運営費合計", expense, setAnnualExpense)}
      {numeric("変動金利上昇幅（ポイント）", rateShock, (v) => setRateShock(v ?? 0), 3)}
      {numeric("賃料下落率（%）", rentShock, (v) => setRentShock(v ?? 0), 20)}
      {numeric("追加空室控除（%）", vacancyShock, (v) => setVacancyShock(v ?? 0), 100)}
      {numeric("年間管理費増額", managementIncrease, (v) => setManagementIncrease(v ?? 0))}
      {numeric("年間修繕費増額", repairIncrease, (v) => setRepairIncrease(v ?? 0))}
      <label>並び替え<select value={sort} onChange={(e) => setSort(e.target.value)}><option>収支</option><option>自己資金</option><option>ストレス後</option></select></label>
      <label>融資商品<select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">手入力</option>{products.filter((p) => p.appliedRate != null && p.ltv != null && p.maxYears && p.source && p.confirmedAt).map((p) => <option key={p.id} value={p.id}>{p.institution} {p.productName}</option>)}</select></label>
    </div>
    <button onClick={addPlan}>融資プランを追加</button>
    {rows.length > 0 && <div className="longTable"><table><thead><tr><th>プラン</th><th>初期自己資金</th><th>初年度平均月返済</th><th>年間収支</th><th>DSCR</th><th>ストレス後年間収支</th><th>総利息</th></tr></thead><tbody>
      {rows.map(({plan, equity, result, stressed, schedules}) => <tr key={plan.id}><th>{plan.name}</th><td>{equity == null ? "未取得" : equity < 0 ? "借入が資金使途を超過" : money(equity)}</td><td>{money(schedules.reduce((sum, schedule) => sum + (schedule[0]?.payment ?? 0), 0) / 12)}</td><td>{result ? money(result.annualCashFlow) : "算定不能"}</td><td>{result && Number.isFinite(result.dscr) ? result.dscr.toFixed(2) : "—"}</td><td>{stressed == null ? "算定不能" : money(stressed)}</td><td>{money(schedules.flat().reduce((sum, year) => sum + year.interest, 0))}</td></tr>)}
    </tbody></table></div>}
    {rows.map(({ plan, schedules, result, input }) => <details key={plan.id}><summary>{plan.name}の条件・年次返済</summary>
      <button disabled={!input} onClick={() => {
        if (!input) return;
        window.dispatchEvent(new CustomEvent("rea-investment-plan", { detail: { ...input, landPrice: 0 } }));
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
