import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { sheetNumber, type SheetKey } from "../lib/sales-sheet";

async function openImport(page: Page) {
  await page.goto("./#focus-finance");
  await page.locator("#focus-finance").getByText("顧客別総合投資シミュレーター", { exact: true }).first().click();
  const customer = page.locator("#customer-investment");
  await customer.getByText("販売図面から購入物件を追加", { exact: true }).click();
  return customer;
}

function workbook(rows: string[][]) {
  const sheet = rows.map(([label, value], index) => {
    const n = index + 1;
    return '<row r="' + n + '"><c r="A' + n + '" t="inlineStr"><is><t>' + label + '</t></is></c><c r="B' + n + '" t="inlineStr"><is><t>' + value + '</t></is></c></row>';
  }).join("");
  return Buffer.from(zipSync({ "xl/worksheets/sheet1.xml": strToU8("<worksheet><sheetData>" + sheet + "</sheetData></worksheet>") }));
}

test("3件のXLSXを分離し、重複を止めて承認済みだけ反映する", async ({ page }) => {
  const customer = await openImport(page);
  const files = [
    ["匿名A", "試験町1", "2,400万円"], ["匿名B", "試験町2", "3,300万円"], ["匿名A", "試験町1", "2,400万円"],
  ].map(([name, address, price], index) => ({ name: (index + 1) + ".xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbook([["物件名", name], ["所在地", address], ["販売価格", price], ["現況賃料", "90,000円"]]) }));
  await customer.getByLabel("販売図面ファイル").setInputFiles(files);
  const approvals = customer.getByLabel("原本と照合し、入力した項目を承認する");
  await expect(approvals).toHaveCount(3);
  await expect(customer.getByRole("button", { name: "承認済み物件を反映" })).toBeDisabled();
  await approvals.nth(2).check();
  await approvals.nth(1).check();
  await approvals.nth(0).check();
  await customer.getByRole("button", { name: "承認済み物件を反映" }).click();
  await expect(customer.getByRole("status")).toContainText("一致する物件");
  const duplicateTitle = customer.getByText("3.xlsx ／ 承認済み", { exact: true });
  const duplicate = duplicateTitle.locator("..");
  await duplicateTitle.click();
  await duplicate.getByRole("button", { name: "この資料を除外" }).click();
  await customer.getByRole("button", { name: "承認済み物件を反映" }).click();
  await expect(customer.getByLabel("物件価格", { exact: true }).nth(0)).toHaveValue("24000000");
  await expect(customer.getByLabel("物件価格", { exact: true }).nth(1)).toHaveValue("33000000");
  await expect(customer.getByLabel("現況年間賃料", { exact: true }).nth(1)).toHaveValue("1080000");
  await expect(customer.getByLabel("年間運営経費", { exact: true }).nth(1)).toHaveValue("");
});

test("テキストPDFの項目とページ番号を保持する", async ({ page, context }) => {
  const customer = await openImport(page);
  const fixture = await context.newPage();
  await fixture.setContent('<meta charset="utf-8"><div>物件名：架空住戸</div><div>所在地：試験町1</div><div style="break-before:page">販売価格：2600万円</div>');
  const pdf = await fixture.pdf({ format: "A4" });
  await fixture.close();
  await customer.getByLabel("販売図面ファイル").setInputFiles({ name: "text.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(customer.getByText("2 ページ 資料記載候補 2600万円")).toBeVisible();
  await expect(customer.getByRole("textbox", { name: "販売価格（円）", exact: true })).toHaveValue("2600万円");
  await customer.getByRole("button", {name:"2 ページ 資料記載候補 2600万円"}).click();
  await expect(customer.getByLabel("原本ページ")).toHaveValue("2");
  await expect(customer.getByLabel("販売図面原本 2ページ")).toBeVisible();
  await customer.getByLabel("原本ページ").selectOption("1");
  await expect(customer.getByLabel("販売図面原本 1ページ")).toBeVisible();
});

test("PNG・JPEG・スキャンPDFの日本語OCRが資料を外部送信せずに動作する", async ({ page }) => {
  test.setTimeout(120000);
  const customer = await openImport(page);
  const requests: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (request) => { if (!request.url().startsWith(origin + "/") && !request.url().startsWith("data:")) requests.push(request.url()); });
  const formats = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1450; canvas.height = 510;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black"; ctx.font = "56px sans-serif";
    ["物件名：架空レジデンス", "所在地：東京都試験町", "販売価格：2400万円", "管理費：8500円"].forEach((row, i) => ctx.fillText(row, 80, 110 + i * 100));
    return [canvas.toDataURL("image/png"), canvas.toDataURL("image/jpeg")].map((url) => url.split(",")[1]);
  });
  const pdf = await PDFDocument.create();
  const embedded = await pdf.embedPng(Buffer.from(formats[0], "base64"));
  pdf.addPage([725, 255]).drawImage(embedded, { x: 0, y: 0, width: 725, height: 255 });
  await customer.getByLabel("販売図面ファイル").setInputFiles([
    { name: "scan.png", mimeType: "image/png", buffer: Buffer.from(formats[0], "base64") },
    { name: "scan.jpg", mimeType: "image/jpeg", buffer: Buffer.from(formats[1], "base64") },
    { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) },
  ]);
  await expect(customer.getByLabel("原本と照合し、入力した項目を承認する")).toHaveCount(3, { timeout: 90000 });
  await expect(customer.getByText(/OCR（.*行スコア/).first()).toBeVisible();
  await expect(customer.getByRole("textbox", { name: "販売価格（円）", exact: true })).toHaveCount(3);
  for (const input of await customer.getByRole("textbox", { name: "販売価格（円）", exact: true }).all()) await expect(input).toHaveValue(/2400\s*万円/);
  expect(requests).toEqual([]);
});

test("合成販売図面の形式別・項目別精度とブラウザ保存を測定する", async ({page, context}, info) => {
  test.setTimeout(120000);
  const customer = await openImport(page);
  const sample = [
    ["salePrice", "販売価格（円）", "販売価格", "2480万円", true],
    ["address", "所在地", "所在地", "東京都架空町1丁目2番", false],
    ["exclusiveArea", "専有面積（㎡）", "専有面積", "54.18㎡", true],
    ["builtDate", "築年月", "築年月", "2009年6月", false],
    ["currentRent", "現在賃料（月額・円）", "現況賃料", "93800円", true],
    ["managementFee", "管理費（月額・円）", "管理費", "7800円", true],
    ["repairReserve", "修繕積立金（月額・円）", "修繕積立金", "11250円", true],
    ["propertyTax", "固定資産税（年額・円）", "固定資産税", "47320円", true],
    ["walkMinutes", "駅徒歩（分）", "駅徒歩", "7分", true],
    ["layout", "間取り", "間取り", "2LDK", false],
    ["structure", "構造", "構造", "鉄筋コンクリート造", false],
  ] as const;
  const rows = sample.map(([, , label, value]) => [label, value]);
  const requests: { method: string; url: string }[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (request) => requests.push({ method: request.method(), url: request.url() }));
  const browserStorage = () => page.evaluate(async () => ({
    local: Object.entries(localStorage).sort(), session: Object.entries(sessionStorage).sort(),
    indexed: (await indexedDB.databases()).map((item) => item.name).sort(),
    cache: (await caches.keys()).sort(),
  }));
  const before = await browserStorage();
  const formats = await page.evaluate((raw) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1480; canvas.height = 1300;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white"; ctx.fillRect(0,0,1480,1300);
    ctx.fillStyle = "black"; ctx.font = "54px sans-serif";
    raw.forEach(([label, value], index) => ctx.fillText(label + "：" + value, 100, 110 + index * 101));
    return [canvas.toDataURL("image/png"), canvas.toDataURL("image/jpeg", .65)].map((url) => url.split(",")[1]);
  }, rows);
  const scan = await PDFDocument.create();
  const scanImage = await scan.embedPng(Buffer.from(formats[0], "base64"));
  scan.addPage([740,650]).drawImage(scanImage, {x:0,y:0,width:740,height:650});
  const fixture = await context.newPage();
  await fixture.setContent('<meta charset="utf-8">' + rows.map(([label,value]) => '<p>' + label + '：' + value + '</p>').join(""));
  const textPdf = await fixture.pdf({format:"A4"});
  await fixture.close();
  const results: Record<string, Record<string, string>> = {};
  for (const [name, mimeType, bytes] of [
    ["text.pdf", "application/pdf", textPdf], ["scan.pdf", "application/pdf", await scan.save()],
    ["sample.png", "image/png", Buffer.from(formats[0], "base64")], ["sample.jpg", "image/jpeg", Buffer.from(formats[1], "base64")],
    ["sample.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", workbook(rows)],
  ] as const) {
    await customer.getByLabel("販売図面ファイル").setInputFiles({name, mimeType, buffer:Buffer.from(bytes)});
    const draft = customer.getByText(name + " ／ 要確認", { exact:true }).locator("..");
    await expect(draft.getByLabel("原本と照合し、入力した項目を承認する")).toBeEnabled({timeout:35000});
    const metrics: Record<string,string> = {};
    for (const [key, label, , expected, numeric] of sample) {
      const value = await draft.getByRole("textbox", {name: new RegExp("^" + label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))}).inputValue();
      const normalized = (text: string) => text.normalize("NFKC").replace(/\s/g,"");
      metrics[key] = !value ? "未抽出"
        : numeric ? sheetNumber(key as SheetKey, value) === sheetNumber(key as SheetKey, expected) ? "正答" : "危険な数値誤認識"
        : normalized(value) === normalized(expected) ? "正答" : "誤抽出";
    }
    results[name] = metrics;
    await draft.getByRole("button", {name:"この資料を除外"}).click();
  }
  expect(await browserStorage()).toEqual(before);
  expect(requests.filter(({method,url}) => method !== "GET" || !url.startsWith(origin + "/"))).toEqual([]);
  expect(requests.some(({url}) => url.includes("/ocr/"))).toBe(true);
  console.log("PHASE9-OCR " + info.project.name + " " + JSON.stringify(results));
  await info.attach("phase9-ocr", {body:JSON.stringify(results),contentType:"application/json"});
});

test("別レイアウトの傾いた表を測定し、選んだ項目だけを取り込む", async ({ page }, info) => {
  test.setTimeout(90000);
  const customer = await openImport(page);
  const items = [
    ["物件名", "物件名", "架空サンライズ"], ["所在地", "所在地", "神奈川県架空市丘町8"],
    ["販売価格（円）", "販売価格", "1850万円"], ["専有面積（㎡）", "専有面積", "47.85㎡"],
    ["築年月", "築年月", "2011年10月"], ["現在賃料（月額・円）", "現在賃料", "81500円"],
    ["管理費（月額・円）", "管理費", "9100円"], ["修繕積立金（月額・円）", "修繕積立金", "14100円"],
  ];
  const encoded = await page.evaluate((items) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1510;
    canvas.height = 1050;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f0ede4"; ctx.fillRect(0,0,1510,1050);
    ctx.translate(78,42); ctx.rotate(Math.PI / 90);
    ctx.fillStyle = "#44464a"; ctx.font = "49px sans-serif";
    items.forEach(([, label, value], index) => {
      const y = 112 + index * 104;
      ctx.fillText(label, 33, y);
      ctx.fillText(value, 620, y);
      ctx.strokeStyle = "#b9b5ac";ctx.beginPath();ctx.moveTo(20,y+24);ctx.lineTo(1220,y+24);ctx.stroke();
    });
    return canvas.toDataURL("image/jpeg", .58).split(",")[1];
  }, items);
  await customer.getByLabel("販売図面ファイル").setInputFiles({ name:"holdout.jpg", mimeType:"image/jpeg", buffer:Buffer.from(encoded,"base64") });
  const draft = customer.getByText("holdout.jpg ／ 要確認", {exact:true}).locator("..");
  await expect(draft.getByLabel("原本と照合し、入力した項目を承認する")).toBeEnabled({timeout:60000});
  const scores: Record<string,string> = {};
  for (const [label,, expected] of items) {
    const value = await draft.getByRole("textbox",{name:label,exact:true}).inputValue();
    const normalize = (v:string) => v.normalize("NFKC").replace(/\s/g,"");
    scores[label] = !value ? "未抽出" : normalize(value) === normalize(expected) ? "正答" : "誤抽出";
  }
  console.log("PHASE9-HOLDOUT " + info.project.name + " " + JSON.stringify(scores));
  await info.attach("phase9-holdout",{body:JSON.stringify(scores),contentType:"application/json"});
  await draft.getByRole("button",{name:"抽出結果と原本を並べる"}).click();
  await expect(draft.getByRole("img",{name:"販売図面原本"})).toBeVisible();
  await draft.getByLabel("原本の拡大率").selectOption("150");
  await draft.getByRole("textbox",{name:"物件名",exact:true}).fill(items[0][2]);
  await draft.getByRole("textbox",{name:"所在地",exact:true}).fill(items[1][2]);
  await draft.getByRole("textbox",{name:"販売価格（円）",exact:true}).fill("1850万円");
  await draft.getByLabel("物件名を確認",{exact:true}).check();
  await draft.getByLabel("所在地を確認",{exact:true}).check();
  await customer.getByRole("button",{name:"承認済み物件を反映"}).click();
  await expect(customer.getByLabel("物件名",{exact:true})).toHaveValue(items[0][2]);
  await expect(customer.getByLabel("物件価格",{exact:true})).toHaveValue("");
});
