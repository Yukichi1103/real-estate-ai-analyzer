"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { compareRepayment, monthLabel, type RepaymentPurchase, type Strategy, type ExtraPayment } from "@/lib/repayment-strategy";
import { annualTaxImpact, conservativeTaxReserve, type TaxCustomer, type TaxPurchase } from "@/lib/customer-tax";
import CustomerProposal from "./CustomerProposal";
import type { RentReportSummary } from "./RentMarket";
import { housingRent, monthlyRent, privateRentIndex, type RentAssumption } from "@/lib/rent-market";
import type { ReportSheet, Value } from "@/lib/proposal-report";

const strategies: Strategy[] = ["通常", "任意", "高金利優先", "少額残債優先", "指定順", "完済物件連鎖"];
const yen = (n: number) => Math.round(n).toLocaleString("ja-JP") + "円";
const date = (n: number | null) => n != null && Number.isFinite(n) ? monthLabel(n) : "借入なし";

export default function RepaymentStrategies({ purchases, taxCustomer, age, onEdit, report, summary }: {
  summary?: HTMLDivElement | null;
  purchases: TaxPurchase[]; taxCustomer: TaxCustomer | null; age: number | null; onEdit: (index: number, patch: Partial<RepaymentPurchase>) => void;
  report?: { assumptions: Value[][]; loans: Value[][]; rentMatches: RentReportSummary[];
    rentCases: { label: string; assumptions: (RentAssumption | null)[] }[] };
}) {
  const [share, setShare] = useState(0);
  const [reserve, setReserve] = useState(0);
  const [externalBudget, setExternalBudget] = useState(0);
  const [selected, setSelected] = useState<Strategy>("完済物件連鎖");
  const [useTax, setUseTax] = useState(false);
  const [reportReady, setReportReady] = useState(false);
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
  const summaryYear = annual.find((row) => row.year === taxYear);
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
  const sheets: ReportSheet[] = [];
  if (reportReady && report) {
    const add = (title: string, rows: Value[][], options: Partial<Omit<ReportSheet, "title" | "rows">> = {}) =>
      sheets.push({ title, rows: rows.map((row) => row.map((value) => ({ value }))), ...options });
    const names = purchases.map((p, index) => p.name || `物件 ${index + 1}`);
    const sum = (items: TaxPurchase[], key: "price" | "loan" | "costs") => items.reduce((total, p) => total + (p[key] ?? 0), 0);
    add("顧客・計算前提", [["項目", "入力値・前提"], ["提案概要", `${purchases.length}物件の購入・返済計画`],
      ...report.assumptions, ["戦略", selected], ["比較暦年", taxYear], ["自動充当割合（%）", share],
      ["月次修繕準備金（円）", reserve], ["追加返済資金上限（円）", externalBudget],
      ["返済用税差額確保", taxes ? "適用" : "未適用"]], { preview: true });
    add("物件一覧", [["物件", "購入年月", "購入価格（円）", "現況年賃料（円）", "年運営費（円）"],
      ...purchases.map((p, i) => [names[i], p.startMonth, p.price, p.annualRent, p.annualExpenses])], { preview: true });
    add("資金計画", [["物件", "購入価格（円）", "諸費用（円）", "借入額（円）", "必要自己資金（円）"],
      ...purchases.map((p, i) => [names[i], p.price, p.costs, p.loan, (p.price ?? 0) + (p.costs ?? 0) - (p.loan ?? 0)])], { preview: true });
    add("融資比較", [["物件番号", "金融機関", "商品", "借入額（円）", "適用金利（%）", "期間（年）", "確認日"], ...report.loans]);
    add("購入戸数別比較", [["戸数", "購入額（円）", "借入（円）", "自己資金（円）", "平均月返済（円）", "年賃料（円）", "年経費（円）", "税前CF（円）", "税後CF（円）", "所得税（円）", "住民税割（円）", "税額差（円）"],
      ...Array.from({ length: purchases.length + 1 }, (_, count) => {
        const subset = purchases.slice(0, count), row = scenarios[count], detail = row && "payment" in row ? row : null;
        const monthly = !detail && count > 0 ? compareRepayment(subset, selected, share, reserve, externalBudget)
          .months.filter((m) => Math.floor(m.key / 12) === taxYear) : [];
        const periodTotal = (key: "payment" | "rent" | "expenses" | "cashFlow") => monthly.reduce((total, month) => total + month[key], 0);
        return [count, sum(subset, "price"), sum(subset, "loan"), sum(subset, "price") + sum(subset, "costs") - sum(subset, "loan"),
          (detail?.payment ?? periodTotal("payment")) / 12, detail?.rent ?? periodTotal("rent"), detail?.expenses ?? periodTotal("expenses"),
          row?.beforeCF ?? periodTotal("cashFlow"), row?.afterCF ?? null, row?.after.national ?? null, row?.after.local ?? null, row?.delta ?? null];
      })], { preview: true });
    add("月次収支", [["年月", "賃料（円）", "運営費（円）", "返済（円）", "繰上（円）", "手数料（円）", "税確保（円）", "税前CF（円）", "確保後CF（円）", "残債（円）"],
      ...current.months.map((m) => [monthLabel(m.key), m.rent, m.expenses, m.payment, m.extra, m.fees, taxes ? m.taxReserve : null, m.cashFlow + m.taxReserve, m.cashFlow, m.balance])], { pdfRows: 12 });
    add("年次収支", [["年", "賃料（円）", "運営費（円）", "返済（円）", "繰上（円）", "税前CF（円）", "税後CF（円）", "累積税後CF（円）", "残債（円）"],
      ...years.map((year, index) => {
        const row = annual[index];
        const months = current.months.filter((month) => Math.floor(month.key / 12) === year);
        const sumMonth = (key: "rent" | "expenses" | "payment" | "extra") => months.reduce((total, month) => total + month[key], 0);
        return [year, sumMonth("rent"), sumMonth("expenses"), sumMonth("payment"), sumMonth("extra"),
          months.reduce((total, month) => total + month.cashFlow + month.taxReserve, 0), row?.afterCF ?? null, row?.cumulative ?? null, months.at(-1)?.balance ?? 0];
      })]);
    add("節税比較", [["年", "購入前税額（円）", "購入後税額（円）", "所得税（円）", "復興税（円）", "住民税所得割（円）", "税額差（円）"],
      ...(annual.length ? annual.map((r) => [r.year, r.before.total, r.after.total, r.after.national, r.after.reconstruction, r.after.local, r.delta]) : [["税務条件未確認"]])]);
    add("減価償却", [["年", "減価償却（円）", "借入利息（円）", "不動産所得（円）"],
      ...(annual.length ? annual.map((r) => [r.year, r.depreciation, r.interest, r.after.propertyIncome]) : [["税務条件未確認"]])]);
    add("繰り上げ返済", [["戦略", "完済年月", "完済年齢", "利息（円）", "削減利息（円）", "手数料（円）", "追加自己資金（円）", "累積CF（円）", "60歳残債", "65歳残債"],
      ...cases.map((row, i) => [strategies[i], date(row.lastPayoff), age != null && Number.isFinite(row.lastPayoff) ? age + (row.lastPayoff - row.months[0].key) / 12 : null,
        row.interest, baseline.interest - row.interest, row.fees, row.injection, row.cumulative, balanceAtAge(row, 60), balanceAtAge(row, 65)])],
      { preview: true, chart: { label: "合算残債推移（円）", series: [0, 1, 5].map((i) => ({ label: strategies[i], values: cases[i].months.map((m) => m.balance) })) } });
    add("連鎖返済", [["年月", "合算残高（円）", "任意繰上（円）", "余剰CFからの自動繰上（円）", ...names.map((name) => `${name} 残高（円）`)],
      ...cases[5].months.map((m) => [monthLabel(m.key), m.balance, m.manualPrincipal, m.automaticPrincipal, ...m.balances])], { pdfRows: 12 });
    add("家賃データ", [["種別", "年・期間", "値", "件数", "築古中央値（円）", "築古件数", "条件"],
      ...privateRentIndex.map(([year, value]) => ["全国民営家賃指数", year, value]),
      ...housingRent.map(([year, value]) => ["全国借家平均（円）", year, value]),
      ...report.rentMatches.map((match) => [`${match.property} ${match.kind}`, match.period, match.median, match.count, match.olderMedian, match.olderCount, match.level])]);
    add("将来家賃シナリオ", [["仮定", "物件", "35年後月額（円）", "変動率（%）", "空室率（%）", `${taxYear}年税後CF（円）`, "全体完済"],
      ...report.rentCases.flatMap(({ label, assumptions }) => {
        const complete = assumptions.every((a) => a != null);
        const scenario = purchases.map((p, i) => ({ ...p, rentAssumption: assumptions[i] ?? undefined }));
        const result = complete ? compareRepayment(scenario, selected, share, reserve, externalBudget,
          taxes && taxCustomer ? conservativeTaxReserve(taxCustomer, scenario) : undefined) : null;
        const after = result && taxesReady ? annualRows(result, scenario, [taxYear])[0].afterCF : null;
        return assumptions.map((a, i) => [label, names[i], a ? monthlyRent(0, 420, a) : null, a?.change ?? null, a?.vacancy ?? null,
          i === 0 ? after : null, i === 0 && result ? date(result.lastPayoff) : null] as Value[]);
      })], { preview: true });
    add("出典・注意事項", [["項目", "出典・制約"],
      ["帳票形式", "入力値と計算結果の控え。Excel内で条件を変更しても再計算されません。変更はWebで行い再出力してください。"],
      ["月次・連鎖", "PDFの月次・連鎖明細は先頭12か月。XLSXには全期間を収録。繰上は自動と任意の合計。"],
      ["税務", "令和8年分所得税・令和9年度住民税所得割の概算。税確保額は実際の納税額・納税月と異なります。"],
      ["家賃", "全国統計と許諾済み事例は別集計。個別物件の比較可能な30年実測系列は未収録。将来賃料は仮定による参考シミュレーション。"],
      ["全国指数・2026年12月取得", "https://www.e-stat.go.jp/stat-search/file-download?fileKind=1&statInfId=000032103938"],
      ["住宅・土地統計調査・2026年12月取得", "https://www.stat.go.jp/info/t-news/pdf/2502.pdf#page=3"],
      ["税制", "https://www.nta.go.jp/users/gensen/2026kiso/index.htm"]]);
  }
  return <section aria-label="繰り上げ返済の戦略比較">
    {summary && createPortal(<div className="focusForm">
      <p>{taxYear}年の平均月間税引後CF <strong>{summaryYear ? yen(summaryYear.afterCF / 12) : "算定不能"}</strong></p>
      <p>{taxYear}年の税引後CF <strong>{summaryYear ? yen(summaryYear.afterCF) : "算定不能"}</strong></p>
      <p>税負担増減額 <strong>{summaryYear ? yen(summaryYear.delta) : "算定不能"}</strong></p>
      <p>完済予定年齢 <strong>{current.lastPayoff === -Infinity ? "借入なし" : age == null ? "年齢を入力" : (age + (current.lastPayoff - current.months[0].key) / 12).toFixed(1) + "歳"}</strong></p>
      {!taxesReady && <p>税引後CFには、年収・社会保険料・扶養等の確認と、全物件の建物取得価額・税務上の耐用年数・年間必要経費・土地取得借入利息割合が必要です。</p>}
    </div>, summary)}
    <h4>繰り上げ返済の戦略比較</h4>
    {report && <details><summary>顧客別総合投資提案書を出力</summary>
      <label><input type="checkbox" checked={reportReady} onChange={(event) => setReportReady(event.target.checked)} />顧客条件と選択した融資条件の記載を確認した</label>
      <CustomerProposal title="顧客別総合投資提案書" sheets={sheets.length ? sheets : null} />
    </details>}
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
