import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";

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
  await expect(customer.getByLabel("販売価格（円）", { exact: false })).toHaveValue("2600万円");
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
  await expect(customer.getByText(/OCR（ページ信頼度/).first()).toBeVisible();
  await expect(customer.getByLabel("販売価格（円）", { exact: false })).toHaveCount(3);
  for (const input of await customer.getByLabel("販売価格（円）", { exact: false }).all()) await expect(input).toHaveValue(/2400\s*万円/);
  expect(requests).toEqual([]);
});
