import { expect, test } from "@playwright/test";

test("融資商品の未確認・期限切れを表示し、営業工程の実測を端末内で比較できる", async ({ page }) => {
  await page.goto("./#focus-finance");
  const desk = page.locator("#focus-finance");
  await desk.getByRole("button", { name:"ローン商品を追加" }).click();
  await expect(desk.getByText(/要入力・確認:.*再確認期限/).first()).toBeVisible();
  await desk.getByLabel("金融機関名 1").fill("架空銀行");
  await desk.getByLabel("ローン商品名 1").fill("期限試験");
  await desk.getByLabel("適用金利 1").fill("1.2");
  await desk.getByPlaceholder("最長年数").fill("35");
  await desk.getByPlaceholder("情報出典").fill("架空検証用");
  await desk.getByLabel("条件確認日 1").fill("2000-01-01");
  await desk.getByLabel("再確認期限").fill("2001-01-01");
  await desk.getByLabel("借入時の下限年齢").fill("20");
  await desk.getByLabel("完済時の上限年齢").fill("80");
  await expect(desk.getByText(/再確認期限切れ/).first()).toBeVisible();
  await desk.getByText("顧客別総合投資シミュレーター",{exact:true}).first().click();
  const customer = page.locator("#customer-investment");
  await expect(customer.getByLabel("金融機関・商品").locator("option")).toHaveCount(1);
  await customer.getByText("提案作業を計測",{exact:true}).click();
  await customer.getByLabel("物件情報入力の従来実測秒").fill("90");
  await customer.getByRole("button", {name:"計測 物件情報入力",exact:true}).click();
  await customer.getByRole("button", {name:"停止 物件情報入力",exact:true}).click();
  await customer.getByRole("button", {name:"提案書作成完了",exact:true}).click();
  await expect(customer.getByRole("status").filter({hasText:"全体の実測"})).toContainText("5分以内");
  await expect(customer.getByRole("row", {name:/物件情報入力/})).toContainText("%");
});
