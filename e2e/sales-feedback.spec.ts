import { test, expect } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { candidateValueKey, type SheetKey } from "../lib/sales-sheet";

const fixtures: {html:string; expected: [SheetKey,string,string][]}[]=[
  {html:"<div>物件名：架空中央</div><div>住戸番号：305</div><div>売買価格：2780万円</div><div>所在地：東京都千代田区架空1</div><div>固都税：60000円</div><div>管理費：7000円</div><div>募集家賃：90000円</div><div>固定資産税：50000円</div><div>アクセス：架空駅 駅歩5分</div><div>間取り：1LDK</div><div>管理委託先：架空管理</div>",
    expected:[["propertyName","物件名","架空中央"],["room","部屋番号","305"],["salePrice","販売価格（円）","2780万円"],["address","所在地","東京都千代田区架空1"],
      ["propertyTaxCombined","固定資産税・都市計画税合計（年額・円）","60000円"],["managementFee","管理費（月額・円）","7000円"],["askingRent","募集賃料（月額・円）","90000円"],["propertyTax","固定資産税（年額・円）","50000円"],
      ["nearestStation","最寄り駅","架空駅"],["walkMinutes","駅徒歩（分）","5分"],["layout","間取り","1LDK"],["managementCompany","管理会社","架空管理"]]},
  {html:"<table><tr><td>物件名</td><td>架空北棟</td></tr><tr><td>販売価格</td><td>1980万円</td></tr><tr><td>専有面積</td><td>38.1㎡</td></tr><tr><td>竣工年月</td><td>平成20年5月</td></tr><tr><td>修繕積立金</td><td>8500円</td></tr><tr><td>所在地</td><td>東京都北区架空2</td></tr><tr><td>建物構造</td><td>RC造</td></tr><tr><td>現況賃料</td><td>80000円</td></tr></table>",
    expected:[["propertyName","物件名","架空北棟"],["salePrice","販売価格（円）","1980万円"],["exclusiveArea","専有面積（㎡）","38.1m2"],["builtDate","築年月","平成20年5月"],["repairReserve","修繕積立金（月額・円）","8500円"],["address","所在地","東京都北区架空2"],["structure","構造","RC造"],["currentRent","現在賃料（月額・円）","80000円"]]},
];

for(const format of ["text","scan","png","jpeg","xlsx"] as const) test("販売図面の項目別測定 "+format,async({page,context},info)=>{
  test.setTimeout(180000);
  await page.goto(process.env.FEEDBACK_BASELINE_URL ?? "./");
  await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
  const counts={correct:0,missing:0,wrong:0};
  const fields:Record<string,{correct:number;missing:number;wrong:number}>={};
  for(const [index,fixture] of fixtures.entries()){
    const source=await context.newPage();
    await source.setViewportSize({width:900,height:700});
    await source.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><style>body{background:white;font:25px Meiryo,sans-serif;line-height:1.7}main{display:inline-block;padding:18px}td{padding:1px 24px 1px 3px;border-bottom:1px solid #ddd}</style><main>'+fixture.html+'</main>');
    let bytes= new Uint8Array();
    if(format==="text")bytes=Uint8Array.from(await source.pdf({format:"A4"}));
    else if(format==="xlsx"){
      const rows=await source.locator("main").evaluate(root=>root.querySelector("table")
        ? Array.from(root.querySelectorAll("tr"),r=>Array.from(r.cells,c=>c.textContent ?? ""))
        : Array.from(root.children,r=>(r.textContent ?? "").split("：")));
      const cells=rows.map((row,i)=>"<row>"+row.map((value,j)=>
        '<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+value+'</t></is></c>').join("")+"</row>").join("");
      bytes=Uint8Array.from(zipSync({"xl/worksheets/sheet1.xml":strToU8("<worksheet><sheetData>"+cells+"</sheetData></worksheet>")}));
    }else {
      const raster=await source.locator("main").screenshot({type:format==="jpeg"?"jpeg":"png",scale:"css"});
      if(format==="scan"){
        const pdf=await PDFDocument.create();
        const image=await pdf.embedPng(raster);
        pdf.addPage([image.width,image.height]).drawImage(image);
        bytes=Uint8Array.from(await pdf.save());
      }else bytes=Uint8Array.from(raster);
    }
    await source.close();
    const ext=format==="text"||format==="scan"?"pdf":format;
    const name="架空測定"+index+"."+ext;
    await page.getByLabel("販売図面ファイル").setInputFiles({name,mimeType:ext==="pdf"?"application/pdf":"image/"+ext,buffer:Buffer.from(bytes)});
    const draft=page.getByText(name+" ／ 要確認",{exact:true}).locator("..");
    await expect(draft).toBeVisible({timeout:85000});
    for(const [key,label,want] of fixture.expected){
      const input=draft.getByRole("textbox",{name:label,exact:true});
      const value=await input.count() ? await input.inputValue() : "";
      const outcome=!value ? "missing" : candidateValueKey(key,value)===candidateValueKey(key,want) ? "correct" : "wrong";
      counts[outcome]++;
      (fields[key] ??= {correct:0,missing:0,wrong:0})[outcome]++;
    }
    if(format==="text" && !process.env.FEEDBACK_BASELINE_URL && index===0){
      await draft.getByLabel("内法面積は資料に記載なし").check();
      await draft.getByRole("button",{name:"図面記載価格を売値へ転記"}).click();
      await draft.getByLabel("原本と照合し、入力した項目を承認する").check();
      await page.getByRole("button",{name:"承認済み物件を台帳へ登録"}).click();
      const property=page.locator("#step-2 > fieldset").first();
      const picker=property.getByLabel("台帳から選択");
      const id=await picker.inputValue();
      await picker.selectOption("");
      await picker.selectOption(id);
      await expect(property.getByLabel("固定資産税・都市計画税合計（年額・円）",{exact:true})).toHaveValue("60000円");
      await expect(property.getByLabel("顧客への販売価格（円）",{exact:true})).toHaveValue("27800000");
      await property.getByText("物件詳細・家賃の比較条件",{exact:true}).click();
      await expect(property.getByLabel("募集賃料（月額・円）",{exact:true})).toHaveValue("90000円");
    } else await draft.getByRole("button",{name:"この資料を除外"}).click();
  }
  console.log(JSON.stringify({format,project:info.project.name,...counts,fields}));
  if(!process.env.FEEDBACK_BASELINE_URL) {
    if(format==="text" || format==="xlsx") expect(counts).toEqual({correct:20,missing:0,wrong:0});
    for(const key of ["salePrice","propertyTaxCombined","askingRent","managementFee","repairReserve"]) expect(fields[key]?.wrong ?? 0).toBe(0);
  }
});
