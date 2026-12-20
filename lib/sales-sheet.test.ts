import { expect, test } from "vitest";
import { salesSheetCandidates, sheetIdentity, sheetNumber } from "./sales-sheet";

test("出典ページ付きで候補を残し、推定額・期間の異なる金額を入力候補にしない", () => {
  const fields = salesSheetCandidates([
    { location: "1 ページ", text: "物件名 | 匿名住戸\n販売価格（万円） | ３，２００\n現況賃料 | 90,000円\n固定資産税（概算） | 48,000円\n修繕積立金 | 年間 24,000円" },
    { location: "2 ページ", text: "現況賃料：85,000円\n専有面積：５０㎡\n管理費：0円", ocr: true, confidence: 93 },
  ]);
  expect(sheetNumber("salePrice", fields.salePrice?.[0].value)).toBe(32_000_000);
  expect(fields.currentRent?.map(({ location }) => location)).toEqual(["1 ページ", "2 ページ"]);
  expect(fields.propertyTax).toBeUndefined();
  expect(fields.repairReserve).toBeUndefined();
  expect(sheetNumber("exclusiveArea", fields.exclusiveArea?.[0].value)).toBe(50);
  expect(sheetNumber("managementFee", fields.managementFee?.[0].value)).toBe(0);
});

test("万円・円の混在表記と空欄を区別し、重複候補を正規化する", () => {
  expect(sheetNumber("currentRent", "８万５０００円")).toBe(85000);
  expect(sheetNumber("currentRent", "")).toBeNull();
  expect(sheetIdentity({ propertyName: "架空 Ａ", address: "テスト町 １" }))
    .toBe(sheetIdentity({ propertyName: "架空A", address: "テスト町1" }));
});
