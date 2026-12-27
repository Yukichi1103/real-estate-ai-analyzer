import { expect, test } from "vitest";
import { candidateValueKey, salesSheetCandidates, sheetBuiltYear, sheetFieldIssue, sheetIdentity, sheetNumber } from "./sales-sheet";

test("出典ページ付きで候補を残し、推定額を除外し、明示された年間費用を月額に換算する", () => {
  const fields = salesSheetCandidates([
    { location: "1 ページ", text: "物件名 | 匿名住戸\n販売価格（万円） | ３，２００\n現況賃料 | 90,000円\n固定資産税（概算） | 48,000円\n修繕積立金 | 年間 24,000円" },
    { location: "2 ページ", text: "現況賃料：85,000円\n専有面積：５０㎡\n管理費：0円", ocr: true, confidence: 93 },
  ]);
  expect(sheetNumber("salePrice", fields.salePrice?.[0].value)).toBe(32_000_000);
  expect(fields.currentRent?.map(({ location }) => location)).toEqual(["1 ページ", "2 ページ"]);
  expect(fields.propertyTax).toBeUndefined();
  expect(sheetNumber("repairReserve", fields.repairReserve?.[0].value)).toBe(2000);
  expect(sheetNumber("exclusiveArea", fields.exclusiveArea?.[0].value)).toBe(50);
  expect(sheetNumber("managementFee", fields.managementFee?.[0].value)).toBe(0);
});

test("検証範囲と単位を示し、異なる表記の同額候補を同一視する", () => {
  expect(candidateValueKey("salePrice", "２４８０万円")).toBe(candidateValueKey("salePrice", "24,800,000円"));
  expect(sheetFieldIssue("builtDate", "令和元年10月", 2026)).toBeUndefined();
  expect(sheetBuiltYear("平成12年4月", 2026)).toBe(2000);
  expect(sheetBuiltYear("平成32年4月", 2026)).toBeNull();
  expect(sheetFieldIssue("builtDate", "2025年18月", 2026)).toContain("年・月");
  expect(sheetFieldIssue("exclusiveArea", "3200㎡")).toContain("確認範囲外");
  expect(sheetFieldIssue("salePrice", "2400ドル")).toContain("単位");
  expect(sheetFieldIssue("address", "レジデンス")).toContain("自治体名");
  const rows = salesSheetCandidates([{ text: "販売価格 | 2400", location: "1 ページ", ocr: true }]);
  expect(rows.salePrice).toBeUndefined();
});

test("万円・円の混在表記と空欄を区別し、重複候補を正規化する", () => {
  expect(sheetNumber("currentRent", "８万５０００円")).toBe(85000);
  expect(sheetNumber("currentRent", "")).toBeNull();
  expect(sheetIdentity({ propertyName: "架空 Ａ", address: "テスト町 １" }))
    .toBe(sheetIdentity({ propertyName: "架空A", address: "テスト町1" }));
});
