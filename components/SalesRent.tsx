"use client";

import { useEffect, useMemo, useState } from "react";
import { housingRent, median, parseObservations, privateRentIndex, type RentalObservation, type RentalTarget } from "@/lib/rent-market";
import { searchNearbyRents, summarizeRent, type NearbyTarget } from "@/lib/sales-market";
import type { Value } from "@/lib/proposal-report";
import type { StoredRent } from "@/lib/desktop";

const clean = (v: string) => v.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
const money = (value: number | null) => value == null ? "算定不能" : Math.round(value).toLocaleString("ja-JP") + "円";
const periods = ["5","10","15","20","25","30"];
type Target = { label: string; rent: number | null; target: NearbyTarget; future?:number|null };
export function RentSeries({ points, from, to, label }: { points: readonly (readonly [number,number])[]; from: number; to: number; label: string }) {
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

export default function SalesRent({ targets, selected, setSelected, onFuture, onReport, storedRent, onStoredRent }: {
  targets: Target[]; selected:number; setSelected:(n:number)=>void; onFuture:(n:number|null)=>void; onReport:(rows:Value[][])=>void;
  storedRent:StoredRent|null; onStoredRent:(rent:StoredRent|null)=>void;
}) {
  const [period,setPeriod] = useState("30");
  const [custom,setCustom] = useState(30);
  const [end,setEnd] = useState("2025-12");
  const [sameStation,setSameStation] = useState(false), [sameLayout,setSameLayout] = useState(true);
  const [sameStructure,setSameStructure]=useState(false), [relax,setRelax]=useState(true);
  const [walk,setWalk] = useState(3), [sqm,setSqm] = useState(20), [radius,setRadius]=useState(1), [age,setAge]=useState(5);
  const [records,setRecords] = useState<RentalObservation[]>([]);
  const [consent,setConsent] = useState(false);
  useEffect(()=>{
    setRecords(storedRent?.records ?? []);
    if(storedRent) setConsent(true);
  },[storedRent]);
  const [message,setMessage] = useState("");
  const selectedTarget = targets[selected] ?? targets[0];
  const target = selectedTarget?.target;
  const [to, endMonth] = end.split("-").map(Number);
  const years = period === "custom" ? custom : Number(period);
  const firstMonth = to * 12 + endMonth - years * 12;
  const from = Math.floor(firstMonth / 12);
  const start = from + "-" + String(firstMonth % 12 + 1).padStart(2,"0");
  const valid = target && (!!target.area.trim() || target.coordinates) && target.sqm > 0 && (!sameStation || !!target.station.trim()) &&
    (!sameLayout || !!target.layout.trim()) && (!sameStructure || !!target.structure.trim()) && target.walk >= 0 && target.age >= 0;
  const comparisons=useMemo(()=>{
    if(!consent || !target || !valid) return null;
    const filters={ radius,walk,sqm,age,sameStation,sameLayout,sameStructure,relax };
    return { current:searchNearbyRents(records,target,filters,start,end), future:searchNearbyRents(records.filter((r)=>r.kind==="成約"),target,filters,String(to-4)+"-01",end,true) };
  },[target,valid,consent,records,radius,walk,sqm,age,sameStation,sameLayout,sameStructure,relax,start,end,to]);
  const matches=comparisons?.current.rows ?? [];
  const older=comparisons?.future.rows ?? [];
  const observed = (kind: "募集" | "成約") => matches.filter((row) => row.kind === kind);
  const latestOld = older.filter((row) => row.kind === "成約");
  const olderActual = median(latestOld.map((row) => row.rent));
  const estimated = latestOld.length >= 3 ? olderActual : null;
  const current = selectedTarget?.rent ?? null;
  const gap = (market:number|null) => market != null && current != null ? current-market : null;
  const change = (future:number|null) => future != null && current != null && current>0 ? (future/current-1)*100 : null;
  const criteria = (result:NonNullable<typeof comparisons>["current"]) => "第"+(result.level+1)+"段階 ／ 同一エリアまたは "+result.radius+"km ／ 徒歩±"+result.walk+
    "分 ／ 面積±"+result.sqm+"% ／ 築年±"+result.age+"年 ／ "+(result.sameStation?"同駅":"駅一致なし")+" ／ "+(result.sameLayout?"同・類似間取り":"間取り一致なし")+
    " ／ "+(result.sameStructure?"同構造":"構造一致なし");
  useEffect(()=>{
    const marketRows=(["成約","募集"] as const).flatMap((kind)=>{
      const sample=comparisons?.current.rows.filter(r=>r.kind===kind) ?? [];
      const s=summarizeRent(sample);
      return [[kind, current,s?.average ?? null,s?.median ?? null,s?.min ?? null,s?.max ?? null,s?.perSqm ?? null,sample.length,s ? s.from+"〜"+s.to : "未取得",s?.sources ?? ""]];
    });
    onReport([[selectedTarget?.label ?? "",current],...[...marketRows],
      ["35年後の参考家賃",estimated,change(estimated),older.length],["適用中",selectedTarget?.future ?? null],
      ...(comparisons?.current.rows ?? []).map(r=>[r.month+" "+r.kind,r.rent,r.sqm,r.area,r.station,r.layout,r.age,r.structure,r.source])]);
  },[comparisons,current,estimated,older.length,onReport,selectedTarget]);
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
      <label><input type="checkbox" checked={sameStructure} onChange={(e)=>setSameStructure(e.currentTarget.checked)}/>同一構造に限定</label>
      <label><input type="checkbox" checked={relax} onChange={(e)=>setRelax(e.currentTarget.checked)}/>事例が3件未満なら条件を緩和</label>
      <label>周辺半径（km）<input type="number" min=".1" max="20" step=".1" value={radius} onChange={e=>{const n=e.currentTarget.valueAsNumber;if(n>=.1&&n<=20)setRadius(n);}}/></label>
      <label>築年数の許容差（年）<input type="number" min="0" max="50" value={age} onChange={e=>setAge(Math.max(0,Math.min(50,Number(e.currentTarget.value))))}/></label>
      <label>駅徒歩の許容差（分）<input type="number" min="0" max="120" value={walk} onChange={(e) => setWalk(Math.max(0, Number(e.currentTarget.value)))}/></label>
      <label>専有面積の許容差（%）<input type="number" min="0" max="100" value={sqm} onChange={(e) => setSqm(Math.max(0, Math.min(100, Number(e.currentTarget.value))))}/></label>
    </div>
    <p>対象 {start}〜{end} ／ 同一エリア {target?.area || "未入力"}。座標が双方にある事例だけ半径で照合します。</p>
    {comparisons && <p>採用条件 {criteria(comparisons.current)}</p>}
    <details><summary>比較用の許諾済み家賃事例</summary>
      <p>公開デモでは架空資料を使用してください。JSON配列の列は area（市区町村）、station、walk、layout、sqm、age、structure、month、rent、kind（募集／成約）、source です。</p>
      <label><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.currentTarget.checked); if (!e.currentTarget.checked) onStoredRent(null); }}/>利用条件を確認しました</label>
      <label>家賃事例JSON<input type="file" accept=".json,application/json" disabled={!consent} onChange={async (e) => {
        const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
        if (!file) return;
        try {
          if (file.size > 5_000_000) throw new Error("5 MB以下のJSONを指定してください。");
          const data = parseObservations(await file.text());
          const unique = new Map(data.map((row) => [JSON.stringify([row.area,row.station,row.walk,row.layout,row.sqm,row.age,row.structure,row.month,row.rent,row.kind,row.source,row.lat,row.lon]),row]));
          onStoredRent({loaded:new Date().toISOString().slice(0,10),records:[...unique.values()]});
          setMessage(unique.size+"件を読み込みました。");
        }
        catch(error) { setMessage(error instanceof Error ? error.message : "家賃資料を読み込めませんでした。"); }
      }} /></label>
      {message && <p role="status">{message}</p>}
      {storedRent && <p>比較事例データの取込日 {storedRent.loaded}</p>}
    </details>
    {!valid && <p>比較には所在地またはエリア、築年月、専有面積、駅徒歩と、選択した一致条件が必要です。</p>}
    <div className="salesGrid">{(["成約","募集"] as const).map((kind) => {
      const rows=observed(kind);
      const points = [...new Set(rows.map((row) => Number(row.month.slice(0,4))))].sort((a,b) => a-b)
        .map((year) => [year,median(rows.filter((row) => row.month.startsWith(String(year))).map((row) => row.rent))!] as const);
      const result=summarizeRent(rows);
      return <div key={kind}><h3>{kind}賃料の実測</h3><RentSeries points={points} from={from} to={to} label={kind + "賃料推移"} />
        <p>平均 {money(result?.average ?? null)} ／ 中央値 {money(result?.median ?? null)} ／ 最低 {money(result?.min ?? null)} ／ 最高 {money(result?.max ?? null)} ／ ㎡当たり {money(result?.perSqm ?? null)}</p>
        <p>現況との差（現況−中央値） {money(gap(result?.median ?? null))} ／ {result?.median && current!=null ? ((current/result.median-1)*100).toFixed(2)+"%" : "算定不能"}</p>
        <p>{rows.length}件 ／ {result ? result.from+"〜"+result.to : "未取得"} ／ 出典 {result?.sources || "未取得"}。取得年だけを表示します。</p>
        {rows.length>0 && <details><summary>{kind}の類似物件一覧</summary><div className="salesTable"><table><thead><tr><th>観測月</th><th>場所・駅</th><th>専有面積</th><th>築年</th><th>賃料</th><th>出典</th></tr></thead><tbody>
          {rows.map((r,i)=><tr key={i}><td>{r.month}</td><td>{r.area} {r.station}</td><td>{r.sqm}㎡</td><td>{r.age}年</td><td>{money(r.rent)}</td><td>{r.source}</td></tr>)}
        </tbody></table></div></details>}</div>;
    })}</div>
    <h3>35年後の想定家賃</h3>
    <p>現在の家賃 {money(selectedTarget?.rent ?? null)} ／ 築{target && target.age >= 0 ? target.age+35 : "未確認"}年相当の参考家賃 {money(olderActual)}（成約{latestOld.length}件）</p>
    <p><strong>35年後の想定家賃（築古比較による参考） {money(estimated)}</strong></p>
    <p>将来参考額−現況 {money(estimated!=null && current!=null ? estimated-current : null)} ／ {change(estimated)?.toFixed(2) ?? "算定不能"}{change(estimated)!=null && "%"}</p>
    {comparisons && <p>築古事例の採用条件 {criteria(comparisons.future)}</p>}
    {estimated!=null && current!=null && <button type="button" onClick={()=>onFuture(estimated)}>参考家賃を35年経過後の収支に適用</button>}
    {selectedTarget?.future!=null && <p>試算への適用額 {money(selectedTarget.future)} <button type="button" onClick={()=>onFuture(null)}>適用を解除</button></p>}
    <p>直近5暦年の条件に合う成約事例が3件以上ある場合に中央値を表示します。適用時は購入から35年経過後の家賃をこの水準に切り替える試算です。</p>
    <details><summary>公的統計の参考推移</summary>
      <p>全国の民営家賃指数（2020年＝100）</p><RentSeries points={privateRentIndex.filter(([y]) => y >= from && y <= to)} from={from} to={to} label="全国民営家賃指数" />
      <p>借家平均家賃（月額・全国）</p><RentSeries points={housingRent.filter(([y]) => y >= from && y <= to)} from={from} to={to} label="全国借家平均家賃" />
      <p>比較事例と全国統計を分け、未取得年は補間しません。<a href="https://www.e-stat.go.jp/stat-search/file-download?fileKind=1&statInfId=000032103938">e-Stat 民営家賃指数</a> ／ <a href="https://www.stat.go.jp/info/t-news/pdf/2502.pdf#page=3">総務省 住宅・土地統計調査</a></p>
    </details>
  </>;
}
