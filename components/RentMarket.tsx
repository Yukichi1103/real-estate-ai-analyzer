"use client";

import { useState } from "react";
import { comparableRents, housingRent, median, parseObservations, privateRentIndex, similarityLevels,
  type RentalObservation, type RentalTarget } from "@/lib/rent-market";

function RentChart({ points, label }: { points: readonly (readonly [number, number])[]; label: string }) {
  points = points.filter(([year]) => year >= 1996 && year <= 2026);
  if (!points.length) return null;
  const min = Math.min(...points.map((p) => p[1])), max = Math.max(...points.map((p) => p[1]));
  const x = (year: number) => 35 + (year - 1996) / 30 * 500;
  const y = (value: number) => 115 - (value - min) / (max - min || 1) * 82;
  return <svg role="img" aria-label={label} viewBox="0 0 570 150" style={{ width: "100%", maxWidth: 620 }}>
    <line x1="35" y1="115" x2="535" y2="115" stroke="#a7a2a0" />
    {points.every((point, index) => index === 0 || point[0] === points[index - 1][0] + 1) &&
      <polyline fill="none" stroke="#142238" strokeWidth="2" points={points.map(([year, value]) => `${x(year)},${y(value)}`).join(" ")} />}
    {points.map(([year, value]) => <circle key={year} cx={x(year)} cy={y(value)} r="3" fill="#967343"><title>{year}年 {value}</title></circle>)}
    {[1996, 2006, 2016, 2026].map((year) => <text key={year} x={x(year)} y="138" textAnchor="middle" fontSize="11">{year}</text>)}
    <text x="35" y="17" fontSize="11">{min.toLocaleString("ja-JP")} 〜 {max.toLocaleString("ja-JP")}</text>
  </svg>;
}

export type RentReportSummary = { property: string; kind: string; count: number; median: number | null; olderCount: number; olderMedian: number | null; period: string; level: string };

export default function RentMarket({ targets, onReport }: { targets: { label: string; target: RentalTarget }[]; onReport?: (rows: RentReportSummary[]) => void }) {
  const [records, setRecords] = useState<RentalObservation[]>([]);
  const [loaded, setLoaded] = useState("");
  const [error, setError] = useState("");
  const [permitted, setPermitted] = useState(false);
  const [selected, setSelected] = useState(0);
  const [level, setLevel] = useState(0);
  const [from, setFrom] = useState("1996-01"), [to, setTo] = useState("2026-12");
  const target = targets[selected]?.target;
  const matches = target ? comparableRents(records, target, level, from, to) : [];
  const recentFrom = `${Math.max(1996, Number(to.slice(0,4)) - 4)}-01`;
  const older = target && target.age >= 0 ? comparableRents(records, { ...target, age: target.age + 35 }, level, recentFrom, to) : [];
  const price = (value: number | null) => value == null ? "未取得" : `${Math.round(value).toLocaleString("ja-JP")}円`;
  const kinds = ["募集", "成約"] as const;
  return <details><summary>過去30年の家賃動向・類似物件</summary>
    <h4>全国の民営家賃指数（2020年＝100）</h4>
    <RentChart points={privateRentIndex} label="全国民営家賃指数の年平均"/>
    <p>1996〜2025年の年平均30点。2026年の年平均は未収録です。月次系列も公表されています。出典：<a href="https://www.e-stat.go.jp/stat-search/file-download?fileKind=1&amp;statInfId=000032103938">総務省統計局・e-Stat 品目別価格指数</a>（2026年12月取得・抜粋）。</p>
    <h4>全国の居住中借家（専用住宅）の平均家賃・間代（月額）</h4>
    <RentChart points={housingRent} label="住宅・土地統計調査の全国平均家賃"/>
    <p>1998〜2023年の6調査時点。調査は5年ごとで、都道府県・市区町村等の表は提供範囲が異なります。出典：総務省統計局・住宅・土地統計調査の<a href="https://www.stat.go.jp/info/kenkyu/jyutaku/kenkyur5/pdf/01sankou5.pdf#page=9">2018年概要</a>と<a href="https://www.stat.go.jp/info/t-news/pdf/2502.pdf#page=3">2023年結果</a>（2026年12月取得・抜粋）。</p>
    <p>全国統計は物件別の募集・成約賃料とは別集計です。未調査年の補間は行いません。公表統計は出典明示等の条件で商用利用可能です。第三者データは個別の許諾条件に従います。<a href="https://www.e-stat.go.jp/terms-of-use">e-Stat利用規約</a></p>
    <h4>許諾済み事例をブラウザ内で比較</h4>
    <p>公開版の検証では合成データを使用してください。JSON配列の項目は area（市区町村）、station、walk（分）、layout、sqm、age（調査時の築年）、structure、month（YYYY-MM）、rent（月額円）、kind（募集／成約）、source です。</p>
    <label><input type="checkbox" checked={permitted} onChange={(event) => setPermitted(event.target.checked)} />データの利用許諾を確認済み</label>
    <label>比較事例JSON<input type="file" accept=".json,application/json" disabled={!permitted} onChange={async (event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      try {
        if (file.size > 5_000_000) throw new Error("5MB以下のJSONを指定してください。");
        setRecords(parseObservations(await file.text())); setLoaded(new Date().toISOString().slice(0, 10)); setError("");
      } catch (e) { setError(e instanceof Error ? e.message : "取り込めませんでした。"); }
    }} /></label>
    {error && <p role="alert">{error}</p>}
    {loaded && <p>端末内取込日 {loaded} ／ {records.length}件</p>}
    <div className="focusForm">
      <label>比較する物件<select value={selected < targets.length ? selected : 0} onChange={(event) => setSelected(Number(event.target.value))}>{targets.map(({label}, index) => <option value={index} key={index}>{label}</option>)}</select></label>
      <label>条件の緩和<select value={level} onChange={(event) => setLevel(Number(event.target.value))}>{similarityLevels.map((label, index) => <option value={index} key={label}>{label}</option>)}</select></label>
      <label>調査開始月<input type="month" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>調査終了月<input type="month" value={to} onChange={(event) => setTo(event.target.value)} /></label>
    </div>
    <p>比較対象 {matches.length}件 ／ {similarityLevels[level]}</p>
    {onReport && <button onClick={() => onReport(kinds.map((kind) => {
      const current = matches.filter((row) => row.kind === kind);
      const old = older.filter((row) => row.kind === kind);
      return { property: targets[selected]?.label ?? "未確認", kind, count: current.length,
        median: median(current.map((row) => row.rent)), olderCount: old.length, olderMedian: median(old.map((row) => row.rent)),
        period: `${from}〜${to}（築古 ${recentFrom}〜${to}）`, level: similarityLevels[level] };
    }))}>比較件数と中央値を帳票へ反映</button>}
    <p>30年間の比較可能な実測データが揃わない場合は、取得した年の事例だけを表示します。</p>
    {!matches.length && <p>30年間の比較可能な実測データなし。物件の市区町村、面積、築年等と取込事例を確認してください。</p>}
    {kinds.map((kind) => {
      const observed = matches.filter((row) => row.kind === kind);
      const years = [...new Set(observed.map((row) => Number(row.month.slice(0,4))))].sort((a,b) => a-b);
      const points = years.map((year) => [year, median(observed.filter((row) => row.month.startsWith(String(year))).map((row) => row.rent))!] as const);
      const olderSample = older.filter((row) => row.kind === kind);
      return <section key={kind}><h5>{kind}賃料（月額中央値）</h5>
        {points.length < 30 && <p>30年間の比較可能な実測データなし</p>}
        <RentChart points={points} label={`${kind}賃料の実測推移`} />
        <p>{observed.length}件 ／ 出典 {Array.from(new Set(observed.map((row) => row.source))).join("、") || "未取得"}</p>
        <p>現在築年に近い事例 {price(median(observed.filter((row) => row.month >= recentFrom).map((row) => row.rent)))} ／ 築{target && target.age >= 0 ? target.age + 35 : "未確認"}年相当の事例 {price(median(olderSample.map((row) => row.rent)))}（{olderSample.length}件、{recentFrom}〜{to}）</p>
      </section>;
    })}
    <p>築年の異なる事例は時点・品質・立地構成も異なります。比較値を将来の値下がり率には使用しません。</p>
  </details>;
}
