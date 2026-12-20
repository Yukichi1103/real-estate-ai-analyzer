import { expect, test } from "@playwright/test";
import {readFile} from "node:fs/promises";
test("顧客別総合提案書をPDFと14シートのXLSXで出力する", async ({page}, info) => {
  test.setTimeout(60000);
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", {name:"匿名架空デモ"}).click();
  await desk.getByText("顧客別総合投資シミュレーター", {exact:true}).first().click();
  const customer = page.locator("#customer-investment");
  await customer.getByLabel("台帳から選択").selectOption({label:"匿名デモレジデンス（架空）（区分マンション）"});
  await customer.getByLabel("購入年月").fill("2027-01");
  await customer.getByLabel("購入諸費用合計").fill("500000");
  await customer.getByLabel("借入額").fill("0");
  await customer.getByText("顧客別総合投資提案書を出力", {exact:true}).click();
  const report = customer.getByRole("region", {name:"顧客別総合投資提案書"});
  await expect(report.getByRole("button", {name:"提案書XLSXダウンロード"})).toBeDisabled();
  await customer.getByLabel("顧客条件と選択した融資条件の記載を確認した").check();
  await report.getByRole("button", {name:"提案書プレビュー"}).click();
  await expect(report.getByRole("cell", {name:"32,500,000", exact:true}).first()).toBeVisible();
  for (const format of ["XLSX", "PDF"]) {
    const pending = page.waitForEvent("download");
    await report.getByRole("button", {name:`提案書${format}ダウンロード`}).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(`顧客別総合投資提案書.${format.toLowerCase()}`);
    const path = info.outputPath(`customer.${format.toLowerCase()}`);
    await download.saveAs(path);
    const bytes = await readFile(path);
    if (format === "XLSX") {
      const parts = unzipSync(bytes);
      expect(Object.keys(parts).filter((key) => key.startsWith("xl/worksheets/"))).toHaveLength(14);
      expect(strFromU8(parts["xl/worksheets/sheet3.xml"])).toContain('<c r="E2"><v>32500000</v></c>');
      expect(strFromU8(parts["xl/workbook.xml"])).not.toContain("社内");
    } else {
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(14);
    }
  }
});
test("公的家賃統計と将来賃料シナリオを確認できる", async ({page}) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", {name:"匿名架空デモ"}).click();
  await desk.getByText("顧客別総合投資シミュレーター", {exact:true}).first().click();
  const customer = page.locator("#customer-investment");
  await customer.getByText("過去30年の家賃動向・類似物件", {exact:true}).click();
  await expect(customer.getByRole("img", {name:"全国民営家賃指数の年平均"})).toBeVisible();
  await expect(customer.getByText("比較対象 0件", {exact:false})).toBeVisible();
  await customer.getByLabel("台帳から選択").selectOption({label:"匿名デモレジデンス（架空）（区分マンション）"});
  await customer.getByLabel("購入年月").fill("2027-01");
  await customer.getByLabel("購入諸費用合計").fill("0");
  await customer.getByLabel("借入額").fill("0");
  await customer.getByText("35年後の家賃シナリオ", {exact:true}).click();
  await customer.getByLabel("シナリオ基準の年間満室賃料").fill("1200000");
  await customer.getByRole("group", {name:"弱気"}).getByLabel("空室率（%）").fill("100");
  await customer.getByLabel("収支へ適用する賃料").selectOption("弱気");
  await expect(customer.getByText(/初年度平均月返済 0円.*初年度税引前CF -252,000円/)).toBeVisible();
});
test("繰り上げ返済戦略を比較できる", async ({page}) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", {name:"匿名架空デモ"}).click();
  await desk.getByText("顧客別総合投資シミュレーター", {exact:true}).first().click();
  const workspace = page.locator("#customer-investment");
  await workspace.getByLabel("台帳から選択").selectOption({label:"匿名デモレジデンス（架空）（区分マンション）"});
  await workspace.getByLabel("購入年月").fill("2027-01");
  await workspace.getByLabel("購入諸費用合計").fill("0");
  await workspace.getByLabel("借入額").fill("1200000");
  await workspace.getByLabel("適用金利（%）").fill("0");
  await workspace.getByLabel("返済期間（年）").fill("2");
  const strategies = workspace.getByRole("region", {name:"繰り上げ返済の戦略比較"});
  await strategies.getByLabel("自動充当割合（%）").fill("100");
  await expect(strategies.getByRole("row", {name:/高金利優先/})).toBeVisible();
  await expect(strategies.getByRole("img", {name:"通常・任意・連鎖の合算残高推移"})).toBeVisible();
  const taxToggle = strategies.getByLabel("概算税負担を確保して返済する");
  await expect(taxToggle).toBeDisabled();
  await workspace.getByLabel("年収", {exact:true}).fill("6000000");
  await workspace.getByLabel("扶養人数", {exact:true}).fill("0");
  await workspace.getByText("税務用の詳細条件", {exact:true}).click();
  await workspace.getByLabel("年間社会保険料").fill("800000");
  await workspace.getByLabel("扶養・配偶者の適用要件と入力した税務条件を確認した").check();
  await workspace.getByText("物件別の税務前提", {exact:true}).click();
  await workspace.getByLabel("建物取得価額（税務）").fill("10000000");
  await workspace.getByLabel("確認済み耐用年数").fill("20");
  await workspace.getByLabel("年間必要経費（利息・償却を除く）").fill("250000");
  await workspace.getByLabel("土地取得借入利息の割合（%）").fill("50");
  await taxToggle.check();
  await expect(strategies.getByRole("row", {name:/^0戸/})).toBeVisible();
  await expect(strategies.getByRole("row", {name:/^1戸/})).toBeVisible();
});
test("顧客別購入計画に台帳物件を引き継ぐ", async ({ page }) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByText("顧客別総合投資シミュレーター", { exact: true }).first().click();
  const customer = page.locator("#customer-investment");
  await customer.getByLabel("台帳から選択").selectOption({ label: "匿名デモレジデンス（架空）（区分マンション）" });
  await customer.getByLabel("購入年月").fill("2027-01");
  await customer.getByLabel("購入諸費用合計").fill("0");
  await customer.getByLabel("借入額").fill("0");
  await expect(customer.getByText(/物件価格 32,000,000円.*必要自己資金 32,000,000円/)).toBeVisible();
  await customer.getByRole("button", { name: "購入物件を追加" }).click();
  await expect(customer.getByRole("group", { name: "購入物件 2", exact: true })).toBeVisible();
});
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";

test("顧客向け投資提案書をPDFとXLSXで生成する", async ({ page }, info) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByLabel("購入諸費用合計").fill("500000");
  await desk.getByRole("button", { name: "融資プランを追加" }).click();
  await desk.getByText("融資プラン 1の条件・年次返済").click();
  await desk.getByLabel("借入額", { exact: true }).fill("20000000");
  await desk.getByLabel("顧客向け帳票に含める").check();
  await desk.getByRole("button", { name: "提案書プレビュー" }).click();
  await expect(desk.getByRole("article", { name: "提案書プレビュー" }).getByRole("cell", { name: "12,500,000" })).toBeVisible();
  const xlsxEvent = page.waitForEvent("download");
  await desk.getByRole("button", { name: "提案書XLSXダウンロード" }).click();
  const xlsx = await xlsxEvent;
  const parts = unzipSync(await readFile((await xlsx.path())!));
  expect(Object.keys(parts).filter((key) => key.startsWith("xl/worksheets/"))).toHaveLength(10);
  expect(strFromU8(parts["xl/worksheets/sheet2.xml"])).toContain("<f>B2+C2-D2</f><v>12500000</v>");
  const pdfEvent = page.waitForEvent("download");
  await desk.getByRole("button", { name: "提案書PDFダウンロード" }).click();
  const pdf = await pdfEvent;
  const filename = info.outputPath("proposal.pdf");
  await pdf.saveAs(filename);
  expect((await PDFDocument.load(await readFile(filename))).getPageCount()).toBeGreaterThan(8);
});
test("レントロール確認後に現況賃料を融資比較へ反映する", async ({ page }) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "一棟アパート", exact: true }).click();
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByText("一棟アパートのレントロール", { exact: true }).click();
  await desk.getByLabel("レントロール取込").setInputFiles({
    name: "synthetic-rent-roll.csv", mimeType: "text/csv",
    buffer: Buffer.from("部屋番号,間取り,専有面積,現況賃料,共益費,入居状況,契約期間,空室月数,募集賃料\n101,1K,20,50000,2000,入居,,0,\n102,1K,20,,2000,空室,,3,60000"),
  });
  await desk.getByRole("button", { name: "確認済みレントロールを登録" }).click();
  await expect(desk.getByText(/現況年間賃料 624,000円/)).toBeVisible();
  await expect(desk.getByRole("alert")).toContainText("物件全体の登録値と部屋明細に差");
});
test("複数借入を投資シミュレーターへ反映する", async ({ page }) => {
  await page.goto("/#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByLabel("購入諸費用合計").fill("500000");
  await desk.getByLabel("年間運営費合計").fill("300000");
  await desk.getByLabel("建物取得価格").fill("16000000");
  await desk.getByLabel("投資前の課税所得").fill("4000000");
  await desk.getByLabel("償却期間（年）").fill("25");
  await desk.getByLabel("売却費用率（%）").fill("4");
  await desk.getByLabel("割引率（%）").fill("3");
  await desk.getByLabel("売却価格の年変動率（%）").fill("-1");
  await desk.getByRole("button", { name: "融資プランを追加" }).click();
  await desk.getByText("融資プラン 1の条件・年次返済").click();
  await desk.getByLabel("借入額", { exact: true }).fill("20000000");
  await desk.getByRole("button", { name: "組み合わせに借入を追加" }).click();
  await desk.getByLabel("借入額", { exact: true }).nth(1).fill("500000");
  await desk.getByRole("button", { name: "投資シミュレーターへ反映" }).click();
  const simulator = page.locator("#investment-simulator");
  await expect(simulator.getByLabel("ローン2借入金額")).toHaveValue("500000");
  await expect(simulator.getByLabel("自己資金", { exact: true })).toHaveValue("12000000");
  const profit = await desk.getByRole("row", { name: /税引後投資総利益/ }).first().locator("td").innerText();
  const displayedProfit = await simulator.locator(".exitCards > div").filter({ hasText: "税引後総利益" }).locator("b").innerText();
  expect(displayedProfit.replace(/[^\d-]/g, "")).toBe(profit.replace(/[^\d-]/g, ""));
});
test("確認済み資料を物件検索へ引き継ぐ", async ({ page }) => {
  await page.goto("/#documents");
  const documents = page.locator("#documents");
  await documents.getByLabel("物件名", { exact: true }).fill("連携テスト物件");
  await documents.getByLabel("販売価格（円）", { exact: true }).fill("3200万円");
  await documents.getByRole("button", { name: "担当者確認済みとして帳票へ反映" }).click();
  await documents.getByRole("button", { name: "区分マンションとして登録" }).click();
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "検索一覧へ登録" }).click();
  await expect(desk.getByLabel("売出価格")).toHaveValue("32000000");
  await expect(desk.getByLabel("成約価格")).toHaveValue("");
});
test("Phase 1の主要機能がPC・モバイルで利用できる", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /仕入れ判断を/ })).toBeVisible();
  await page.getByRole("button", { name: "一括分析" }).click();
  await expect(page.getByText("査定データ不足")).toBeVisible();
  await expect(page.locator(".decisionMetrics").getByText(/￥[0-9,]+\/㎡/)).toBeVisible();
  await expect(page.getByText(/条件を満たす実取引事例/)).toBeVisible();
  await expect(page.getByText(/取得 20\d{2}\/\d{2}\/\d{2}/)).toBeVisible();
  await page.locator("#search").scrollIntoViewIfNeeded();
  await page.getByLabel("住所等").fill("千代田区");
  await page.getByRole("button", { name: "分析する" }).click();
  await expect(page.getByText("公示地価", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "地価推移グラフ" })).toBeVisible();
  await page.getByRole("button", { name: "比較に追加" }).click();
  await expect(page.getByRole("heading", { name: /地域比較/ })).toBeVisible();
  await expect(page.locator("#calculator").getByText("想定利益", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("確認済み物件だけを顧客向け帳票へ反映する", async ({ page }) => {
  await page.goto("/#documents");
  const workspace=page.locator("#documents");
  await workspace.getByLabel("物件名",{exact:true}).fill("匿名テストレジデンス");
  await workspace.getByLabel("販売価格（円）",{exact:true}).fill("50000000");
  await workspace.getByLabel("募集賃料（月額・円）",{exact:true}).fill("200000");
  await workspace.getByLabel("借入金額（円）",{exact:true}).fill("30000000");
  await workspace.getByLabel("借入金利（%）",{exact:true}).fill("1.5");
  await workspace.getByLabel("借入期間（年）",{exact:true}).fill("35");
  await expect(workspace.getByText("抽出内容が未確認")).toBeVisible();
  await workspace.getByRole("button", {name:"担当者確認済みとして帳票へ反映"}).click();
  const proposal=workspace.getByLabel("顧客向け物件提案書");
  await expect(proposal.getByText("匿名テストレジデンス")).toBeVisible();
  await expect(proposal.getByText("4.80%").first()).toBeVisible();
  await expect(proposal.getByText(/社内利益|仕入れ価格/)).toHaveCount(0);
  await expect(workspace.getByRole("button", {name:"XLSXダウンロード"})).toBeEnabled();
  await workspace.getByLabel("ローン1借入金額").fill("30000000");
  await workspace.getByRole("button", {name:"ローンを追加"}).click();
  await workspace.getByLabel("ローン2借入金額").fill("2000000");
  await workspace.getByLabel("ローン2返済方式").selectOption("equalPrincipal");
  await expect(workspace.getByText(/初月返済額合計/)).toBeVisible();
  const downloadPromise=page.waitForEvent("download");
  await workspace.getByRole("button", {name:"XLSXダウンロード"}).click();
  const file=await downloadPromise;
  const path=await file.path();
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  expect(path&&Array.from((await readFile(path)).subarray(0,2))).toEqual([0x50,0x4b]);
  const pdfPromise=page.waitForEvent("download");
  await workspace.getByRole("button", {name:"PDFダウンロード"}).click();
  const pdf=await pdfPromise;
  const pdfPath=await pdf.path();
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  expect(pdfPath&&(await readFile(pdfPath)).subarray(0,4).toString()).toBe("%PDF");
});

test("プレミアムUIが主要6画面幅で横溢れせず操作できる", async ({page},testInfo)=>{
 for(const width of [1920,1440,1280,768,390,375]){
  await page.setViewportSize({width,height:Math.min(1080,Math.max(760,Math.round(width*.68)))});
  await page.goto("/");
  await expect(page.getByText("不動産市場分析・仕入れ業務支援システム",{exact:true})).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(overflow,`${width}px overflow`).toBeLessThanOrEqual(1);
  if(width<=768)await expect(page.getByRole("button",{name:"メニューを開く"})).toBeVisible();
  else await expect(page.getByRole("navigation",{name:"メインナビゲーション"})).toBeVisible();
  if(testInfo.project.name==="desktop")await page.screenshot({path:`test-results/premium-${width}.png`,fullPage:false});
 }
});

test("物件管理で匿名デモを査定し端末内に一時保存できる",async({page})=>{
 await page.goto("/#portfolio");
 const portfolio=page.locator("#portfolio");
 await expect(portfolio.getByRole("heading",{name:"物件管理・一括仕入れ査定"})).toBeVisible();
 await portfolio.getByRole("button",{name:"匿名デモを追加"}).click();
 await expect(portfolio.locator('input[value="デモ物件A（架空）"]')).toBeVisible();
 await expect(portfolio.getByText(/￥7,200,000/).first()).toBeVisible();
 await portfolio.getByRole("button",{name:"一時保存"}).click();
 await expect(portfolio.getByText("このタブのセッションに一時保存しました。外部送信はしていません。")).toBeVisible();
 expect(await page.evaluate(()=>sessionStorage.getItem("rea-portfolio"))).toContain("デモ物件A（架空）");
});

test("投資条件変更で長期収支を再計算しPDFを生成する",async({page})=>{
 await page.goto("/#investment-simulator");
 const sim=page.locator("#investment-simulator");
 await expect(sim.getByRole("heading",{name:"不動産投資シミュレーション"})).toBeVisible();
 await expect(sim.getByText("表面利回り")).toBeVisible();
 await expect(sim.getByRole("img",{name:"長期収支グラフ"})).toBeVisible();
 await sim.getByLabel("空室率（%）").fill("100");
 await expect(sim.locator(".longTable .negative").first()).toBeVisible();
 await sim.getByRole("button",{name:"ローンを追加"}).click();
 await sim.getByLabel("ローン2返済方式").selectOption("equalPrincipal");
 const pdfPromise=page.waitForEvent("download");
 await sim.getByRole("button",{name:"PDF直接ダウンロード"}).click();
 const pdf=await pdfPromise,path=await pdf.path();
 expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
 expect(path&&(await readFile(path)).subarray(0,4).toString()).toBe("%PDF");
});

test("区分と一棟を分離し融資条件未登録を推測しない",async({page})=>{
 await page.goto("/#focus-finance");
 const desk=page.locator("#focus-finance");
 await expect(desk.getByRole("heading",{name:"区分マンション・一棟アパート検索／融資比較"})).toBeVisible();
 await desk.getByRole("button",{name:"匿名架空デモ"}).click();
 await expect(desk.getByRole("button", { name: /匿名デモレジデンス（架空）/ })).toBeVisible();
 await expect(desk.getByText("融資条件は未登録です。",{exact:false})).toBeVisible();
 await desk.getByRole("button",{name:"ローン商品を追加"}).click();
 await desk.getByLabel("金融機関名 1").fill("確認用金融機関");
 await desk.getByLabel("適用金利 1").fill("0");
 await expect(desk.getByText("判定不能")).toBeVisible();
 await desk.getByRole("button",{name:"一棟アパート"}).click();
 await expect(desk.getByText("登録物件がありません。",{exact:false})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
