import{test,expect}from"@playwright/test";
test("combined financing opens the investment simulator", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name: "匿名架空デモ" }).click();
  await desk.getByLabel("購入諸費用合計").fill("0");
  await desk.getByLabel("年間運営費合計").fill("300000");
  await desk.getByRole("button", { name: "融資プランを追加" }).click();
  await desk.getByText("融資プラン 1の条件・年次返済").click();
  await desk.getByLabel("借入額", { exact: true }).fill("20000000");
  await desk.getByRole("button", { name: "投資シミュレーターへ反映" }).click();
  await expect(page.locator("#investment-simulator").getByLabel("ローン1借入金額")).toHaveValue("20000000");
});
test("Phase 3 transaction view preserves responsive public UI",async({page})=>{await page.goto("./");await expect(page.getByRole("heading",{name:"地域別・不動産取引価格"})).toBeVisible();await expect(page.getByText("取引価格は未取得です",{exact:true})).toBeVisible();await expect(page.getByText("国土交通省 不動産情報ライブラリ XIT001",{exact:false})).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("Phase 4 shows validated land forecast and keeps sale forecast unavailable",async({page})=>{await page.goto("./");await expect(page.getByRole("heading",{name:"地価予測・下落リスク分析"})).toBeVisible();await expect(page.getByText("物件売却価格予測")).toBeVisible();await expect(page.getByText("予測不能",{exact:true})).toBeVisible();await expect(page.getByText("下落リスクスコア")).toBeVisible();await expect(page.getByText("モデル精度比較（時系列分割）")).toBeVisible();await expect(page.getByText("前年据え置き基準")).toBeVisible();await expect(page.getByText("線形トレンド（統計）")).toBeVisible();await expect(page.getByText("Ridge回帰（機械学習）")).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("Phase 5 manages, ranks and compares properties only in the browser",async({page})=>{await page.goto("./");const portfolio=page.locator("#portfolio");await portfolio.scrollIntoViewIfNeeded();await expect(portfolio.getByRole("heading",{name:"物件管理・一括仕入れ査定"})).toBeVisible();await expect(portfolio.getByText("公開版へ実在顧客・非公開物件情報を入力しないでください。",{exact:false}).first()).toBeVisible();await portfolio.getByRole("button",{name:"匿名デモを追加"}).click();await expect(portfolio.locator('input[value="デモ物件A（架空）"]')).toBeVisible();await expect(portfolio.getByText("公開デモ専用・架空")).toBeVisible();await expect(portfolio.getByText("7,200,000",{exact:false}).first()).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
test("investment simulation recalculates long-term cash flow",async({page})=>{await page.goto("./#investment-simulator");const sim=page.locator("#investment-simulator");await expect(sim.getByRole("heading",{name:"不動産投資シミュレーション"})).toBeVisible();await expect(sim.getByText("最大50年 長期収支")).toBeVisible();await expect(sim.getByRole("img",{name:"長期収支グラフ"})).toBeVisible();await sim.getByLabel("空室率（%）").fill("100");await expect(sim.locator(".longTable .negative").first()).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false)});
