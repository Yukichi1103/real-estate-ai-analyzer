"use client";

import { useState } from "react";
import { analyzePurchases, indicativeTerm, type Purchase } from "@/lib/customer-investment";
import { propertyOperations, type FocusProperty, type LoanProduct } from "@/lib/property-finance";
import RepaymentStrategies from "./RepaymentStrategies";
import type { RepaymentPurchase } from "@/lib/repayment-strategy";
import type { PropertyTaxInput, TaxCustomer, TaxPurchase } from "@/lib/customer-tax";
import RentMarket, { type RentReportSummary } from "./RentMarket";
import { exampleChanges, monthlyRent, scenarioNames, type RentScenario } from "@/lib/rent-market";

const blank: Purchase = { name: "", price: null, costs: null, annualRent: null, annualExpenses: null,
  loan: null, rate: null, years: null, startMonth: "" };
type Slot = RepaymentPurchase & { propertyId?: string; productId?: string; taxDraft?: Partial<Record<keyof PropertyTaxInput, number | null>>;
  grossRent?: number | null; scenario?: RentScenario; changes?: Partial<Record<RentScenario, number>>;
  vacancy?: Partial<Record<RentScenario, number>> };
const family = ["16〜18歳・23〜69歳", "19〜22歳", "70歳以上・同居老親等以外", "70歳以上・同居老親等"];
const yen = (n: number | null) => n == null ? "未確認" : Math.round(n).toLocaleString("ja-JP") + "円";
const numberField = (label: string, value: number | null, change: (n: number | null) => void) =>
  <label>{label}<input type="number" min="0" step="any" value={value ?? ""} onChange={(event) => {
    const n = event.currentTarget.valueAsNumber;
    change(Number.isFinite(n) && n >= 0 ? n : null);
  }} /></label>;

export default function CustomerInvestment({ properties, products }: { properties: FocusProperty[]; products: LoanProduct[] }) {
  const [slots, setSlots] = useState<Slot[]>([{ ...blank }]);
  const [rentReport, setRentReport] = useState<RentReportSummary[]>([]);
  const [customer, setCustomer] = useState<Record<string, number | null>>({});
  const [spouse, setSpouse] = useState<"なし" | "あり" | "70歳以上">("なし");
  const [confirmed, setConfirmed] = useState(false);
  const update = (index: number, patch: Partial<Slot>) => {
    if ("propertyId" in patch || "startMonth" in patch || "name" in patch) setRentReport([]);
    setSlots((old) => old.map((p, i) => i === index ? { ...p, ...patch } : p));
  };
  const customerField = (label: string) => numberField(label, customer[label] ?? null, (value) => setCustomer((old) => ({ ...old, [label]: value })));
  const modeledSlots = slots.map((slot) => ({ ...slot, rentAssumption: slot.scenario && slot.grossRent != null ? {
    grossAnnual: slot.grossRent, change: slot.changes?.[slot.scenario] ?? exampleChanges[slot.scenario],
    vacancy: slot.vacancy?.[slot.scenario] ?? 0,
  } : undefined }));
  const { results, total, months, sameMonth } = analyzePurchases(modeledSlots);
  const [calendarYear, setCalendarYear] = useState("");
  const years = [...new Set(months.map((row) => row.month.split("-")[0]))];
  const visibleYear = years.includes(calendarYear) ? calendarYear : years[0];
  const eligibleProducts = products.filter((product) => product.visibility === "公開" && product.confirmedAt && product.source);
  const dependentCounts = family.map((label) => customer[label] ?? 0) as TaxCustomer["dependents"];
  const counts = [...dependentCounts, customer["16歳未満の扶養人数"] ?? 0];
  const salaryChange = customer["給与変更年"] ?? null;
  const taxCustomer: TaxCustomer | null = confirmed && customer["年収"] != null &&
    customer["年間社会保険料"] != null && customer["扶養人数"] != null &&
    counts.every(Number.isInteger) && counts.reduce((sum, count) => sum + count, 0) === customer["扶養人数"] &&
    (spouse === "なし" || customer["配偶者の合計所得"] != null) &&
    (salaryChange == null || (Number.isInteger(salaryChange) && customer["変更後の給与年収"] != null))
    ? { salary: customer["年収"], social: customer["年間社会保険料"],
        otherIncome: customer["その他所得"] ?? 0, otherNational: customer["所得税のその他所得控除"] ?? 0,
        otherLocal: customer["住民税のその他所得控除"] ?? 0, dependents: dependentCounts,
        spouseIncome: spouse === "なし" ? null : customer["配偶者の合計所得"]!,
        spouseSenior: spouse === "70歳以上", salaryReductionYear: salaryChange ?? undefined,
        reducedSalary: customer["変更後の給与年収"] ?? undefined }
    : null;
  const taxPurchases: TaxPurchase[] = modeledSlots.map((slot) => {
    const property = properties.find((p) => p.id === slot.propertyId);
    const draft = slot.taxDraft;
    const building = draft?.building ?? property?.acquisitionBuildingPrice ?? null;
    const life = draft?.life, expenses = draft?.deductibleExpenses;
    const landInterestPercent = slot.loan === 0 ? 0 : draft?.landInterestPercent;
    return { ...slot, tax: building != null && building <= (slot.price ?? 0) && life != null && Number.isInteger(life) && life >= 2 && life <= 50 &&
      expenses != null && landInterestPercent != null && landInterestPercent <= 100
      ? { building, life, deductibleExpenses: expenses, landInterestPercent } : undefined };
  });
  const rentTargets = slots.map((slot, index) => {
    const property = properties.find((item) => item.id === slot.propertyId);
    const purchaseYear = Number(slot.startMonth.slice(0, 4));
    const built = property?.builtYear ?? Number(property?.builtDate?.slice(0, 4));
    return { label: slot.name || `購入物件 ${index + 1}`, target: {
      area: property?.city || "", station: property?.station || "", walk: property?.walkMinutes ?? -1,
      layout: property?.floorPlan || "", sqm: property?.area ?? 0, age: purchaseYear && built && purchaseYear >= built ? purchaseYear - built : -1,
      structure: property?.structure || "",
    } };
  });
  return <section id="customer-investment" className="customerMatch" aria-label="顧客別総合投資シミュレーター">
    <h3>顧客別総合投資シミュレーター</h3>
    <p>公開版では架空データを入力してください。入力値は画面内で処理し、顧客条件を保存しません。</p>
    <div>{["年収", "年齢", "扶養人数", "既存借入残高", "既存借入の月間返済額", "自己資金"].map((label) =>
      <div key={label}>{customerField(label)}</div>)}</div>
    <details><summary>税務用の詳細条件</summary>
      <p>居住者の給与と国内賃貸所得を対象にした概算です。扶養は適用要件を満たす人数を年齢区分別に入力してください。その他所得・その他控除の空欄は0円として試算します。</p>
      <div className="focusForm">{["年間社会保険料", "所得税のその他所得控除", "住民税のその他所得控除", "16歳未満の扶養人数", ...family, "その他所得", "給与変更年", "変更後の給与年収"].map((label) =>
        <div key={label}>{customerField(label)}</div>)}
        <label>配偶者<select value={spouse} onChange={(e) => setSpouse(e.target.value as typeof spouse)}><option>なし</option><option>あり</option><option>70歳以上</option></select></label>
        {spouse !== "なし" && customerField("配偶者の合計所得")}
      </div>
      <label><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />扶養・配偶者の適用要件と入力した税務条件を確認した</label>
    </details>
    {slots.map((slot, index) => {
      const property = properties.find((p) => p.id === slot.propertyId);
      const product = eligibleProducts.find((p) => p.id === slot.productId);
      const term = product && indicativeTerm(product, customer["年齢"] ?? null);
      const result = results[index];
      return <fieldset key={index} className="focusForm"><legend>購入物件 {index + 1}</legend>
        <label>台帳から選択<select value={slot.propertyId ?? ""} onChange={(event) => {
          const selected = properties.find((p) => p.id === event.target.value);
          const ops = selected && propertyOperations(selected);
          update(index, { ...blank, taxDraft: undefined, grossRent: ops?.fullAnnual ?? null, scenario: undefined, changes: undefined, vacancy: undefined, propertyId: selected?.id, productId: undefined, name: selected?.name ?? "",
            price: selected?.askingPrice ?? null, annualRent: ops?.currentAnnual ?? null, annualExpenses: ops?.annualExpense ?? null });
        }}><option value="">手入力</option>{properties.map((p) => <option key={p.id} value={p.id}>{p.name || "名称未確認"}（{p.type}）</option>)}</select></label>
        <label>物件名<input value={slot.name} onChange={(event) => update(index, { name: event.target.value })} /></label>
        <label>購入年月<input type="month" value={slot.startMonth} onChange={(event) => update(index, { startMonth: event.target.value })} /></label>
        {numberField("物件価格", slot.price, (price) => update(index, { price }))}
        {numberField("購入諸費用合計", slot.costs, (costs) => update(index, { costs }))}
        {numberField("現況年間賃料", slot.annualRent, (annualRent) => update(index, { annualRent }))}
        {numberField("年間運営経費", slot.annualExpenses, (annualExpenses) => update(index, { annualExpenses }))}
        <label>金融機関・商品<select value={slot.productId ?? ""} onChange={(event) => {
          const selected = eligibleProducts.find((item) => item.id === event.target.value);
          update(index, { productId: selected?.id, rate: selected?.appliedRate ?? null, years: selected ? indicativeTerm(selected, customer["年齢"] ?? null).years : null,
            loan: selected?.ltv != null && slot.price != null ? Math.min(slot.price * selected.ltv / 100, selected.maxAmount ?? Infinity) : null });
        }}><option value="">手入力</option>{eligibleProducts.filter((p) => !property || p.propertyTypes.includes(property.type)).map((p) =>
          <option key={p.id} value={p.id}>{p.institution} {p.productName}</option>)}</select></label>
        {numberField("借入額", slot.loan, (loan) => update(index, { loan }))}
        {numberField("適用金利（%）", slot.rate, (rate) => update(index, { rate }))}
        {numberField("返済期間（年）", slot.years, (years) => update(index, { years }))}
        {product && <p>{product.source} ／ 確認日 {product.confirmedAt} ／ 完済年齢上限 {product.maxAgeAtMaturity ?? "未確認"} ／ 手数料 {yen(product.fee)}</p>}
        {term && <p>{term.message} {term.years != null && <button type="button" onClick={() => update(index, { years: term.years })}>参考期間 {term.years}年を適用</button>}</p>}
        {property && <p>台帳の登録内容　{property.address || "所在地未確認"} ／ {property.builtDate || property.builtYear || "築年未確認"} ／ {property.structure || "構造未確認"} ／ {property.area ?? "面積未確認"}㎡</p>}
        <p>{result ? `必要自己資金 ${yen(result.equity)} ／ 平均月返済 ${yen(result.annualPayment / 12)} ／ 初年度税引前CF ${yen(result.annualCashFlow)} ／ 総利息 ${yen(result.interest)} ／ DSCR ${result.dscr?.toFixed(2) ?? "算定対象外"}` : "入力不足または借入額・期間が範囲外のため算定不能"}</p>
        <details><summary>35年後の家賃シナリオ</summary>
          <p>将来賃料の仮定に基づく試算です。初期値は編集用の仮定です。満室賃料に年変動を適用した後、空室損失を一度控除します。</p>
          {numberField("シナリオ基準の年間満室賃料", slot.grossRent ?? null, (grossRent) => update(index, { grossRent }))}
          <label>収支へ適用する賃料<select value={slot.scenario ?? ""} onChange={(e) => update(index, { scenario: (e.target.value || undefined) as RentScenario | undefined })}>
            <option value="">登録済みの現況賃料</option>{scenarioNames.map((name) => <option key={name} disabled={slot.grossRent == null}>{name}</option>)}
          </select></label>
          {scenarioNames.map((name) => {
            const change = slot.changes?.[name] ?? exampleChanges[name];
            const vacancy = slot.vacancy?.[name] ?? 0;
            const gross = slot.grossRent;
            const assumptions = gross == null ? undefined : { grossAnnual: gross, change, vacancy };
            const year35 = assumptions && monthlyRent(0, 35 * 12, assumptions);
            const comparison = assumptions && analyzePurchases([{ ...slot, rentAssumption: assumptions }]).results[0];
            return <fieldset key={name}><legend>{name}</legend>
              <label>賃料年変動率（%）<input type="number" min="-100" max="100" step=".1" value={change} onChange={(e) => {
                const value = e.currentTarget.valueAsNumber;
                if (Number.isFinite(value)) update(index, { changes: { ...slot.changes, [name]: Math.max(-100, Math.min(100, value)) } });
              }} /></label>
              {numberField("空室率（%）", vacancy, (value) => update(index, { vacancy: { ...slot.vacancy, [name]: Math.min(100, value ?? 0) } }))}
              <p>35年後の満室月額 {yen(assumptions ? monthlyRent(0, 420, { ...assumptions, vacancy: 0 }) : null)} ／ 実効月額 {yen(year35 ?? null)}
                ／ 初年度税引前CF {yen(comparison?.annualCashFlow ?? null)} ／ DSCR {comparison?.dscr?.toFixed(2) ?? "算定不能"}</p>
            </fieldset>;
          })}
        </details>
        <details><summary>物件別の税務前提</summary>
          <p>土地は償却対象外です。取得建物額と確認済みの税務上の耐用年数を入力してください。必要経費は利息・償却・元本を除く年間合計です。修繕積立金は必要経費算入要件を満たす場合のみ含め、資本的支出はここに含めません。</p>
          <div className="focusForm">{([
            ["建物取得価額（税務）", "building"], ["確認済み耐用年数", "life"],
            ["年間必要経費（利息・償却を除く）", "deductibleExpenses"], ["土地取得借入利息の割合（%）", "landInterestPercent"],
          ] as const).map(([label, key]) => <div key={key}>{numberField(label,
            slot.taxDraft?.[key] ?? (key === "building" ? property?.acquisitionBuildingPrice ?? null : null),
            (value) => update(index, { taxDraft: { ...slot.taxDraft, [key]: value } }))}</div>)}</div>
        </details>
        {index === slots.length - 1 && index > 0 && <button onClick={() => setSlots((old) => old.slice(0, -1))}>最後の物件を削除</button>}
      </fieldset>;
    })}
    <button disabled={slots.length >= 3} onClick={() => setSlots((old) => [...old, { ...blank }])}>購入物件を追加</button>
    <RentMarket targets={rentTargets} onReport={setRentReport} />
    <h4>購入計画の合計</h4>
    {total ? <><p>物件価格 {yen(total.price)} ／ 借入 {yen(total.loan)} ／ 必要自己資金 {yen(total.equity)} ／ 総利息 {yen(total.interest)}</p>
      {customer.自己資金 != null && <p>自己資金差額 {yen(customer.自己資金 - total.equity)}（負数は不足）</p>}
      {sameMonth && <p>初年度平均月返済 {yen(total.annualPayment / 12)} ／ 初年度税引前CF {yen(total.annualCashFlow)}</p>}
      <details><summary>暦月別の合算収支</summary>
        <p>各物件は購入月から50年間保有し、賃料と運営費を月割りします。累積額は購入時の自己資金を控除した税引前額です。</p>
        <label>表示年<select value={visibleYear} onChange={(e) => setCalendarYear(e.target.value)}>{years.map((year) => <option key={year}>{year}</option>)}</select></label>
        <div className="longTable"><table><thead><tr>{["年月", "賃料", "運営費", "返済", "購入時自己資金", "税引前CF", "累積"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{months.filter((row) => row.month.startsWith(visibleYear + "-")).map((row) => <tr key={row.key}>
            <th>{row.month}</th>{[row.rent, row.expenses, row.payment, row.equity, row.cashFlow, row.cumulative].map((n, i) => <td key={i}>{yen(n)}</td>)}
          </tr>)}</tbody></table></div>
      </details>
    </> : <p>全物件の条件を入力すると合計を表示します。</p>}
    {total && <RepaymentStrategies purchases={taxPurchases} taxCustomer={taxCustomer} age={customer["年齢"] ?? null} onEdit={update}
      report={{
        rentMatches: rentReport,
        assumptions: [["給与年収（円）", customer["年収"] ?? null], ["扶養人数", customer["扶養人数"] ?? null],
          ["自己資金（円）", customer["自己資金"] ?? null], ["年齢", customer["年齢"] ?? null],
          ["社会保険料（円）", customer["年間社会保険料"] ?? null], ["既存借入残高（円）", customer["既存借入残高"] ?? null]],
        loans: slots.map((slot, index) => {
          const product = eligibleProducts.find((item) => item.id === slot.productId);
          return [index + 1, product?.institution ?? "手入力", product?.productName ?? null, slot.loan, slot.rate, slot.years, product?.confirmedAt ?? null];
        }),
        rentCases: scenarioNames.map((label) => ({ label, assumptions: slots.map((slot) => slot.grossRent == null ? null : ({
          grossAnnual: slot.grossRent, change: slot.changes?.[label] ?? exampleChanges[label], vacancy: slot.vacancy?.[label] ?? 0,
        })) })),
      }} />}
    <p>返済は入力金利が継続する元利均等の試算です。商品条件への適合や融資承認の判定は別途確認してください。</p>
  </section>;
}
