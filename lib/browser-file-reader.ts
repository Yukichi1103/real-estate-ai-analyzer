import {unzipSync,strFromU8} from "fflate";
import type { SheetPage } from "./sales-sheet";

const decode=(data:ArrayBuffer)=>new TextDecoder("utf-8").decode(data);
const xmlText=(xml:string)=>{
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error("外部定義を含むXMLは読み取れません。");
 const doc=new DOMParser().parseFromString(xml,"application/xml");
 if(doc.getElementsByTagName("parsererror").length)throw new Error("ワークシートのXML形式が不正です。");
 return doc;
};

export function readSpreadsheetSheets(buffer:ArrayBuffer, ignoreFormulas=false){
 let expanded=0;
 const files=unzipSync(new Uint8Array(buffer),{filter:({name,originalSize})=>{
  if(name!=="xl/sharedStrings.xml"&&!/^xl\/worksheets\/sheet\d+\.xml$/.test(name))return false;
  expanded+=originalSize;
  if(expanded>32*1024*1024)throw new Error("展開後のワークシートが32 MBを超えています。");
  return true;
 }});
 const shared=files["xl/sharedStrings.xml"]?Array.from(xmlText(strFromU8(files["xl/sharedStrings.xml"])).getElementsByTagName("si")).map(n=>n.textContent||""):[];
 const sheets=Object.keys(files).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort();
 return sheets.map((name)=>{
  const lines:string[]=[];
  const doc=xmlText(strFromU8(files[name]));
  for(const row of Array.from(doc.getElementsByTagName("row"))){
   const cells:string[]=[];
   for(const cell of Array.from(row.getElementsByTagName("c"))){
    const column=cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
    const index=column?[...column].reduce((total,letter)=>total*26+letter.charCodeAt(0)-64,0)-1:cells.length;
    if(index>=16384 || (ignoreFormulas && cell.getElementsByTagName("f").length))continue;
    const value=cell.getElementsByTagName("v")[0]?.textContent||"";
    cells[index]=cell.getAttribute("t")==="s"?shared[Number(value)]||"":cell.getAttribute("t")==="inlineStr"?cell.getElementsByTagName("is")[0]?.textContent||"":value;
   }
   if(cells.some(Boolean))lines.push(cells.join(" | "));
  }
  return { text:lines.join("\n"), location:"シート " + name.match(/sheet(\d+)/)?.[1] };
 });
}

export async function readSpreadsheet(buffer:ArrayBuffer){
 return readSpreadsheetSheets(buffer).map((sheet)=>sheet.text).join("\n");
}

export async function openLocalPdf(buffer:ArrayBuffer){
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
 return pdfjs.getDocument({data:new Uint8Array(buffer),useWorkerFetch:false});
}

export async function readPdfPages(buffer:ArrayBuffer, tableRows=false,
 scan?: (page:import("pdfjs-dist").PDFPageProxy, index:number)=>Promise<SheetPage[]>,
 maxPages=Infinity, needsOcr?: (embedded:SheetPage)=>boolean){
 const task=await openLocalPdf(buffer);
 try {
 const doc=await task.promise;
 if(doc.numPages>maxPages)throw new Error("PDFは1ファイル " + maxPages + " ページまでです。");
 const pages:SheetPage[]=[];
 for(let i=1;i<=doc.numPages;i++){
  const page=await doc.getPage(i),content=await page.getTextContent();
  const location=i+" ページ";
  const flat=content.items.map(item=>("str" in item?item.str:"")).join(" ");
  if(scan && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(flat) && flat.trim().length<80){pages.push(...await scan(page,i));continue;}
  if(!tableRows){pages.push({text:flat,location});continue;}
  const lines=new Map<number,{x:number;right:number;text:string}[]>();
  for(const item of content.items){
   if(!("str" in item)||!item.str.trim())continue;
   const [a,b,,,left,baseline]=item.transform;
   const angle=Math.atan2(b,a);
   const straighten=scan && Math.abs(angle)<=Math.PI/18;
   const x= straighten ? left*Math.cos(angle)+baseline*Math.sin(angle) : left;
   const rounded=Math.round(straighten ? baseline*Math.cos(angle)-left*Math.sin(angle) : baseline);
   const y=scan ? [...lines.keys()].find(key=>Math.abs(key-rounded)<=2) ?? rounded : rounded;
   const line=lines.get(y)??[];
   line.push({x,right:x+item.width,text:scan?item.str:item.str.trim()});lines.set(y,line);
  }
  const embedded={text:[...lines].sort(([a],[b])=>b-a).map(([,line])=>{
   const cells=line.sort((a,b)=>a.x-b.x);
   return scan ? cells.map((cell,index)=> (index>0 && cell.x-cells[index-1].right>8 ? " | " : "") + cell.text).join("")
    : cells.map(cell=>cell.text).join(" | ");
  }).join("\n"),location};
  pages.push(embedded);
  if (scan && needsOcr?.(embedded)) pages.push(...await scan(page,i));
 }
 return pages;
 } finally {
  await task.destroy();
 }
}

export async function readPdf(buffer:ArrayBuffer, tableRows=false){
 return (await readPdfPages(buffer, tableRows)).map((page)=>page.text).join("\n");
}

export async function readLocalFile(file:File, tableRows=false){
 const ext=file.name.split(".").pop()?.toLowerCase();
 const buffer=await file.arrayBuffer();
 if(ext==="xlsx")return readSpreadsheet(buffer);
 if(ext==="csv")return decode(buffer);
 if(ext==="pdf")return readPdf(buffer,tableRows);
 if(ext==="xls")throw new Error("旧XLS形式は安全なブラウザ解析に未対応です。XLSXまたはCSVで保存し直してください。");
 if(ext==="jpg"||ext==="jpeg"||ext==="png")throw new Error("画像OCRは未実装です。画像は資料に添付できますが、項目は手動確認してください。");
 throw new Error("対応していないファイル形式です。");
}
