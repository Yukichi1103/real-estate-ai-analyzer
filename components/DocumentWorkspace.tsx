"use client";
import {ChangeEvent,DragEvent,useEffect,useMemo,useRef,useState} from "react";
import {emptyProperty,equalPrincipalPayment,extractProperty,monthlyPayment,PropertyRecord,propertyLabels,proposalMetrics} from "@/lib/property-document";
import {readLocalFile} from "@/lib/browser-file-reader";
import { propertyFromDocument } from "@/lib/focus-import";
import type { FocusType } from "@/lib/property-finance";
import {createProposalXlsx,fillTemplateXlsx,LoanExport} from "@/lib/xlsx-export";

type Loaded={name:string;status:string};
type Loan=LoanExport&{id:string};
const money=(n:number)=>n?`${Math.round(n).toLocaleString("ja-JP")}円`:"未確認";
const download=(body:BlobPart|Uint8Array,name:string,type:string)=>{const payload=body instanceof Uint8Array?new Uint8Array(body).buffer:body;const url=URL.createObjectURL(new Blob([payload],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

export default function DocumentWorkspace(){
 const [draft,setDraft]=useState<PropertyRecord>({...emptyProperty});
 const [confirmed,setConfirmed]=useState<PropertyRecord|null>(null);
 const [files,setFiles]=useState<Loaded[]>([]);
 const [busy,setBusy]=useState(false);
 const [orientation,setOrientation]=useState<"portrait"|"landscape">("portrait");
 const [preview,setPreview]=useState(false);
 const [customerName,setCustomerName]=useState("");
 const [reportType,setReportType]=useState("顧客向け物件提案書");
 const [loans,setLoans]=useState<Loan[]>([{id:"loan-1",name:"物件ローン",principal:0,annualRate:1.5,years:35,method:"annuity"}]);
 const [template,setTemplate]=useState<{name:string;data:ArrayBuffer}|null>(null);
 const [mapping,setMapping]=useState<Record<string,string>>({propertyName:"B3",address:"E3",salePrice:"B4",askingRent:"E4"});
 const [message,setMessage]=useState("");
 const [createdDate,setCreatedDate]=useState("未取得");
 const input=useRef<HTMLInputElement>(null);
 const proposalRef=useRef<HTMLElement>(null);
 const metrics=useMemo(()=>proposalMetrics(confirmed||draft),[confirmed,draft]);
 useEffect(()=>setCreatedDate(new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"numeric",day:"numeric"}).format(new Date())),[]);
 const ingest=async(list:FileList|File[])=>{setBusy(true);let merged={...draft};const states:Loaded[]=[];for(const file of Array.from(list)){try{const text=await readLocalFile(file);const found=extractProperty(text);(Object.keys(found) as (keyof PropertyRecord)[]).forEach(k=>{if(found[k])merged[k]=found[k]});states.push({name:file.name,status:"抽出完了・要確認"});}catch(e){states.push({name:file.name,status:e instanceof Error?e.message:"読取失敗"});}}setDraft(merged);setFiles(v=>[...v,...states]);setBusy(false);};
 const choose=(e:ChangeEvent<HTMLInputElement>)=>{if(e.target.files)void ingest(e.target.files)};
 const drop=(e:DragEvent)=>{e.preventDefault();void ingest(e.dataTransfer.files)};
 const print=()=>window.print();
 const totalPayment=loans.reduce((sum,l)=>sum+(l.method==="annuity"?monthlyPayment(l.principal,l.annualRate,l.years):equalPrincipalPayment(l.principal,l.annualRate,l.years)),0);
 const excel=()=>{try{const p=confirmed||draft;const values={...p,customerName};const bytes=template?fillTemplateXlsx(template.data,mapping,values):createProposalXlsx(p,loans);download(bytes,template?`入力済み_${template.name}`:"物件提案書.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");setMessage("XLSXを端末内で生成しました。");}catch(e){setMessage(e instanceof Error?e.message:"XLSX生成に失敗しました。");}};
 const pdf=async()=>{if(!proposalRef.current)return;setMessage("PDFを生成しています…");const [{default:html2canvas},{PDFDocument}]=await Promise.all([import("html2canvas"),import("pdf-lib")]);const canvas=await html2canvas(proposalRef.current,{scale:2,backgroundColor:"#ffffff"});const doc=await PDFDocument.create();const png=await doc.embedPng(canvas.toDataURL("image/png"));const landscape=orientation==="landscape";const page=doc.addPage(landscape?[841.89,595.28]:[595.28,841.89]);const size=page.getSize();const ratio=Math.min((size.width-30)/png.width,(size.height-30)/png.height);page.drawImage(png,{x:(size.width-png.width*ratio)/2,y:(size.height-png.height*ratio)/2,width:png.width*ratio,height:png.height*ratio});download(await doc.save(),"物件提案書.pdf","application/pdf");setMessage("PDFを端末内で生成しました。");};
 const save=()=>{sessionStorage.setItem("rea-report-draft",JSON.stringify({draft,customerName,loans,reportType,mapping}));setMessage("このタブのセッションに一時保存しました。");};
 const duplicate=()=>{setDraft({...draft,propertyName:draft.propertyName?`${draft.propertyName} 複製`:""});setConfirmed(null);setMessage("複製しました。内容を確認してください。");};
 const reset=()=>{setDraft({...emptyProperty});setConfirmed(null);setCustomerName("");setLoans([{id:`loan-${Date.now()}`,name:"物件ローン",principal:0,annualRate:1.5,years:35,method:"annuity"}]);setMessage("入力内容をリセットしました。");};
 return <section id="documents" className="documentWorkspace"><style media="print">{`@page{size:A4 ${orientation};margin:12mm}`}</style>
  <div className="sectionTitle"><div><span className="eyebrow">DOCUMENT AUTOMATION</span><h2>帳票作成</h2><p>ファイルはブラウザ内だけで処理し、外部サーバーへ送信しません。抽出値は確定前に必ず確認してください。</p></div></div>
  <nav className="reportMenu noPrint" aria-label="帳票種類">{["販売図面作成","顧客向け物件提案書","資金計画書","ローンシミュレーション","仕入れ検討資料","不動産査定書","複数物件比較資料"].map(x=><button className={reportType===x?"active":""} key={x} onClick={()=>setReportType(x)}>{x}</button>)}</nav>
  <div className="documentGrid">
   <article className="panel noPrint"><h3>1. 物件資料を取り込む</h3><div className="dropZone" onDragOver={e=>e.preventDefault()} onDrop={drop} onClick={()=>input.current?.click()}><b>{busy?"解析中…":"ファイルをドロップ／選択"}</b><span>PDF・XLSX・CSV（複数可）／画像・旧XLSは現在手動確認</span></div><input ref={input} hidden multiple type="file" accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png" onChange={choose}/>{files.map((f,i)=><div className="fileState" key={`${f.name}-${i}`}><b>{f.name}</b><span>{f.status}</span></div>)}</article>
   <article className="panel noPrint"><h3>2. 抽出結果を確認・修正</h3><div className="fieldGrid">{(Object.keys(propertyLabels) as (keyof PropertyRecord)[]).map(k=><label key={k}>{propertyLabels[k]}<input value={draft[k]} placeholder="未確認" onChange={e=>{setDraft({...draft,[k]:e.target.value});setConfirmed(null)}}/></label>)}</div><button className="confirmButton" onClick={()=>setConfirmed({...draft})}>担当者確認済みとして帳票へ反映</button>{confirmed&&<p className="confirmed">✓ 確認済み。帳票へ反映しました。</p>}</article>
   {confirmed && <div className="noPrint"><p>確認済みの内容を物件検索・融資比較へ登録</p>{(["区分マンション", "一棟アパート"] as const).map((type: FocusType) => <button key={type} onClick={() => {
     if (!confirmed.propertyName.trim() && !confirmed.address.trim()) { setMessage("物件名または所在地を入力してください。"); return; }
     window.dispatchEvent(new CustomEvent("rea-focus-import", { detail: propertyFromDocument(confirmed, type) }));
     document.getElementById("focus-finance")?.scrollIntoView();
   }}>{type}として登録</button>)}</div>}
  </div>
  <div className="financeEditor noPrint"><h3>3. 顧客・ローン条件</h3><label>顧客名<input value={customerName} placeholder="公開デモでは匿名名のみ" onChange={e=>setCustomerName(e.target.value)}/></label>{loans.map((l,i)=><div className="loanRow" key={l.id}><input aria-label={`ローン${i+1}名称`} value={l.name} onChange={e=>setLoans(loans.map(x=>x.id===l.id?{...x,name:e.target.value}:x))}/><input aria-label={`ローン${i+1}借入金額`} type="number" value={l.principal||""} placeholder="借入金額" onChange={e=>setLoans(loans.map(x=>x.id===l.id?{...x,principal:Number(e.target.value)}:x))}/><input aria-label={`ローン${i+1}金利`} type="number" step="0.01" value={l.annualRate} onChange={e=>setLoans(loans.map(x=>x.id===l.id?{...x,annualRate:Number(e.target.value)}:x))}/><input aria-label={`ローン${i+1}期間`} type="number" value={l.years} onChange={e=>setLoans(loans.map(x=>x.id===l.id?{...x,years:Number(e.target.value)}:x))}/><select aria-label={`ローン${i+1}返済方式`} value={l.method} onChange={e=>setLoans(loans.map(x=>x.id===l.id?{...x,method:e.target.value as Loan["method"]}:x))}><option value="annuity">元利均等</option><option value="equalPrincipal">元金均等</option></select>{loans.length>1&&<button onClick={()=>setLoans(loans.filter(x=>x.id!==l.id))}>削除</button>}</div>)}<button onClick={()=>setLoans([...loans,{id:`loan-${Date.now()}`,name:"諸費用ローン",principal:0,annualRate:2,years:10,method:"annuity"}])}>ローンを追加</button><b>初月返済額合計 {money(totalPayment)}</b></div>
  <div className="templateManager noPrint"><h3>4. Excelテンプレート</h3><label>端末内テンプレート<input type="file" accept=".xlsx" onChange={async e=>{const file=e.target.files?.[0];if(file){setTemplate({name:file.name,data:await file.arrayBuffer()});setMessage("テンプレートを端末内に読み込みました。公開リポジトリには保存されません。");}}}/></label><div className="mappingGrid">{Object.entries(mapping).map(([field,ref])=><label key={field}>出力先セル：{propertyLabels[field as keyof PropertyRecord]||field}<input value={ref} onChange={e=>setMapping({...mapping,[field]:e.target.value})}/></label>)}</div><small>現在は先頭シートの既存セルへの入力に対応します。書式、結合セル、画像、印刷設定など、指定セル以外のOOXML部品は保持します。</small></div>
  <article ref={proposalRef} className={`proposalSheet ${orientation} ${preview?"previewOverlay":""}`} aria-label="顧客向け物件提案書">
   <div className="proposalHead"><div><span>REPORT</span><h2>{reportType}</h2><small>{customerName?`${customerName} 様`:"顧客名 未確認"}</small></div><b>{confirmed?.propertyName||"物件名 未確認"}</b></div>
   {!confirmed&&<div className="unconfirmed">抽出内容が未確認のため、正式帳票として出力できません。</div>}
   <div className="proposalColumns"><section><h3>物件概要</h3><dl>{(["address","nearestStation","walkMinutes","salePrice","exclusiveArea","buildingArea","builtDate","structure","layout","managementCompany"] as (keyof PropertyRecord)[]).map(k=><div key={k}><dt>{propertyLabels[k]}</dt><dd>{confirmed?.[k]||"未確認"}</dd></div>)}</dl></section><section><h3>資金・収支計画</h3><dl>{loans.map((l,i)=><div key={l.id}><dt>{l.name||`ローン${i+1}`}</dt><dd>{money(l.method==="annuity"?monthlyPayment(l.principal,l.annualRate,l.years):equalPrincipalPayment(l.principal,l.annualRate,l.years))}／月（初月）</dd></div>)}<div><dt>返済額合計</dt><dd>{money(totalPayment)}</dd></div><div><dt>月間収支</dt><dd>{money((Number((confirmed?.askingRent||confirmed?.currentRent||"").replace(/\D/g,""))||0)-totalPayment-Number((confirmed?.managementFee||"").replace(/\D/g,""))-Number((confirmed?.repairReserve||"").replace(/\D/g,"")))}</dd></div><div><dt>表面利回り</dt><dd>{metrics.grossYield?`${metrics.grossYield.toFixed(2)}%`:"算定不能"}</dd></div><div><dt>実質利回り</dt><dd>{metrics.netYield?`${metrics.netYield.toFixed(2)}%`:"算定不能"}</dd></div></dl><small>元金均等は初月返済額を表示します。返済額は残高とともに毎月減少します。</small></section></div>
   <section className="riskBox"><h3>将来リスク・未確認事項</h3><p>金利上昇、賃料下落、空室、修繕費増加、売却価格下落は個別条件によって変動します。未取得項目を推測で補完していません。</p></section>
   <div className="approval"><span>ご説明担当者：</span><span>お客様確認：</span><span>作成日：{createdDate}</span></div>
  </article>
  {preview&&<button className="previewClose noPrint" onClick={()=>setPreview(false)}>プレビュー終了</button>}
  {message&&<p className="documentMessage noPrint">{message}</p>}<div className="documentActions noPrint"><label>A4方向<select value={orientation} onChange={e=>setOrientation(e.target.value as "portrait"|"landscape")}><option value="portrait">縦</option><option value="landscape">横</option></select></label><button onClick={()=>document.querySelector("#documents input")?.scrollIntoView()}>編集</button><button onClick={()=>setPreview(true)} disabled={!confirmed}>印刷プレビュー</button><button onClick={print} disabled={!confirmed}>印刷</button><button onClick={()=>void pdf()} disabled={!confirmed}>PDFダウンロード</button><button onClick={excel} disabled={!confirmed}>XLSXダウンロード</button><button onClick={save}>一時保存</button><button onClick={duplicate}>複製</button><button onClick={reset}>リセット</button></div>
 </section>
}
