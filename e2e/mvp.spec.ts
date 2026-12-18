import { expect, test } from "@playwright/test";
test("Phase 1の主要機能がPC・モバイルで利用できる", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /仕入れ判断を/ })).toBeVisible();
  await page.getByRole("button", { name: "一括分析" }).click();
  await expect(page.getByText("査定データ不足")).toBeVisible();
  await expect(page.getByText(/条件を満たす実取引事例/)).toBeVisible();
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
