"use client";
import { useEffect,useState } from "react";
type Indicator={id:string;label:string;value:number|null;unit:string;asOf:string|null;status:"actual"|"missing";yoy?:number|null};
type IndicatorDataset={fetchedAt:string;indicators:Indicator[]};
const fetchedLabel=(value?:string)=>value?new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date(value)):"取得日不明";
export default function MarketIndicators(){const [data,setData]=useState<IndicatorDataset|null>(null);useEffect(()=>{fetch(`${process.env.NEXT_PUBLIC_BASE_PATH||""}/data/indicators.json`).then(r=>r.json()).then(setData).catch(()=>setData(null))},[]);return <section className="indicatorBar">{(data?.indicators||[]).map(x=><div key={x.id}><span>{x.label}</span><strong>{x.value==null?"未取得":`${x.value}${x.unit==="%"?"%":""}`}</strong><small>{x.asOf||"取得日不明"}{x.yoy!=null&&` / 前年比 +${x.yoy}%`}</small></div>)}<div><span>不動産取引価格</span><strong>未取得</strong><small>APIキー設定後に接続</small></div><div><span>データ更新</span><strong className="live">自動化済み</strong><small>取得 {fetchedLabel(data?.fetchedAt)} / 毎週更新</small></div></section>}
