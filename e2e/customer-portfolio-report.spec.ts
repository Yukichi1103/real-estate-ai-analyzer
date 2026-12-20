import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { displayReportValue } from "../lib/proposal-pdf";

const titles = ["顧客・計算前提", "物件一覧", "資金計画", "融資比較", "購入戸数別比較", "月次収支", "年次収支", "節税比較",
  "減価償却", "繰り上げ返済", "連鎖返済", "家賃データ", "将来家賃シナリオ", "出典・注意事項"];

for (const count of [1, 2, 3]) {
  test(count + "戸の異なる購入月・融資条件を総合投資提案書に反映する", async ({ page }, info) => {
    test.setTimeout(90000);
    await page.addInitScript(() => {
      const numerical: Record<string, string[]> = {};
      let active = "";
      Object.defineProperty(window, "__pdfNumbers", { value: numerical });
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth?) {
        if (x === 32 && y === 78) active = text.replace(/（続き）$/, "");
        if (active && maxWidth != null && y >= 168 && (y - 143) % 25 === 0 && /^-?[\d,]+(?:\.\d+)?$/.test(text))
          (numerical[active] ??= []).push(text);
        if (maxWidth == null) fill.call(this, text, x, y);
        else fill.call(this, text, x, y, maxWidth);
      };
    });
    await page.goto("./#focus-finance");
    await page.locator("#focus-finance").getByText("顧客別総合投資シミュレーター", { exact: true }).first().click();
    const customer = page.locator("#customer-investment");
    await customer.getByLabel("年収", { exact: true }).fill("6000000");
    await customer.getByLabel("年齢", { exact: true }).fill("45");
    await customer.getByLabel("扶養人数", { exact: true }).fill("0");
    await customer.getByText("税務用の詳細条件", { exact: true }).click();
    await customer.getByLabel("年間社会保険料").fill("800000");
    await customer.getByLabel("扶養・配偶者の適用要件と入力した税務条件を確認した").check();
    for (let i = 0; i < count; i++) {
      if (i) await customer.getByRole("button", { name: "購入物件を追加" }).click();
      const property = customer.getByRole("group", { name: "購入物件 " + (i + 1), exact: true });
      for (const [label, value] of Object.entries({
        "物件名": "架空物件" + (i + 1), "購入年月": "2027-0" + (i + 1), "物件価格": 10000000 + i * 1000000,
        "購入諸費用合計": 300000, "現況年間賃料": 1200000, "年間運営経費": 120000,
        "借入額": i ? 3000000 : 120000, "適用金利（%）": i * 2, "返済期間（年）": i ? 10 + i : 1,
      })) await property.getByLabel(label, { exact: true }).fill(String(value));
      await property.getByText("物件別の税務前提", { exact: true }).click();
      await property.getByLabel("建物取得価額（税務）").fill("2400000");
      await property.getByLabel("確認済み耐用年数").fill("2");
      await property.getByLabel("年間必要経費（利息・償却を除く）").fill("120000");
      await property.getByLabel("土地取得借入利息の割合（%）").fill("25");
      await property.getByText("35年後の家賃シナリオ", { exact: true }).click();
      await property.getByLabel("シナリオ基準の年間満室賃料").fill("1200000");
      await property.getByRole("group", { name: "弱気", exact: true }).getByLabel("空室率（%）").fill(i === 2 ? "100" : "10");
      await property.getByLabel("収支へ適用する賃料").selectOption("弱気");
    }
    const strategy = customer.getByRole("region", { name: "繰り上げ返済の戦略比較" });
    await strategy.getByLabel(/自動充当割合/).fill("100");
    await strategy.getByLabel("概算税負担を確保して返済する").check();
    await customer.getByText("顧客別総合投資提案書を出力", { exact: true }).click();
    await customer.getByLabel("顧客条件と選択した融資条件の記載を確認した").check();
    const proposal = customer.getByRole("region", { name: "顧客別総合投資提案書" });
    await proposal.getByRole("button", { name: "提案書プレビュー" }).click();
    const comparison = proposal.getByRole("heading", { name: "購入戸数別比較", exact: true }).locator("..");
    const last = comparison.getByRole("row").last().getByRole("cell");
    const xlsxEvent = page.waitForEvent("download");
    await proposal.getByRole("button", { name: "提案書XLSXダウンロード" }).click();
    const workbookPath = info.outputPath("customer-" + count + ".xlsx");
    await (await xlsxEvent).saveAs(workbookPath);
    const xlsx = unzipSync(await readFile(workbookPath));
    const sheets = Object.keys(xlsx).filter((key) => /^xl\/worksheets\/sheet\d+.xml$/.test(key));
    expect(sheets).toHaveLength(14);
    const expectedPdf: Record<string, string[]> = {};
    const preview = proposal.getByRole("article", { name: "提案書プレビュー" });
    for (const [index, title] of titles.entries()) {
      await preview.getByLabel("表示する帳票").selectOption(title);
      const xml = strFromU8(xlsx["xl/worksheets/sheet" + (index + 1) + ".xml"]);
      expect(xml).not.toMatch(/社内仕入れ価格|社内想定利益|API_SECRET/);
      const expected = await page.evaluate((xml) =>
        [...new DOMParser().parseFromString(xml,"application/xml").querySelectorAll("row")].map((row) =>
          [...row.querySelectorAll("c")].map((cell) => ({
            col: cell.getAttribute("r")!.charCodeAt(0) - 65,
            value: cell.getAttribute("t") === "inlineStr" ? cell.querySelector("t")!.textContent! : Number(cell.querySelector("v")!.textContent),
          }))), xml);
      const table = preview.getByRole("table");
      await expect(preview.getByRole("heading", { name: title, exact: true })).toBeVisible();
      const web = await table.evaluate((element) =>
        [...element.querySelectorAll("tr")].map((row) => [...row.querySelectorAll("td,th")].map((cell) => cell.textContent)));
      expect(web.length, title).toBe(expected.length);
      const incompatible = expected.flatMap((row, r) => [
        ...row.filter(({col,value}) => web[r]?.[col] !== displayReportValue(value)),
        ...web[r].flatMap((value, col) => !row.some((cell) => cell.col === col) && value !== "未確認" ? [{col,value}] : []),
      ]);
      expect(incompatible.slice(0,10), title).toEqual([]);
      const pdfRows = title === "月次収支" || title === "連鎖返済" ? expected.slice(1,13) : expected.slice(1);
      expectedPdf[title] = pdfRows.flatMap((row) => row.filter(({value}) => typeof value === "number").map(({value}) => displayReportValue(value)));
    }
    await preview.getByLabel("表示する帳票").selectOption("");
    for (const sheet of sheets) {
      const content = strFromU8(xlsx[sheet]);
      expect(content).toContain('<pane ySplit="1"');
      expect(content).toContain('<cols>');
      expect(content).toContain('<row r="1">');
      expect(content).not.toContain("<f>");
    }
    const xml = strFromU8(xlsx["xl/worksheets/sheet5.xml"]);
    for (const [index, col] of [..."ABCDEFGHIJKL"].entries()) {
      const value = Number(xml.match(new RegExp('<c r="' + col + (count + 2) + '"><v>([^<]+)</v>'))?.[1]);
      expect(displayReportValue(value), col).toBe(await last.nth(index).textContent());
    }
    const depreciation = strFromU8(xlsx["xl/worksheets/sheet9.xml"]);
    expect(depreciation).toContain('<c r="B5"><v>0</v></c>');
    const tax = strFromU8(xlsx["xl/worksheets/sheet8.xml"]);
    const deltas = Array.from(tax.matchAll(/<c r="G\d+"><v>([^<]+)<\/v>/g), (match) => Number(match[1]));
    expect(deltas.some((value) => value > 0)).toBe(true);
    const pdfEvent = page.waitForEvent("download");
    await proposal.getByRole("button", { name: "提案書PDFダウンロード" }).click();
    const pdfPath = info.outputPath("customer-" + count + ".pdf");
    await (await pdfEvent).saveAs(pdfPath);
    const pdf = await PDFDocument.load(await readFile(pdfPath));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(14);
    const drawn = await page.evaluate(() => (window as unknown as {__pdfNumbers: Record<string,string[]>}).__pdfNumbers);
    for (const title of titles) expect(drawn[title] ?? [], title).toEqual(expectedPdf[title]);
  });
}
