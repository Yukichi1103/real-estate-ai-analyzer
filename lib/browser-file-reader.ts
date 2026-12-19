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
   const cells=Array.from(row.getElementsByTagName("c")).map(c=>{const v=c.getElementsByTagName("v")[0]?.textContent||"";return c.getAttribute("t")==="s"?shared[Number(v)]||"":v;});
   if(cells.some(Boolean))lines.push(cells.join(" | "));
  }
 }
 return lines.join("\n");
}

export async function readPdf(buffer:ArrayBuffer){
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
 const doc=await pdfjs.getDocument({data:new Uint8Array(buffer),useWorkerFetch:false}).promise;
 const pages:string[]=[];
 for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const content=await page.getTextContent();pages.push(content.items.map(item=>("str" in item?item.str:"")).join(" "));}
 return pages.join("\n");
}

export async function readLocalFile(file:File){
 const ext=file.name.split(".").pop()?.toLowerCase();
 const buffer=await file.arrayBuffer();
 if(ext==="xlsx")return readSpreadsheet(buffer);
 if(ext==="csv")return decode(buffer);
 if(ext==="pdf")return readPdf(buffer);
 if(ext==="xls")throw new Error("旧XLS形式は安全なブラウザ解析に未対応です。XLSXまたはCSVで保存し直してください。");
 if(ext==="jpg"||ext==="jpeg"||ext==="png")throw new Error("画像OCRは未実装です。画像は資料に添付できますが、項目は手動確認してください。");
 throw new Error("対応していないファイル形式です。");
}
