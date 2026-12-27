"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createCustomerPdf, displayReportValue } from "@/lib/proposal-pdf";
import { createProposalWorkbook } from "@/lib/investment-xlsx";
import { splitPrintSheets } from "@/lib/sales-report";
import type { ReportSheet } from "@/lib/proposal-report";
import { isTauri, printDesktopPage, saveDesktopFile } from "@/lib/desktop";

export default function SalesPrint({ sheets, internalSheet }: {sheets:ReportSheet[]; internalSheet?:ReportSheet}) {
  const [orientation,setOrientation]=useState<"portrait"|"landscape">("portrait");
  const [omitted,setOmitted]=useState<string[]>([]);
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [ready,setReady]=useState<{url:string;name:string;revision:string}|null>(null);
  const [desktop,setDesktop]=useState(false);
  useEffect(()=>setDesktop(isTauri()),[]);
  useEffect(()=>()=>{if(ready)URL.revokeObjectURL(ready.url);},[ready]);
  const [includeInternal,setIncludeInternal]=useState(false);
  const available=includeInternal && internalSheet ? [...sheets,internalSheet] : sheets;
  const chosen=available.filter(sheet=>!omitted.includes(sheet.title));
  const printable=splitPrintSheets(chosen,orientation);
  const revision=JSON.stringify([orientation,chosen]);
  const currentFile=ready?.revision===revision ? ready : null;
  async function download(format:"pdf"|"xlsx") {
    setBusy(true);setMessage("");
    try {
      const opts={type:format==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"};
      const bytes=format==="pdf" ? await createCustomerPdf(printable,orientation) : createProposalWorkbook(chosen,orientation);
      const url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],opts));
      setReady({url,name:"投資試算."+format,revision});
    } catch {setMessage("帳票の出力に失敗しました。");}
    finally {setBusy(false);}
  }
  function webPrint(){
    setPreview(true);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(desktop) void printDesktopPage().catch(()=>setMessage("Windowsの印刷画面を開けませんでした。"));
      else window.print();
    }));
  }
  async function nativeSave() {
    if(!currentFile || !window.confirm("架空情報だけを含む帳票をWindows端末に保存しますか？")) return;
    setBusy(true);setMessage("");
    try {
      const bytes=new Uint8Array(await (await fetch(currentFile.url)).arrayBuffer());
      const saved=await saveDesktopFile(currentFile.name.endsWith(".pdf")?"pdf":"xlsx",bytes);
      setMessage(saved?"ファイルを保存しました。":"保存を取り消しました。");
    } catch {setMessage("ファイルを保存できませんでした。");}
    finally {setBusy(false);}
  }
  return <div className="salesPrinting">
    <h2>分析結果の印刷・出力</h2>
    <div className="salesPrintControls">
      <label>用紙の向き<select aria-label="用紙の向き" value={orientation} onChange={e=>setOrientation(e.currentTarget.value as typeof orientation)}>
        <option value="portrait">A4縦</option><option value="landscape">A4横</option></select></label>
      {internalSheet && <label><input type="checkbox" checked={includeInternal} disabled={busy}
        onChange={e=>{setReady(null);setIncludeInternal(e.currentTarget.checked);}}/>社内用の金融機関評価を出力に含める</label>}
      <fieldset><legend>印刷・出力する範囲</legend><div className="salesGrid">{available.map(sheet=>
        <label key={sheet.title}><input type="checkbox" checked={!omitted.includes(sheet.title)} onChange={e=>setOmitted(e.currentTarget.checked ? omitted.filter(name=>name!==sheet.title) : [...omitted,sheet.title])}/>{sheet.title}</label>)}</div></fieldset>
      <div className="salesActions">
        <button type="button" disabled={!chosen.length} onClick={()=>setPreview(!preview)}>{preview?"プレビューを閉じる":"印刷プレビュー"}</button>
        <button type="button" disabled={!chosen.length} onClick={webPrint}>Webを印刷</button>
        <button type="button" disabled={!chosen.length||busy} onClick={()=>void download("pdf")}>PDF出力</button>
        <button type="button" disabled={!chosen.length||busy} onClick={()=>void download("xlsx")}>Excel出力</button>
      </div>
      {message && <p role="status">{message}</p>}
      {currentFile && <p>{desktop ? <button type="button" disabled={busy} onClick={()=>void nativeSave()}>生成したファイルを保存</button> :
        <a href={currentFile.url} download={currentFile.name}>生成したファイルを保存</a>}</p>}
    </div>
    {preview && <article className="salesPrintReport" aria-label="印刷用の分析結果">
      <style>{`@page { size: A4 ${orientation}; margin: 13mm 10mm 15mm; @bottom-center { content: counter(page) " / " counter(pages); } }`}</style>
      {printable.map(sheet=><div key={sheet.title} className="salesPrintSheet">
        <h3>{sheet.title}</h3>
        <div className="salesTable"><table><thead><tr>{sheet.rows[0].map((cell,i)=><th key={i}>{displayReportValue(cell.value)}</th>)}</tr></thead><tbody>
          {sheet.rows.slice(1).map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{displayReportValue(cell.value)}</td>)}</tr>)}
        </tbody></table></div>
        {sheet.chart && <div className="salesPrintGraph"><PrintChart chart={sheet.chart}/></div>}
      </div>)}
    </article>}
  </div>;
}

export function PrintChart({chart}:{chart:NonNullable<ReportSheet["chart"]>}):ReactNode {
  const values=chart.series.flatMap(series=>series.values);
  const max=Math.max(1,...values),min=Math.min(0,...values);
  const y=(value:number)=>135-(value-min)/(max-min)*115;
  return <><svg className="salesChart" viewBox="0 0 500 150" role="img" aria-label={chart.label}>
    <line x1="20" x2="475" y1={y(0)} y2={y(0)} stroke="#aab2bc"/>
    {chart.series.map((series,i)=><polyline key={series.label} fill="none" stroke={["#294166","#967343","#17745b"][i%3]}
      strokeDasharray={["4 3",undefined,"9 3 2 3"][i%3]} strokeWidth="2" points={series.values.map((n,j)=>(20+j/Math.max(1,series.values.length-1)*455)+","+y(n)).join(" ")}/>)}
  </svg><p>{chart.label} ／ {chart.series.map(s=>s.label).join("、")}</p></>;
}
