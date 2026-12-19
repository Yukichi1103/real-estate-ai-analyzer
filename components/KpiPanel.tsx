"use client";
import {useEffect,useState} from "react";
type Kpi={searches:number;measuredSeconds:number};
export default function KpiPanel(){
 const[kpi,setKpi]=useState<Kpi|null>(null);
 useEffect(()=>{const read=()=>setKpi(JSON.parse(localStorage.getItem("rea-kpi")||"null"));read();window.addEventListener("storage",read);window.addEventListener("rea-kpi",read);return()=>{window.removeEventListener("storage",read);window.removeEventListener("rea-kpi",read)}},[]);
 return <section id="kpi" className="kpiPanel"><div><span className="eyebrow">MEASURED KPI</span><h2>業務改善の実測</h2></div>{kpi?<><div><b>{kpi.searches}</b><span>一括分析回数</span></div><div><b>{Math.round(kpi.measuredSeconds/60)}分</b><span>入力開始から分析までの累計実測</span></div></>:<div className="kpiEmpty">未測定です。ワークベンチを利用すると端末内だけに実測値を記録します。</div>}<small>削減時間・人件費効果は現行業務の基準値が未登録のため表示していません。</small></section>
}
