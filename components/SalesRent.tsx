"use client";

import { useState } from "react";
import { housingRent, median, parseObservations, privateRentIndex, type RentalObservation, type RentalTarget } from "@/lib/rent-market";

const clean = (v: string) => v.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
const money = (value: number | null) => value == null ? "算定不能" : Math.round(value).toLocaleString("ja-JP") + "円";
const periods = ["5","10","15","20","25","30"];
type Target = { label: string; rent: number | null; target: RentalTarget };
function RentSeries({ points, from, to, label }: { points: readonly (readonly [number,number])[]; from: number; to: number; label: string }) {
  if (!points.length) return <p>選択期間は算定不能。</p>;
  const low = Math.min(...points.map(([,v]) => v)), high = Math.max(...points.map(([,v]) => v));
  const x = (year: number) => 28 + (year-from) / Math.max(1,to-from) * 430;
  const y = (value: number) => 117 - (value-low) / (high-low || 1) * 85;
  return <svg className="salesChart" viewBox="0 0 485 148" role="img" aria-label={label}>
    <line x1="28" x2="458" y1="117" y2="117" stroke="#9ba3ad"/>
    {points.map(([year,v], index) => <g key={year}>
      {index > 0 && year === points[index-1][0]+1 && <line x1={x(points[index-1][0])} y1={y(points[index-1][1])} x2={x(year)} y2={y(v)} stroke="#a27a3e" strokeWidth="2" />}
      <circle cx={x(year)} cy={y(v)} r="3" fill="#714f1e"><title>{year + "年 " + v.toLocaleString("ja-JP")}</title></circle>
    </g>)}
    <text x="28" y="20" fontSize="12">{low.toLocaleString("ja-JP")}〜{high.toLocaleString("ja-JP")}</text>
    <text x="28" y="140" fontSize="12">{from}</text><text x="458" y="140" textAnchor="end" fontSize="12">{to}</text>
  </svg>;
}

export default function SalesRent({ targets }: { targets: Target[] }) {
  const [selected,setSelected] = useState(0);
  const [period,setPeriod] = useState("30");
  const [custom,setCustom] = useState(30);
  const [end,setEnd] = useState("2025-12");
  const [sameStation,setSameStation] = useState(true), [sameLayout,setSameLayout] = useState(true);
  const [walk,setWalk] = useState(3), [sqm,setSqm] = useState(15);
  const [records,setRecords] = useState<RentalObservation[]>([]);
  const [consent,setConsent] = useState(false);
  const [message,setMessage] = useState("");
  const selectedTarget = targets[selected] ?? targets[0];
  const target = selectedTarget?.target;
  const [to, endMonth] = end.split("-").map(Number);
  const years = period === "custom" ? custom : Number(period);
  const firstMonth = to * 12 + endMonth - years * 12;
  const from = Math.floor(firstMonth / 12);
  const start = from + "-" + String(firstMonth % 12 + 1).padStart(2,"0");
  const valid = target && !!target.area.trim() && target.sqm > 0 && (!sameStation || !!target.station.trim()) && (!sameLayout || !!target.layout.trim())
    && target.walk >= 0;
  const allowed = (row: RentalObservation) => valid && clean(row.area) === clean(target.area) &&
    (!sameStation || clean(row.station) === clean(target.station)) && (!sameLayout || clean(row.layout) === clean(target.layout)) &&
    Math.abs(row.walk-target.walk) <= walk && Math.abs(row.sqm-target.sqm) <= target.sqm*sqm/100;
  const matches = consent && valid ? records.filter((row) => row.month >= start && row.month <= end && allowed(row)) : [];
  const older = consent && valid && target.age >= 0 ? records.filter((row) => row.month >= String(to-4) + "-01" && row.month <= end &&
    Math.abs(row.age-target.age-35) <= 5 && allowed(row)) : [];
  const observed = (kind: "募集" | "成約") => matches.filter((row) => row.kind === kind);
  const latestOld = older.filter((row) => row.kind === "成約");
  const olderActual = median(latestOld.map((row) => row.rent));
  const estimated = latestOld.length >= 3 ? olderActual : null;
  return <>
    <div className="salesGrid">
      <label>比較する物件<select value={targets[selected] ? selected : 0} onChange={(e) => setSelected(Number(e.currentTarget.value))}>
        {targets.map((property,i) => <option key={i} value={i}>{property.label}</option>)}</select></label>
      <label>分析期間<select value={period} onChange={(e) => setPeriod(e.currentTarget.value)}>
        {periods.map((n) => <option key={n} value={n}>{n}年</option>)}<option value="custom">任意</option></select></label>
      {period === "custom" && <label>任意の分析年数<input type="number" min="1" max="100" value={custom}
        onChange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isInteger(n) && n >= 1 && n <= 100) setCustom(n); }} /></label>}
      <label>調査終了月<input type="month" value={end} onChange={(e) => { if (e.currentTarget.value) setEnd(e.currentTarget.value); }} /></label>
      <label><input type="checkbox" checked={sameStation} onChange={(e) => setSameStation(e.currentTarget.checked)} />同一駅に限定</label>
      <label><input type="checkbox" checked={sameLayout} onChange={(e) => setSameLayout(e.currentTarget.checked)} />同一間取りに限定</label>
      <label>駅徒歩の許容差（分）<input type="number" min="0" max="120" value={walk} onChange={(e) => setWalk(Math.max(0, Number(e.currentTarget.value)))}/></label>
      <label>専有面積の許容差（%）<input type="number" min="0" max="100" value={sqm} onChange={(e) => setSqm(Math.max(0, Math.min(100, Number(e.currentTarget.value))))}/></label>
    </div>
    <p>対象 {start}〜{end} ／ 同一エリア {target?.area || "未入力"}</p>
    <details><summary>比較用の許諾済み家賃事例</summary>
      <p>公開デモでは架空資料を使用してください。JSON配列の列は area（市区町村）、station、walk、layout、sqm、age、structure、month、rent、kind（募集／成約）、source です。</p>
      <label><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.currentTarget.checked); if (!e.currentTarget.checked) setRecords([]); }}/>利用条件を確認しました</label>
      <label>家賃事例JSON<input type="file" accept=".json,application/json" disabled={!consent} onChange={async (e) => {
        const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
        if (!file) return;
        try {
          if (file.size > 5_000_000) throw new Error("5 MB以下のJSONを指定してください。");
          const data = parseObservations(await file.text());
          const unique = new Map(data.map((row) => [JSON.stringify([row.area,row.station,row.walk,row.layout,row.sqm,row.age,row.structure,row.month,row.rent,row.kind,row.source]),row]));
          setRecords([...unique.values()]);
          setMessage(unique.size+"件を読み込みました。");
        }
        catch(error) { setMessage(error instanceof Error ? error.message : "家賃資料を読み込めませんでした。"); }
      }} /></label>
      {message && <p role="status">{message}</p>}
    </details>
    {!valid && <p>比較にはエリア、専有面積、駅徒歩と、選択した一致条件の入力が必要です。</p>}
    <div className="salesGrid">{(["成約","募集"] as const).map((kind) => {
      const rows=observed(kind);
      const points = [...new Set(rows.map((row) => Number(row.month.slice(0,4))))].sort((a,b) => a-b)
        .map((year) => [year,median(rows.filter((row) => row.month.startsWith(String(year))).map((row) => row.rent))!] as const);
      return <div key={kind}><h3>{kind}賃料の実測</h3><RentSeries points={points} from={from} to={to} label={kind + "賃料推移"} />
        <p>{rows.length}件 ／ 出典 {[...new Set(rows.map((row) => row.source))].join("、") || "未取得"}。取得年だけを表示します。</p></div>;
    })}</div>
    <h3>35年後の想定家賃</h3>
    <p>現在の家賃 {money(selectedTarget?.rent ?? null)} ／ 築{target && target.age >= 0 ? target.age+35 : "未確認"}年相当の参考家賃 {money(olderActual)}（成約{latestOld.length}件）</p>
    <p><strong>35年後の想定家賃（築古比較による参考） {money(estimated)}</strong></p>
    <p>築年±5年、直近5暦年に条件の合う成約事例が3件以上ある場合、その中央値を参考値にします。将来の実測や将来価格の予測とは区別します。</p>
    <details><summary>公的統計の参考推移</summary>
      <p>全国の民営家賃指数（2020年＝100）</p><RentSeries points={privateRentIndex.filter(([y]) => y >= from && y <= to)} from={from} to={to} label="全国民営家賃指数" />
      <p>借家平均家賃（月額・全国）</p><RentSeries points={housingRent.filter(([y]) => y >= from && y <= to)} from={from} to={to} label="全国借家平均家賃" />
      <p>比較事例と全国統計を分け、未取得年は補間しません。<a href="https://www.e-stat.go.jp/stat-search/file-download?fileKind=1&statInfId=000032103938">e-Stat 民営家賃指数</a> ／ <a href="https://www.stat.go.jp/info/t-news/pdf/2502.pdf#page=3">総務省 住宅・土地統計調査</a></p>
    </details>
  </>;
}
