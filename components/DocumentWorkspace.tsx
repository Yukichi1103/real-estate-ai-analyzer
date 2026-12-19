"use client";
import {ChangeEvent,DragEvent,useMemo,useRef,useState} from "react";
import {emptyProperty,extractProperty,PropertyRecord,propertyLabels,proposalMetrics,toSpreadsheetXml} from "@/lib/property-document";
import {readLocalFile} from "@/lib/browser-file-reader";

type Loaded={name:string;status:string};
const money=(n:number)=>n?`${Math.round(n).toLocaleString("ja-JP")}円`:"未確認";
const download=(body:BlobPart,name:string,type:string)=>{const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

export default function DocumentWorkspace(){
 const [draft,setDraft]=useState<PropertyRecord>({...emptyProperty});
 const [confirmed,setConfirmed]=useState<PropertyRecord|null>(null);
 const [files,setFiles]=useState<Loaded[]>([]);
 const [busy,setBusy]=useState(false);
 const [orientation,setOrientation]=useState<"portrait"|"landscape">("portrait");
 const [preview,setPreview]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const metrics=useMemo(()=>proposalMetrics(confirmed||draft),[confirmed,draft]);
 const ingest=async(list:FileList|File[])=>{setBusy(true);let merged={...draft};const states:Loaded[]=[];for(const file of Array.from(list)){try{const text=await readLocalFile(file);const found=extractProperty(text);(Object.keys(found) as (keyof PropertyRecord)[]).forEach(k=>{if(found[k])merged[k]=found[k]});states.push({name:file.name,status:"抽出完了・要確認"});}catch(e){states.push({name:file.name,status:e instanceof Error?e.message:"読取失敗"});}}setDraft(merged);setFiles(v=>[...v,...states]);setBusy(false);};
 const choose=(e:ChangeEvent<HTMLInputElement>)=>{if(e.target.files)void ingest(e.target.files)};
 const drop=(e:DragEvent)=>{e.preventDefault();void ingest(e.dataTransfer.files)};
 const print=()=>window.print();
 const excel=()=>download(toSpreadsheetXml(confirmed||draft),"物件提案書.xls","application/vnd.ms-excel;charset=utf-8");
 return <section id="documents" className="documentWorkspace"><style media="print">{`@page{size:A4 ${orientation};margin:12mm}`}</style>
  <div className="sectionTitle"><div><span className="eyebrow">DOCUMENT AUTOMATION</span><h2>資料取り込み・顧客提案書</h2><p>ファイルはブラウザ内だけで処理し、外部サーバーへ送信しません。抽出値は確定前に必ず確認してください。</p></div></div>
  <div className="documentGrid">
   <article className="panel noPrint"><h3>1. 物件資料を取り込む</h3><div className="dropZone" onDragOver={e=>e.preventDefault()} onDrop={drop} onClick={()=>input.current?.click()}><b>{busy?"解析中…":"ファイルをドロップ／選択"}</b><span>PDF・XLSX・CSV（複数可）／画像・旧XLSは現在手動確認</span></div><input ref={input} hidden multiple type="file" accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png" onChange={choose}/>{files.map((f,i)=><div className="fileState" key={`${f.name}-${i}`}><b>{f.name}</b><span>{f.status}</span></div>)}</article>
   <article className="panel noPrint"><h3>2. 抽出結果を確認・修正</h3><div className="fieldGrid">{(Object.keys(propertyLabels) as (keyof PropertyRecord)[]).map(k=><label key={k}>{propertyLabels[k]}<input value={draft[k]} placeholder="未確認" onChange={e=>{setDraft({...draft,[k]:e.target.value});setConfirmed(null)}}/></label>)}</div><button className="confirmButton" onClick={()=>setConfirmed({...draft})}>担当者確認済みとして帳票へ反映</button>{confirmed&&<p className="confirmed">✓ 確認済み。帳票へ反映しました。</p>}</article>
  </div>
  <article className={`proposalSheet ${orientation} ${preview?"previewOverlay":""}`} aria-label="顧客向け物件提案書">
   <div className="proposalHead"><div><span>CUSTOMER PROPOSAL</span><h2>物件ご提案書</h2></div><b>{confirmed?.propertyName||"物件名 未確認"}</b></div>
   {!confirmed&&<div className="unconfirmed">抽出内容が未確認のため、正式帳票として出力できません。</div>}
   <div className="proposalColumns"><section><h3>物件概要</h3><dl>{(["address","nearestStation","walkMinutes","salePrice","exclusiveArea","buildingArea","builtDate","structure","layout","managementCompany"] as (keyof PropertyRecord)[]).map(k=><div key={k}><dt>{propertyLabels[k]}</dt><dd>{confirmed?.[k]||"未確認"}</dd></div>)}</dl></section><section><h3>資金・収支計画</h3><dl><div><dt>借入金額</dt><dd>{confirmed?.loanAmount||"未確認"}</dd></div><div><dt>借入条件</dt><dd>{confirmed?.loanRate&&confirmed?.loanYears?`${confirmed.loanRate}%・${confirmed.loanYears}年（元利均等）`:"未確認"}</dd></div><div><dt>月々返済額</dt><dd>{money(metrics.monthlyPayment)}</dd></div><div><dt>月間収支</dt><dd>{money(metrics.monthlyCashFlow)}</dd></div><div><dt>表面利回り</dt><dd>{metrics.grossYield?`${metrics.grossYield.toFixed(2)}%`:"算定不能"}</dd></div><div><dt>実質利回り</dt><dd>{metrics.netYield?`${metrics.netYield.toFixed(2)}%`:"算定不能"}</dd></div></dl><small>計算条件：元利均等・月次返済。税務・金融機関条件は担当者が確認してください。</small></section></div>
   <section className="riskBox"><h3>将来リスク・未確認事項</h3><p>金利上昇、賃料下落、空室、修繕費増加、売却価格下落は個別条件によって変動します。未取得項目を推測で補完していません。</p></section>
   <div className="approval"><span>ご説明担当者：</span><span>お客様確認：</span><span>作成日：{new Date().toLocaleDateString("ja-JP")}</span></div>
  </article>
  {preview&&<button className="previewClose noPrint" onClick={()=>setPreview(false)}>プレビュー終了</button>}
  <div className="documentActions noPrint"><label>A4方向<select value={orientation} onChange={e=>setOrientation(e.target.value as "portrait"|"landscape")}><option value="portrait">縦</option><option value="landscape">横</option></select></label><button onClick={print} disabled={!confirmed}>印刷</button><button onClick={()=>setPreview(true)} disabled={!confirmed}>印刷プレビュー</button><button onClick={print} disabled={!confirmed}>PDF保存</button><button onClick={excel} disabled={!confirmed}>Excel出力</button></div>
 </section>
}
