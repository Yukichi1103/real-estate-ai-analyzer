"use client";

import { useState } from "react";
import { compareRepayment, monthLabel, type RepaymentPurchase, type Strategy, type ExtraPayment } from "@/lib/repayment-strategy";

const strategies: Strategy[] = ["通常", "任意", "高金利優先", "少額残債優先", "指定順", "完済物件連鎖"];
const yen = (n: number) => Math.round(n).toLocaleString("ja-JP") + "円";
const date = (n: number | null) => n != null && Number.isFinite(n) ? monthLabel(n) : "借入なし";

export default function RepaymentStrategies({ purchases, age, onEdit }: {
  purchases: RepaymentPurchase[]; age: number | null; onEdit: (index: number, patch: Partial<RepaymentPurchase>) => void;
}) {
  const [share, setShare] = useState(0);
  const [reserve, setReserve] = useState(0);
  const [externalBudget, setExternalBudget] = useState(0);
  const [selected, setSelected] = useState<Strategy>("完済物件連鎖");
  const cases = strategies.map((strategy) => compareRepayment(purchases, strategy, share, reserve, externalBudget));
  const baseline = cases[0];
  const current = cases[strategies.indexOf(selected)];
  const maxBalance = Math.max(1, ...cases.flatMap((scenario) => scenario.months.map((month) => month.balance)));
  const balanceAtAge = (scenario: typeof current, target: number) =>
    age == null || target < age ? "対象外" : yen(scenario.months[Math.floor((target - age) * 12)]?.balance ?? 0);
  return <section aria-label="繰り上げ返済の戦略比較">
    <h4>繰り上げ返済の戦略比較</h4>
    <p>税引前の参考試算です。年間運営経費には管理費・修繕積立金・固定資産税を含め、未反映の空室損失は賃料に織り込んでください。自動返済は当月の余剰内、任意返済は当月余剰と追加資金枠の範囲内で行います。資金不足の予定額は減額されます。</p>
    <p>完済翌月から連鎖を開始します。指定順は購入物件の入力順、ボーナス返済は対象月ごとに年次予定を登録します。顧客年齢は最初の購入月を基準にした概算です。</p>
    <div className="focusForm">
      <label>自動充当割合（%）<input type="number" min="0" max="100" value={share} onChange={(e) => setShare(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /></label>
      <label>合計月次修繕準備金（円）<input type="number" min="0" value={reserve} onChange={(e) => setReserve(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>任意返済の追加資金上限（全期間・円）<input type="number" min="0" value={externalBudget} onChange={(e) => setExternalBudget(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>詳細を表示する戦略<select value={selected} onChange={(e) => setSelected(e.target.value as Strategy)}>{strategies.map((s) => <option key={s}>{s}</option>)}</select></label>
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
