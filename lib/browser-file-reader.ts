import {unzipSync,strFromU8} from "fflate";

const decode=(data:ArrayBuffer)=>new TextDecoder("utf-8").decode(data);
const xmlText=(xml:string)=>new DOMParser().parseFromString(xml,"application/xml");

export async function readSpreadsheet(buffer:ArrayBuffer){
 const files=unzipSync(new Uint8Array(buffer));
 const shared=files["xl/sharedStrings.xml"]?Array.from(xmlText(strFromU8(files["xl/sharedStrings.xml"])).getElementsByTagName("si")).map(n=>n.textContent||""):[];
 const sheets=Object.keys(files).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort();
 const lines:string[]=[];
 for(const name of sheets){
  const doc=xmlText(strFromU8(files[name]));
  for(const row of Array.from(doc.getElementsByTagName("row"))){
   const cells:string[]=[];
   for(const cell of Array.from(row.getElementsByTagName("c"))){
    const column=cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
    const index=column?[...column].reduce((total,letter)=>total*26+letter.charCodeAt(0)-64,0)-1:cells.length;
    const value=cell.getElementsByTagName("v")[0]?.textContent||"";
    cells[index]=cell.getAttribute("t")==="s"?shared[Number(value)]||"":cell.getAttribute("t")==="inlineStr"?cell.getElementsByTagName("is")[0]?.textContent||"":value;
   }
   if(cells.some(Boolean))lines.push(cells.join(" | "));
  }
 }
 return lines.join("\n");
}

export async function readPdf(buffer:ArrayBuffer, tableRows=false){
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
 const doc=await pdfjs.getDocument({data:new Uint8Array(buffer),useWorkerFetch:false}).promise;
 const pages:string[]=[];
 for(let i=1;i<=doc.numPages;i++){
  const page=await doc.getPage(i),content=await page.getTextContent();
  if(!tableRows){pages.push(content.items.map(item=>("str" in item?item.str:"")).join(" "));continue;}
  const lines=new Map<number,{x:number;text:string}[]>();
  for(const item of content.items){
   if(!("str" in item)||!item.str.trim())continue;
   const y=Math.round(item.transform[5]),line=lines.get(y)??[];
   line.push({x:item.transform[4],text:item.str.trim()});lines.set(y,line);
  }
  pages.push([...lines].sort(([a],[b])=>b-a).map(([,line])=>line.sort((a,b)=>a.x-b.x).map(cell=>cell.text).join(" | ")).join("\n"));
 }
 return pages.join("\n");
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
