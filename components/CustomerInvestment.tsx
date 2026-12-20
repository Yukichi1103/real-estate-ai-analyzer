"use client";

import { useState } from "react";
import { analyzePurchases, indicativeTerm, type Purchase } from "@/lib/customer-investment";
import { propertyOperations, type FocusProperty, type LoanProduct } from "@/lib/property-finance";
import RepaymentStrategies from "./RepaymentStrategies";
import type { RepaymentPurchase } from "@/lib/repayment-strategy";

const blank: Purchase = { name: "", price: null, costs: null, annualRent: null, annualExpenses: null,
  loan: null, rate: null, years: null, startMonth: "" };
type Slot = RepaymentPurchase & { propertyId?: string; productId?: string };
const yen = (n: number | null) => n == null ? "未確認" : Math.round(n).toLocaleString("ja-JP") + "円";
const numberField = (label: string, value: number | null, change: (n: number | null) => void) =>
  <label>{label}<input type="number" min="0" step="any" value={value ?? ""} onChange={(event) => {
    const n = event.currentTarget.valueAsNumber;
    change(Number.isFinite(n) && n >= 0 ? n : null);
  }} /></label>;

export default function CustomerInvestment({ properties, products }: { properties: FocusProperty[]; products: LoanProduct[] }) {
  const [slots, setSlots] = useState<Slot[]>([{ ...blank }]);
  const [customer, setCustomer] = useState<Record<string, number | null>>({});
  const update = (index: number, patch: Partial<Slot>) => setSlots((old) => old.map((p, i) => i === index ? { ...p, ...patch } : p));
  const customerField = (label: string) => numberField(label, customer[label] ?? null, (value) => setCustomer((old) => ({ ...old, [label]: value })));
  const { results, total, months, sameMonth } = analyzePurchases(slots);
  const [calendarYear, setCalendarYear] = useState("");
  const years = [...new Set(months.map((row) => row.month.split("-")[0]))];
  const visibleYear = years.includes(calendarYear) ? calendarYear : years[0];
  const eligibleProducts = products.filter((product) => product.visibility === "公開" && product.confirmedAt && product.source);
  return <section id="customer-investment" className="customerMatch" aria-label="顧客別総合投資シミュレーター">
    <h3>顧客別総合投資シミュレーター</h3>
    <p>公開版では架空データを入力してください。入力値は画面内で処理し、顧客条件を保存しません。</p>
    <div>{["年収", "年齢", "扶養人数", "既存借入残高", "既存借入の月間返済額", "自己資金"].map((label) =>
      <div key={label}>{customerField(label)}</div>)}</div>
    <details><summary>税務用の詳細条件</summary><div className="focusForm">{["年間社会保険料", "その他所得控除", "16歳未満の扶養人数", "19〜22歳の扶養人数", "その他所得"].map((label) =>
      <div key={label}>{customerField(label)}</div>)}</div><p>この工程では税額を算定する前の入力欄です。</p></details>
    {slots.map((slot, index) => {
      const property = properties.find((p) => p.id === slot.propertyId);
      const product = eligibleProducts.find((p) => p.id === slot.productId);
      const term = product && indicativeTerm(product, customer["年齢"] ?? null);
      const result = results[index];
      return <fieldset key={index} className="focusForm"><legend>購入物件 {index + 1}</legend>
        <label>台帳から選択<select value={slot.propertyId ?? ""} onChange={(event) => {
          const selected = properties.find((p) => p.id === event.target.value);
          const ops = selected && propertyOperations(selected);
          update(index, { ...blank, propertyId: selected?.id, productId: undefined, name: selected?.name ?? "",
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
        {index === slots.length - 1 && index > 0 && <button onClick={() => setSlots((old) => old.slice(0, -1))}>最後の物件を削除</button>}
      </fieldset>;
    })}
    <button disabled={slots.length >= 3} onClick={() => setSlots((old) => [...old, { ...blank }])}>購入物件を追加</button>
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
    {total && <RepaymentStrategies purchases={slots} age={customer["年齢"] ?? null} onEdit={update} />}
    <p>返済は入力金利が継続する元利均等の試算です。商品条件への適合や融資承認の判定は別途確認してください。</p>
  </section>;
}
