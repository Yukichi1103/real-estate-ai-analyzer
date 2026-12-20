import{test,expect}from"@playwright/test";
test("顧客別総合提案書をPDFと14シートのXLSXで出力する", async ({page}, info) => {
  test.setTimeout(60000);
  await page.goto("./#focus-finance");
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
  }
});
test("公的家賃統計と将来賃料シナリオを確認できる", async ({page}) => {
  await page.goto("./#focus-finance");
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
  await page.goto("./#focus-finance");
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
test("customer investment opens in the published property desk", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByText("顧客別総合投資シミュレーター", { exact: true }).first().click();
  const customer = page.locator("#customer-investment");
  await customer.getByLabel("自己資金", { exact: true }).fill("1000000");
  await customer.getByRole("button", { name: "購入物件を追加" }).click();
  await expect(customer.getByRole("group", { name: "購入物件 2", exact: true })).toBeVisible();
});
test("public customer proposal downloads directly", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByLabel("購入諸費用合計").fill("0");
  await desk.getByRole("button", { name: "融資プランを追加" }).click();
  await desk.getByText("融資プラン 1の条件・年次返済").click();
  await desk.getByLabel("顧客向け帳票に含める").check();
  for (const format of ["PDF", "XLSX"]) {
    const event = page.waitForEvent("download");
    await desk.getByRole("button", { name: `提案書${format}ダウンロード` }).click();
    const download = await event;
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format.toLowerCase()}$`));
  }
});
test("rent roll updates the public finance desk", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "一棟アパート", exact: true }).click();
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByText("一棟アパートのレントロール", { exact: true }).click();
  await desk.getByLabel("レントロール取込").setInputFiles({
    name: "synthetic.csv", mimeType: "text/csv",
    buffer: Buffer.from("部屋番号,間取り,専有面積,現況賃料,共益費,入居状況,契約期間,空室月数,募集賃料\n101,1K,20,50000,2000,入居,,0,"),
  });
  await desk.getByRole("button", { name: "確認済みレントロールを登録" }).click();
  await expect(desk.getByText(/現況年間賃料 624,000円/)).toBeVisible();
});
test("combined financing opens the investment simulator", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByLabel("購入諸費用合計").fill("0");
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
  await desk.getByRole("button", { name: "投資シミュレーターへ反映" }).click();
  await expect(page.locator("#investment-simulator").getByLabel("ローン1借入金額")).toHaveValue("20000000");
  const profit = await desk.getByRole("row", { name: /^税引後投資総利益/ }).locator("td").innerText();
  expect(profit).toMatch(/円$/);
  const shown = await page.locator("#investment-simulator .exitCards > div").filter({ hasText: "税引後総利益" }).locator("b").innerText();
  expect(shown.replace(/[^\d-]/g, "")).toBe(profit.replace(/[^\d-]/g, ""));
});
test("Phase 3 transaction view preserves responsive public UI",async({page})=>{await page.goto("./");await expect(page.getByRole("heading",{name:"地域別・不動産取引価格"})).toBeVisible();await expect(page.getByText("取引価格は未取得です",{exact:true})).toBeVisible();await expect(page.getByText("国土交通省 不動産情報ライブラリ XIT001",{exact:false})).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("Phase 4 shows validated land forecast and keeps sale forecast unavailable",async({page})=>{await page.goto("./");await expect(page.getByRole("heading",{name:"地価予測・下落リスク分析"})).toBeVisible();await expect(page.getByText("物件売却価格予測")).toBeVisible();await expect(page.getByText("予測不能",{exact:true})).toBeVisible();await expect(page.getByText("下落リスクスコア")).toBeVisible();await expect(page.getByText("モデル精度比較（時系列分割）")).toBeVisible();await expect(page.getByText("前年据え置き基準")).toBeVisible();await expect(page.getByText("線形トレンド（統計）")).toBeVisible();await expect(page.getByText("Ridge回帰（機械学習）")).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("Phase 5 manages, ranks and compares properties only in the browser",async({page})=>{await page.goto("./");const portfolio=page.locator("#portfolio");await portfolio.scrollIntoViewIfNeeded();await expect(portfolio.getByRole("heading",{name:"物件管理・一括仕入れ査定"})).toBeVisible();await expect(portfolio.getByText("公開版へ実在顧客・非公開物件情報を入力しないでください。",{exact:false}).first()).toBeVisible();await portfolio.getByRole("button",{name:"匿名デモを追加"}).click();await expect(portfolio.locator('input[value="デモ物件A（架空）"]')).toBeVisible();await expect(portfolio.getByText("公開デモ専用・架空")).toBeVisible();await expect(portfolio.getByText("7,200,000",{exact:false}).first()).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("investment simulation recalculates long-term cash flow",async({page})=>{await page.goto("./#investment-simulator");const sim=page.locator("#investment-simulator");await expect(sim.getByRole("heading",{name:"不動産投資シミュレーション"})).toBeVisible();await expect(sim.getByText("最大50年 長期収支")).toBeVisible();await expect(sim.getByRole("img",{name:"長期収支グラフ"})).toBeVisible();await sim.getByLabel("空室率（%）").fill("100");await expect(sim.locator(".longTable .negative").first()).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
