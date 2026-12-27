"use client";

import { useEffect, useMemo, useState } from "react";
import { landChange, nearbyLand, type Coordinates, type LandDataset } from "@/lib/sales-market";
import type { Value } from "@/lib/proposal-report";
import { RentSeries } from "./SalesRent";
import { isTauri, readDesktopLand } from "@/lib/desktop";

let publicLand:Promise<(LandDataset|null)[]> | undefined;
function loadPublicLand() {
  const prefix=process.env.NEXT_PUBLIC_BASE_PATH || "";
  const pending = publicLand ??= Promise.all(["land-prices","land-survey"].map(async (name)=>{
    if(isTauri()) {
      try {const cached=await readDesktopLand(name); if(cached)return cached;}catch{ /* bundled data remains available */ }
    }
    try {
      const res=await fetch(prefix+"/data/"+name+".json",{signal:AbortSignal.timeout(15000)});
      if(!res.ok)return null;
      const data=await res.json() as LandDataset;
      return data && Array.isArray(data.points) && typeof data.dataset==="string" &&
        typeof data.fetchedAt==="string" && typeof data.asOf==="string" && typeof data.attributionUrl==="string" ? data : null;
    }catch{return null;}
  }));
  void pending.then(results=>{if(publicLand===pending && results.some(data=>data===null)) publicLand=undefined;});
  return pending;
}

export default function SalesLand({ address, coordinates, onReport }: {
  address:string; coordinates?:Coordinates; onReport:(rows:Value[][])=>void;
}) {
  const [datasets,setDatasets]=useState<(LandDataset|null)[]>([]);
  const [radius,setRadius]=useState(1), [years,setYears]=useState(30);
  const [selection,setSelection]=useState<Record<string,string>>({});
  const [desktop,setDesktop]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [status,setStatus]=useState("");
  useEffect(()=>setDesktop(isTauri()),[]);
  const ready=datasets.length===2 && datasets.every(Boolean);
  useEffect(()=>{
    if (!address.trim() && !coordinates) return;
    if (ready) return;
    let live=true;
    void loadPublicLand().then((results)=>{if(live)setDatasets(results);});
    return ()=>{live=false;};
  },[address,coordinates,ready]);
  const results=useMemo(()=>datasets.flatMap((data,index)=>{
    if(!data) return [];
    const points=nearbyLand(data,address,radius,coordinates).slice(0,30);
    const selected=points.find(({point})=>point.id===selection[data.dataset]) ?? points[0];
    return [{data,index,points,selected}];
  }),[datasets,address,radius,coordinates,selection]);
  useEffect(()=>{
    onReport(results.flatMap(({data,points,selected})=>selected ? [
      [data.dataset+" "+selected.point.address,selected.point.pricePerSqm,selected.point.pricePerTsubo,...[1,5,10,20,30].map((n)=>landChange(selected.point.history,n))],
      ["取得日・出典 "+data.fetchedAt.slice(0,10),data.attributionUrl],
      ...points.slice(0,10).map(({point,km})=>[point.address,point.pricePerSqm,point.pricePerTsubo,km]),
      ...selected.point.history.filter(([y])=>y>=Number(data.asOf.slice(0,4))-years).map(([y,price])=>[y+"年",price]),
    ] : [[data.dataset+" 該当地点なし"]]));
  },[results,onReport,years]);
  const value=(n:number) => n.toLocaleString("ja-JP");
  return <div className="salesMarket">
    <h3>物件の周辺地価</h3>
    {desktop && <button type="button" disabled={refreshing} onClick={async()=>{
      setRefreshing(true);setStatus("");
      const updated=await Promise.allSettled(["land-prices","land-survey"].map(kind=>readDesktopLand(kind,true)));
      const initial=await loadPublicLand();
      const current=updated.map((result,i)=>result.status==="fulfilled" ? result.value : datasets[i] ?? initial[i] ?? null);
      publicLand=Promise.resolve(current);
      setDatasets(current);setRefreshing(false);
      setStatus(updated.every(r=>r.status==="fulfilled")?"地価データを端末に更新しました。":"更新できないデータは前回の保存値または同梱値を表示します。");
    }}>{refreshing?"取得中":"公的地価データを更新"}</button>}
    {status && <p role="status">{status}</p>}
    <p>{address || "所在地未入力"}。{coordinates ? "確認済み物件座標からの直線距離で検索します。" : "物件座標が未確認のため、住所・同じ市区町村で照合します。検索半径は座標入力後に適用します。"}</p>
    <div className="salesGrid">
      <label>地価の検索半径（km）<input type="number" min=".1" max="30" step=".1" value={radius} onChange={e=>{const n=e.currentTarget.valueAsNumber;if(n>=.1&&n<=30)setRadius(n);}}/></label>
      <label>地価の表示年数<input type="number" min="1" max="31" value={years} onChange={e=>{const n=e.currentTarget.valueAsNumber;if(n>=1&&n<=31)setYears(n);}}/></label>
    </div>
    {address && !datasets.length && <p role="status">公的地価データを取得しています。</p>}
    {datasets.map((data,i)=>data ? null : <p key={i}>{i===0?"地価公示":"都道府県地価調査"}を取得できませんでした。</p>)}
    {results.map(({data,points,selected})=><details key={data.dataset} open><summary>{data.dataset}</summary>
      {!selected ? <p>該当地点は取得できませんでした。</p> : <>
        <label>地価観測地点<select value={selected.point.id} onChange={e=>setSelection({...selection,[data.dataset]:e.currentTarget.value})}>
          {points.map(({point,km})=><option value={point.id} key={point.id}>{point.address}{km==null?"":"（"+km.toFixed(2)+" km）"}</option>)}</select></label>
        <p>最新 {value(selected.point.pricePerSqm)}円/㎡ ／ {value(selected.point.pricePerTsubo)}円/坪 （{data.asOf}）</p>
        <ul>{[1,5,10,20,30].map((n)=>{const change=landChange(selected.point.history,n);return <li key={n}>{n===1?"前年比":n+"年前比"} {change==null?"観測値なし":change.toFixed(2)+"%"}</li>;})}</ul>
        <RentSeries points={selected.point.history.filter(([y])=>y>=Number(data.asOf.slice(0,4))-years)} from={Number(data.asOf.slice(0,4))-years} to={Number(data.asOf.slice(0,4))}
          label={data.dataset+"の同地点地価推移"}/>
        <p>地点の観測値を掲載しています。購入物件の売却価格・マンション価格の推移とは別の指標です。</p>
      </>}
      <p>取得日 {data.fetchedAt.slice(0,10)} ／ <a href={data.attributionUrl}>{data.license || data.dataset}</a></p>
    </details>)}
  </div>;
}
