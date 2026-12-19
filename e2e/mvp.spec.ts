import { expect, test } from "@playwright/test";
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
  await workspace.getByLabel("物件名").fill("匿名テストレジデンス");
  await workspace.getByLabel("販売価格（円）").fill("50000000");
  await workspace.getByLabel("募集賃料（月額・円）").fill("200000");
  await workspace.getByLabel("借入金額（円）").fill("30000000");
  await workspace.getByLabel("借入金利（%）").fill("1.5");
  await workspace.getByLabel("借入期間（年）").fill("35");
  await expect(workspace.getByText("抽出内容が未確認")).toBeVisible();
  await workspace.getByRole("button", {name:"担当者確認済みとして帳票へ反映"}).click();
  const proposal=workspace.getByLabel("顧客向け物件提案書");
  await expect(proposal.getByText("匿名テストレジデンス")).toBeVisible();
  await expect(proposal.getByText("4.80%").first()).toBeVisible();
  await expect(proposal.getByText(/社内利益|仕入れ価格/)).toHaveCount(0);
  await expect(workspace.getByRole("button", {name:"Excel出力"})).toBeEnabled();
});
