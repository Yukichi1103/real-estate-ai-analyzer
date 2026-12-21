import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";

test("営業画面に指定の7項目と8融資枠だけを表示し、3戸の返済比率と収支を計算する",async ({page})=>{
  test.setTimeout(90000);
  await page.goto("./");
  await expect(page.getByRole("navigation",{name:"試算項目"}).getByRole("link")).toHaveCount(7);
  await expect(page.getByText("地価公示検索",{exact:true})).toHaveCount(0);
  await page.getByLabel("年収（円）",{exact:true}).fill("6000000");
  await page.getByLabel("既存借入の年間返済額（円）").fill("300000");
  await page.getByLabel("最初の購入時の年齢").fill("35");
  await page.getByLabel("購入戸数").selectOption("3");
  for(let i=0;i<3;i++){
    const property=page.locator("#step-2 > fieldset").nth(i);
    for(const [label,value] of Object.entries({"販売価格（円）":"2400000","現在賃料（月額・円）":"120000","管理費（月額・円）":"8000",
      "修繕積立金（月額・円）":"10000","固定資産税（年額・円）":"24000","購入年月":"2027-01","購入諸費用（円）":"100000"})) {
      await property.getByLabel(label,{exact:true}).fill(value);
    }
    const finance=page.locator("#step-3 > fieldset").nth(i);
    const options=finance.getByLabel("金融機関",{exact:true});
    await expect(options.locator("option")).toHaveText(["SBJのみ","SBJ＋アプラス","滋賀＋滋賀無担保","滋賀＋アプラス","UIのみ","UI＋アプラス","楽天のみ","楽天＋アプラス"]);
    if(i===1) await options.selectOption("1");
    await finance.getByLabel("SBJ評価額（円）").fill("1200000");
    const main=finance.getByRole("group",{name:"SBJの主融資"});
    await main.getByLabel("年利（%）").fill("0");
    await main.getByLabel("融資期間（年）").fill(i===0?"1":"10");
    if(i===1){
      const extra=finance.getByRole("group",{name:"アプラスの補完融資"});
      await extra.getByLabel("年利（%）").fill("0");
      await extra.getByLabel("融資期間（年）").fill("10");
      await expect(finance.getByText(/補完融資の必要額 1,200,000円・適用額 1,200,000円/)).toBeVisible();
    }
  }
  for (const [label,percentage] of [["購入前","5.00%"],["1戸購入後","25.00%"],["2戸購入後","29.00%"],["3戸購入後","31.00%"]]) {
    await expect(page.locator("#step-3").getByText(new RegExp(label + " " + percentage))).toBeVisible();
  }
  const cf=page.locator("#step-4").getByRole("row",{name:/月間収支/});
  await expect(cf.getByRole("cell").last()).toHaveText("170,000円");
  await page.getByLabel("完済物件の余剰CFを残りの物件に充当").check();
  const schedule=page.locator("#step-5");
  await expect(schedule.getByRole("img",{name:"通常と繰り上げ返済の残債推移"})).toBeVisible();
  const second=schedule.getByRole("row",{name:/物件 2/});
  expect(Number((await second.getByRole("cell").nth(3).textContent())?.replace("か月",""))).toBeGreaterThan(0);
  await page.getByText("顧客の税務条件",{exact:true}).click();
  await page.getByLabel("年間社会保険料（円）").fill("800000");
  for(const details of await page.locator("#step-7 > details").all()){
    const summary=details.locator("summary");
    if (!(await summary.textContent())?.includes("の税務条件") || (await summary.textContent())?.includes("顧客")) continue;
    await summary.click();
    await details.getByLabel("建物取得価額（円）").fill("1200000");
    await details.getByLabel("確認した耐用年数").fill("10");
    await details.getByLabel("年間必要経費（利息・償却を除く）").fill("240000");
    await details.getByLabel("土地取得借入利息の割合（%）").fill("30");
  }
  const tax=page.locator("#step-7").getByRole("row",{name:/3戸/});
  await expect(tax.getByRole("cell").last()).not.toHaveText("算定不能");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

function listing(room:string) {
  const rows=[["物件名","架空レジデンス"],["部屋番号",room],["所在地","架空市試験町1"],["販売価格","2400万円"],["管理会社","架空管理"]];
  const sheet="<worksheet><sheetData>"+rows.map(([label,value],i)=>'<row><c r="A'+(i+1)+'" t="inlineStr"><is><t>'+label+'</t></is></c><c r="B'+(i+1)+'" t="inlineStr"><is><t>'+value+'</t></is></c></row>').join("")+"</sheetData></worksheet>";
  return {name:room+".xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:Buffer.from(zipSync({"xl/worksheets/sheet1.xml":strToU8(sheet)}))};
}

test("販売図面を部屋別に記憶し、管理会社の登録・再呼出しと物件の更新削除ができる", async ({page})=>{
  await page.goto("./");
  await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
  await page.getByLabel("販売図面ファイル").setInputFiles([listing("101"),listing("102")]);
  const approve=page.getByLabel("原本と照合し、入力した項目を承認する");
  await expect(approve).toHaveCount(2);
  await approve.nth(1).check();
  await approve.nth(0).check();
  await page.getByRole("button",{name:"承認済み物件を台帳へ登録"}).click();
  await page.getByText("販売図面台帳",{exact:true}).click();
  await page.getByLabel("登録済み物件を検索").fill("102");
  await page.getByRole("button",{name:/架空レジデンス 102/}).click();
  await page.getByRole("button",{name:"管理会社名を入力欄へ転記"}).click();
  await page.getByText("管理会社マスター",{exact:true}).click();
  await page.getByLabel("電話番号",{exact:true}).fill("000-0000");
  await page.getByRole("button",{name:"管理会社を保存"}).click();
  await page.getByRole("button",{name:"登録情報・原本を編集"}).click();
  await page.getByLabel("登録済み管理会社",{exact:true}).selectOption({label:"架空管理"});
  await page.getByRole("button",{name:"照合済みの更新を保存"}).click();
  await expect(page.getByText("関連物件 架空レジデンス 102")).toBeVisible();
  await page.getByLabel("台帳から選択").selectOption({label:"架空レジデンス 102"});
  await expect(page.locator("#step-2 > fieldset").getByLabel("販売価格（円）")).toHaveValue("2400万円");
  page.once("dialog",(dialog)=>dialog.accept());
  await page.getByRole("button",{name:"物件・原本を削除"}).click();
  await expect(page.getByLabel("台帳から選択").locator("option")).toHaveText(["手入力","架空レジデンス 101"]);
  await page.reload();
  await expect(page.getByLabel("台帳から選択").locator("option")).toHaveText(["手入力"]);
});

test("家賃の期間と比較条件を切り替え、成約データが不足すると推定しない", async ({page})=>{
  await page.goto("./");
  const property=page.locator("#step-2 > fieldset");
  await property.getByText("物件詳細・家賃の比較条件",{exact:true}).click();
  for (const [label,value] of Object.entries({"比較エリア（市区町村）":"架空市","最寄り駅":"試験","駅徒歩（分）":"5","間取り":"1LDK","専有面積（㎡）":"40","築年月":"平成12年4月"})) {
    await property.getByLabel(label,{exact:true}).fill(value);
  }
  await page.getByLabel("分析期間").selectOption("5");
  await expect(page.getByText(/2021-01〜2025-12/)).toBeVisible();
  await page.getByLabel("分析期間").selectOption("custom");
  await page.getByLabel("任意の分析年数").fill("12");
  await expect(page.getByText(/2014-01〜2025-12/)).toBeVisible();
  await expect(page.getByText(/35年後の想定家賃（築古比較による参考） 算定不能/)).toBeVisible();
  await page.getByText("比較用の許諾済み家賃事例",{exact:true}).click();
  await page.getByLabel("利用条件を確認しました").check();
  const rows = [65000,72000,91000].map((rent,i)=>({area:"架空市",station:"試験",walk:5,layout:"1LDK",sqm:40,age:new Date().getFullYear()-2000+35,
    structure:"RC",month:"2025-0"+(i+1),rent,kind:"成約",source:"架空検証用"}));
  await page.getByLabel("家賃事例JSON").setInputFiles({name:"demo-rents.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(rows))});
  await expect(page.getByText(/35年後の想定家賃（築古比較による参考） 72,000円/)).toBeVisible();
});

test("PDF・JPEG・PNGはブラウザ内で原本を取り込める",async ({page})=>{
  test.setTimeout(120000);
  await page.goto("./");
  await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
  const origin=new URL(page.url()).origin;
  const external:string[]=[];
  page.on("request",(request)=>{ if(!request.url().startsWith(origin+"/") && !request.url().startsWith("blob:") && !request.url().startsWith("data:")) external.push(request.url()); });
  const images=await page.evaluate(()=>{
    const el=document.createElement("canvas"); el.width=1450;el.height=460;
    const ctx=el.getContext("2d")!;ctx.fillStyle="white";ctx.fillRect(0,0,1450,460);ctx.fillStyle="black";ctx.font="58px sans-serif";
    ["物件名：架空販売図面","所在地：東京都試験町1","販売価格：2400万円"].forEach((value,i)=>ctx.fillText(value,80,110+i*110));
    return [el.toDataURL("image/png"),el.toDataURL("image/jpeg")].map((v)=>v.split(",")[1]);
  });
  const pdf=await PDFDocument.create();
  const image=await pdf.embedPng(Buffer.from(images[0],"base64"));
  pdf.addPage([725,230]).drawImage(image,{x:0,y:0,width:725,height:230});
  await page.getByLabel("販売図面ファイル").setInputFiles([
    {name:"fixture.png",mimeType:"image/png",buffer:Buffer.from(images[0],"base64")},
    {name:"fixture.jpeg",mimeType:"image/jpeg",buffer:Buffer.from(images[1],"base64")},
    {name:"fixture.pdf",mimeType:"application/pdf",buffer:Buffer.from(await pdf.save())},
  ]);
  await expect(page.getByLabel("原本と照合し、入力した項目を承認する")).toHaveCount(3,{timeout:90000});
  await expect(page.getByRole("button",{name:/OCR.*行スコア.*2400/}).first()).toBeVisible();
  expect(external).toEqual([]);
});
