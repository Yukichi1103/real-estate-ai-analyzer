"use client";

import { useState } from "react";
import { compareRepayment, monthLabel, type RepaymentPurchase, type Strategy, type ExtraPayment } from "@/lib/repayment-strategy";
import { annualTaxImpact, conservativeTaxReserve, type TaxCustomer, type TaxPurchase } from "@/lib/customer-tax";

const strategies: Strategy[] = ["通常", "任意", "高金利優先", "少額残債優先", "指定順", "完済物件連鎖"];
const yen = (n: number) => Math.round(n).toLocaleString("ja-JP") + "円";
const date = (n: number | null) => n != null && Number.isFinite(n) ? monthLabel(n) : "借入なし";

export default function RepaymentStrategies({ purchases, taxCustomer, age, onEdit }: {
  purchases: TaxPurchase[]; taxCustomer: TaxCustomer | null; age: number | null; onEdit: (index: number, patch: Partial<RepaymentPurchase>) => void;
}) {
  const [share, setShare] = useState(0);
  const [reserve, setReserve] = useState(0);
  const [externalBudget, setExternalBudget] = useState(0);
  const [selected, setSelected] = useState<Strategy>("完済物件連鎖");
  const [useTax, setUseTax] = useState(false);
  const taxesReady = taxCustomer && purchases.every((purchase) => purchase.tax);
  const taxes = useTax && taxesReady ? conservativeTaxReserve(taxCustomer, purchases) : undefined;
  const cases = strategies.map((strategy) => compareRepayment(purchases, strategy, share, reserve, externalBudget, taxes));
  const baseline = cases[0];
  const current = cases[strategies.indexOf(selected)];
  const firstYear = Math.floor(current.months[0].key / 12);
  const lastYear = Math.min(firstYear + 49, Math.floor(current.months.at(-1)!.key / 12));
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  const taxYear = chosenYear != null && chosenYear >= firstYear && chosenYear <= lastYear ? chosenYear : firstYear;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
  const annualRows = (scenario: typeof current, subset: TaxPurchase[], yearsToCalculate: number[]) => {
    let cumulative = 0, accumulatedTaxChange = 0;
    return yearsToCalculate.map((year) => {
      const monthly = new Map(scenario.months.filter((month) => Math.floor(month.key / 12) === year).map((month) => [month.key % 12, month]));
      const tax = annualTaxImpact(taxCustomer!, year, subset,
        Array.from({ length: 12 }, (_, i) => monthly.get(i)?.interestByProperty ?? []));
      const sum = (key: "cashFlow" | "taxReserve" | "equity" | "payment" | "extra" | "rent" | "expenses") =>
        [...monthly.values()].reduce((total, month) => total + month[key], 0);
      const before = sum("cashFlow") + sum("taxReserve");
      const after = before - tax.delta;
      cumulative += after - sum("equity");
      accumulatedTaxChange += tax.delta;
      return { year, ...tax, beforeCF: before, afterCF: after, cumulative, accumulatedTaxChange,
        rent: sum("rent"), expenses: sum("expenses"), payment: sum("payment"), extra: sum("extra"), balance: [...monthly.values()].at(-1)?.balance ?? 0 };
    });
  };
  const annual = taxesReady ? annualRows(current, purchases, years) : [];
  const scenarios = taxesReady ? Array.from({ length: purchases.length + 1 }, (_, count) => {
    const subset = purchases.slice(0, count);
    if (!count) {
      const tax = annualTaxImpact(taxCustomer, taxYear, []);
      return { ...tax, beforeCF: 0, afterCF: 0 };
    }
    const result = compareRepayment(subset, selected, share, reserve, externalBudget,
      useTax ? conservativeTaxReserve(taxCustomer, subset) : undefined);
    return annualRows(result, subset, [taxYear])[0];
  }) : [];
  const changes = annual.find((row, index) => index > 0 && annual[index - 1].delta < 0 && row.delta > annual[index - 1].delta);
  const chartMagnitude = Math.max(1, ...annual.flatMap((row) => [Math.abs(row.beforeCF), Math.abs(row.afterCF)]));
  const maxBalance = Math.max(1, ...cases.flatMap((scenario) => scenario.months.map((month) => month.balance)));
  const balanceAtAge = (scenario: typeof current, target: number) =>
    age == null || target < age ? "対象外" : yen(scenario.months[Math.floor((target - age) * 12)]?.balance ?? 0);
  return <section aria-label="繰り上げ返済の戦略比較">
    <h4>繰り上げ返済の戦略比較</h4>
    <p>{taxes ? "税負担を見込んだ返済試算です。" : "税引前の返済試算です。"} 年間運営経費には管理費・修繕積立金・固定資産税を含め、未反映の空室損失は賃料に織り込んでください。自動返済は当月の余剰内、任意返済は当月余剰と追加資金枠の範囲内で行います。</p>
    <p>完済翌月から連鎖を開始します。指定順は購入物件の入力順、ボーナス返済は対象月ごとに年次予定を登録します。顧客年齢は最初の購入月を基準にした概算です。</p>
    <div className="focusForm">
      <label>自動充当割合（%）<input type="number" min="0" max="100" value={share} onChange={(e) => setShare(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /></label>
      <label>合計月次修繕準備金（円）<input type="number" min="0" value={reserve} onChange={(e) => setReserve(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>任意返済の追加資金上限（全期間・円）<input type="number" min="0" value={externalBudget} onChange={(e) => setExternalBudget(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>詳細を表示する戦略<select value={selected} onChange={(e) => setSelected(e.target.value as Strategy)}>{strategies.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label><input type="checkbox" disabled={!taxesReady} checked={!!taxes} onChange={(e) => setUseTax(e.target.checked)} />概算税負担を確保して返済する</label>
    </div>
    {purchases.map((purchase, index) => {
      const extras = purchase.extras ?? [];
      return <details key={index}><summary>{purchase.name || `購入物件 ${index + 1}`}の追加返済予定</summary>
        <div className="focusForm">
          <label>繰り上げ手数料（円／回）<input type="number" min="0" value={purchase.extraFee ?? 0} onChange={(e) => onEdit(index, { extraFee: Math.max(0, Number(e.target.value) || 0) })} /></label>
          <label>返済方式<select value={purchase.reducePayment ? "軽減" : "短縮"} onChange={(e) => onEdit(index, { reducePayment: e.target.value === "軽減" })}><option value="短縮">期間短縮型</option><option value="軽減">返済額軽減型</option></select></label>
        </div>
        {extras.map((extra, i) => {
          const update = (patch: Partial<ExtraPayment>) => onEdit(index, { extras: extras.map((row, j) => i === j ? { ...row, ...patch } : row) });
          return <fieldset key={i} className="focusForm"><legend>予定 {i + 1}</legend>
            <label>開始年月<input type="month" value={extra.month} onChange={(e) => update({ month: e.target.value })} /></label>
            <label>追加返済額<input type="number" min="0" value={extra.amount} onChange={(e) => update({ amount: Math.max(0, Number(e.target.value) || 0) })} /></label>
            <label>周期<select value={extra.repeat} onChange={(e) => update({ repeat: e.target.value as ExtraPayment["repeat"] })}><option>一回</option><option>毎月</option><option>毎年</option></select></label>
            <button onClick={() => onEdit(index, { extras: extras.filter((_, j) => i !== j) })}>予定を削除</button>
          </fieldset>;
        })}
        <button onClick={() => onEdit(index, { extras: [...extras, { month: purchase.startMonth, amount: 0, repeat: "一回" }] })}>追加返済予定を登録</button>
      </details>;
    })}
    <div className="longTable"><table><thead><tr>{["戦略", "全体完済", "総利息", "手数料控除後の削減", "累積CF", "追加自己資金", "60歳残債", "65歳残債"].map((v) => <th key={v}>{v}</th>)}</tr></thead><tbody>
      {cases.map((scenario, i) => <tr key={strategies[i]}><th>{strategies[i]}</th><td>{date(scenario.lastPayoff)}</td><td>{yen(scenario.interest)}</td>
        <td>{yen(baseline.interest - scenario.interest - scenario.fees)}</td><td>{yen(scenario.cumulative)}</td><td>{yen(scenario.injection)}</td>
        <td>{balanceAtAge(scenario, 60)}</td><td>{balanceAtAge(scenario, 65)}</td></tr>)}
    </tbody></table></div>
    <h4>顧客全体の税負担と長期収支</h4>
    <p>令和8年分所得税・令和9年度住民税（標準所得割10%）の前提を全期間に固定した参考試算です。住民税の調整控除、非課税判定、均等割・森林環境税、各種税額控除や給与所得金額調整控除は対象外です。配偶者・扶養・社会保険料は一定とし、指定年から給与のみ変更できます。</p>
    <p>返済用の税確保額は利息控除を0円とした年間増税額を稼働月で配賦します。返済予定を確定した後に実際の予定利息で税額を再計算します。配賦は納税月の予測ではありません。</p>
    <p><a href="https://www.nta.go.jp/users/gensen/2026kiso/index.htm">国税庁・令和8年度改正</a> ／ <a href="https://www.city.kobe.lg.jp/a83576/kurashi/tax/shikenminze/r9kaisei.html">神戸市・令和9年度住民税改正</a> ／ <a href="https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1391.htm">国税庁・不動産所得の損益通算</a></p>
    {!taxesReady ? <p>算定不能。顧客の税務条件と全物件の建物・耐用年数・必要経費・土地借入利息割合を確認してください。</p> : <>
      <label>税額の表示年<select value={taxYear} onChange={(e) => setChosenYear(Number(e.target.value))}>{years.map((year) => <option key={year}>{year}</option>)}</select></label>
      <div className="longTable"><table><thead><tr>{["購入戸数", "給与所得", "不動産所得", "所得税課税所得", "住民税課税所得", "所得税", "復興税", "住民税所得割", "年税額", "購入前との差", "税引前CF", "税引後CF", "月平均税引後CF"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{scenarios.map((row, i) => <tr key={i}><th>{i}戸</th>{[row.after.salary, row.after.propertyIncome, row.after.nationalTaxable,
          row.after.localTaxable, row.after.national, row.after.reconstruction, row.after.local, row.after.total,
          row.delta, row.beforeCF, row.afterCF, row.afterCF / 12].map((value, j) => <td key={j}>{yen(value)}</td>)}</tr>)}</tbody>
      </table></div>
      <div aria-label="購入戸数別の税額比較">{scenarios.map((row, i) => <div key={i}>
        {i}戸・年税額 {yen(row.after.total)} <meter min={0} max={Math.max(1, ...scenarios.map((r) => r.after.total))} value={row.after.total} />
      </div>)}</div>
      {changes && <p>節税幅が最初に縮小する試算年 {changes.year}年</p>}
      <svg viewBox="0 0 600 150" role="img" aria-label="税引前と税引後の長期キャッシュフロー比較" style={{ width: "100%", maxWidth: 660 }}>
        <line x1="0" y1="75" x2="600" y2="75" stroke="#7b8793" />
        {(["beforeCF", "afterCF"] as const).map((key, i) => <polyline key={key} fill="none"
          stroke={i ? "#967343" : "#142238"} strokeWidth="2" strokeDasharray={i ? "4 3" : undefined}
          points={annual.map((row, index) => `${index * 590 / Math.max(1, annual.length - 1)},${75 - 70 * row[key] / chartMagnitude}`).join(" ")} />)}
      </svg>
      <p>年次CF　ネイビー：税引前／ゴールド破線：税引後。税負担差額は投資利益の一部です。</p>
      <details><summary>税引後の年次収支</summary><div className="longTable"><table><thead><tr>{["年", "年齢（概算）", "給与所得", "賃料", "運営経費", "不動産所得", "減価償却", "利息", "所得税等", "住民税所得割", "税負担増減", "累計税差", "返済", "繰り上げ", "残債", "税引前CF", "税引後CF", "累積税引後CF"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{annual.map((row) => <tr key={row.year}><th>{row.year}</th><td>{age == null ? "未確認" : age + row.year - firstYear}</td>
          {[row.after.salary, row.rent, row.expenses, row.after.propertyIncome, row.depreciation, row.interest, row.after.national + row.after.reconstruction, row.after.local,
            row.delta, row.accumulatedTaxChange, row.payment, row.extra, row.balance, row.beforeCF, row.afterCF, row.cumulative].map((value, i) => <td key={i}>{yen(value)}</td>)}</tr>)}</tbody>
      </table></div></details>
    </>}
    <svg viewBox="0 0 600 130" role="img" aria-label="通常・任意・連鎖の合算残高推移" style={{ width: "100%", maxWidth: 660 }}>
      {[0, 1, 5].map((i) => <polyline key={i} fill="none" stroke={["#142238", "#967343", "#1b7861"][[0,1,5].indexOf(i)]}
        strokeWidth="2" strokeDasharray={i === 1 ? "4 3" : undefined}
        points={cases[i].months.map((row, index, rows) => `${index * 590 / Math.max(1, rows.length - 1)},${125 - 120 * row.balance / maxBalance}`).join(" ")} />)}
    </svg>
    <p>残債推移　ネイビー：通常／ゴールド破線：任意／緑：完済物件連鎖</p>
    {Number.isFinite(current.lastPayoff) && current.months.find((row) => row.key === current.lastPayoff + 1) &&
      <p>完済翌月の税引前運営CF（準備金控除後） {yen(current.months.find((row) => row.key === current.lastPayoff + 1)!.cashFlow)}</p>}
    <div className="longTable"><table><thead><tr>{["購入物件", "当初完済", "変更後完済", "短縮月数", "完済時年齢（概算）", "利息削減", "手数料"].map((v) => <th key={v}>{v}</th>)}</tr></thead><tbody>
      {current.states.map((s, i) => <tr key={i}><th>{s.purchase.name || i + 1}</th><td>{date(baseline.states[i].paidOff)}</td><td>{date(s.paidOff)}</td>
        <td>{baseline.states[i].paidOff != null && s.paidOff != null ? baseline.states[i].paidOff! - s.paidOff : "—"}</td>
        <td>{age != null && s.paidOff != null ? (age + (s.paidOff - current.months[0].key) / 12).toFixed(1) : "—"}</td>
        <td>{yen(baseline.states[i].interest - s.interest)}</td><td>{yen(s.fees)}</td></tr>)}
    </tbody></table></div>
  </section>;
}
