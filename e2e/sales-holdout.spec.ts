import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { strToU8, zipSync } from "fflate";
import { candidateValueKey, type SheetKey } from "../lib/sales-sheet";

// Holdout inputs are generated independently of the two tuning fixtures.
const formats=["text","scan","png","jpeg","xlsx"] as const;
const labels=[
  ["propertyName","物件名","建物名","架空富士"],
  ["room","部屋番号","住戸番号","301"],
  ["salePrice","販売価格（円）","売買価格","1980万円"],
  ["address","所在地","住所","東京都北区架空町2"],
  ["builtDate","築年月","建築年月","平成22年10月"],
  ["propertyTax","固定資産税（年額・円）","固定資産税","42000円"],
  ["currentRent","現在賃料（月額・円）","現況賃料","81000円"],
  ["exclusiveArea","専有面積（㎡）","専有面積","36.9㎡"],
  ["managementFee","管理費（月額・円）","管理費","7000円"],
  ["repairReserve","修繕積立金（月額・円）","修繕積立金","6500円"],
] as const satisfies readonly [SheetKey,string,string,string][];

for(const [formatIndex,format] of formats.entries()) for(let style=0;style<4;style++){
  test("独立評価 "+format+" "+style,async({page,context},info)=>{
    test.setTimeout(120000);
    await page.goto("./");
    await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
    const source=await context.newPage();
    await source.setViewportSize({width:900,height:720});
    const records=labels.map(([key,label,alias,value],i)=>{
      const name=(style%2===0 ? alias : {
        salePrice:"価格",propertyTax:"固定資産税",currentRent:"賃料",exclusiveArea:"専有面積",managementFee:"管理費",repairReserve:"修繕積立金",
      }[key as string] ?? label);
      const v=key==="salePrice" && style%2 ? "19,800,000円" : key==="builtDate" && style===2 ? "2010年10月" : value;
      return {key,label,name,value:v,order:(i+3*formatIndex+style)%labels.length};
    }).sort((a,b)=>a.order-b.order);
    const rows=records.map(r=>style===1 || style===3
      ? '<div class="row"><span>'+r.name+'</span><span>'+r.value+'</span></div>'
      : '<div class="row">'+r.name+'：'+r.value+'</div>').join("");
    const css=style===2 && format!=="xlsx" ? "transform:rotate(-2deg); transform-origin:center" : "";
    const bodyCss=style===1 ? "display:grid;grid-template-columns:1fr 1fr;column-gap:32px" : "";
    await source.setContent('<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:'+
      (style===3?15:23)+'px Meiryo,sans-serif;background:white}main{display:inline-block;padding:24px}.rows{'+bodyCss+
      '}.row{white-space:nowrap;padding:4px;border-bottom:1px solid #ddd}.row span:first-child{display:inline-block;min-width:140px}</style><main><div class="rows" style="'+css+'">'+rows+'</div></main>');
    let bytes:Uint8Array;
    if(format==="text"){
      if(style===3) await source.locator("main").evaluate(root=>root.insertAdjacentHTML("afterend",'<div style="break-before:page">資料注記</div>'));
      bytes=Uint8Array.from(await source.pdf({format:"A4"}));
    }else if(format==="xlsx"){
      const rows=records.map((r,i)=>'<row>'+[r.name,r.value].map((v,j)=>'<c r="'+(j?"B":"A")+(i+1)+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join("")+'</row>').join("");
      bytes=Uint8Array.from(zipSync({"xl/worksheets/sheet1.xml":strToU8("<worksheet><sheetData>"+rows+"</sheetData></worksheet>")}));
    }else{
      if(style===0) await source.locator("main").evaluate(root=>{(root as HTMLElement).style.zoom="0.65";});
      const raster=await source.locator("main").screenshot({type:format==="jpeg"?"jpeg":"png",scale:"css"});
      if(format==="scan"){
        const pdf=await PDFDocument.create();
        const pic=await pdf.embedPng(raster);
        pdf.addPage([pic.width,pic.height]).drawImage(pic);
        if(style===3) pdf.addPage([pic.width,pic.height]);
        bytes=Uint8Array.from(await pdf.save());
      }else bytes=Uint8Array.from(raster);
    }
    await source.close();
    const ext=format==="text" || format==="scan" ? "pdf" : format;
    const name="holdout."+ext;
    const start=performance.now();
    await page.getByLabel("販売図面ファイル").setInputFiles({name,mimeType:ext==="pdf"?"application/pdf":ext==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"image/"+ext,buffer:Buffer.from(bytes)});
    const draft=page.getByText(name+" ／ 要確認",{exact:true}).locator("..");
    await expect(draft).toBeVisible({timeout:110000});
    const fields:Record<string,string>={};
    for(const r of records){
      const actual=await draft.getByRole("textbox",{name:r.label,exact:true}).inputValue();
      fields[r.key]=!actual?"missing":candidateValueKey(r.key,actual)===candidateValueKey(r.key,r.value)?"correct":"wrong";
    }
    const elapsed=Math.round(performance.now()-start);
    const usedJsHeapBytes=await page.evaluate(()=>
      (performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize ?? null);
    console.log(JSON.stringify({format,style,project:info.project.name,ms:elapsed,usedJsHeapBytes,fields}));
    await expect(page.getByRole("button",{name:"承認済み物件を台帳へ登録"})).toBeDisabled();
    if(format==="text" && style===2 && !process.env.OCR_BASELINE) expect(Object.values(fields)).toEqual(Array(10).fill("correct"));
  });
}
