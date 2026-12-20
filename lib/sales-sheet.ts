import { emptyProperty } from "./property-document";

const aliases = {
  propertyName: "物件名|建物名|マンション名|名称",
  address: "所在地|住所",
  nearestStation: "最寄り?駅|交通",
  walkMinutes: "駅徒歩|徒歩",
  salePrice: "販売価格|売買価格|価格|売価",
  currentRent: "現況賃料|現在賃料|月額賃料|賃料",
  askingRent: "募集賃料|想定賃料",
  managementFee: "管理費",
  repairReserve: "修繕積立金",
  exclusiveArea: "専有面積",
  builtDate: "築年月|築年|竣工",
  layout: "間取り",
  structure: "建物構造|構造",
  buildingShare: "建物割合|建物比率",
  landShare: "土地割合|土地比率",
  propertyTax: "固定資産税",
};
export type SheetKey = keyof typeof aliases;
export const sheetKeys = Object.keys(aliases) as SheetKey[];
export type SheetFields = Partial<Record<SheetKey, string>>;
export type SheetPage = { text: string; location: string; ocr?: boolean; confidence?: number };
export type SheetCandidate = Omit<SheetPage, "text"> & { value: string };

const monetary = new Set<SheetKey>(["salePrice", "currentRent", "askingRent", "managementFee", "repairReserve", "propertyTax"]);
export const cleanSheetValue = (value: string) => value.normalize("NFKC").trim().replace(/^[:\s]+|[\s|]+$/g, "");
export function sheetNumber(key: SheetKey, raw = "") {
  const value = cleanSheetValue(raw).replace(/[,\s]/g, "");
  if (monetary.has(key)) {
    const mixed = value.match(/^(\d+(?:\.\d+)?)万(?:(\d+)円|円)?$/);
    if (mixed) return Number(mixed[1]) * 10000 + Number(mixed[2] ?? 0);
  }
  const unit = monetary.has(key) ? "円" : key === "walkMinutes" ? "分" : key === "exclusiveArea" ? "m2" : "%";
  if (!new RegExp("^\\d+(?:\\.\\d+)?(?:" + unit + ")?$").test(value)) return null;
  const number = Number(value.replace(unit, ""));
  return Number.isFinite(number) ? number : null;
}

export function salesSheetCandidates(pages: SheetPage[]) {
  const result: Partial<Record<SheetKey, SheetCandidate[]>> = {};
  const labels = Object.values(aliases).join("|");
  for (const { text, ...source } of pages) {
    const lines = text.normalize("NFKC").split(/\r?\n/).map((line) => source.ocr ? line.replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, "") : line);
    for (const key of sheetKeys) {
      for (const line of lines) {
        const boundary = key === "walkMinutes" ? "(?:^|[| 駅])" : "(?:^|[| ])";
        const match = line.match(new RegExp(boundary + "(?:" + aliases[key] + ")(?: *\\(([^)]*)\\))?[ :|]*([^|]+)"));
        if (!match) continue;
        let value = cleanSheetValue(match[2].split(new RegExp(" +(?:" + labels + ")(?=[ :|]|$)"))[0]);
        if (key === "walkMinutes") value = value.match(/^\d+\s*分?/u)?.[0] ?? "";
        if (key === "nearestStation") value = value.replace(/\s*(?:駅徒歩|徒歩)\s*\d.*$/, "");
        if (monetary.has(key)) {
          const qualifier = match[1] ?? "";
          if (/推定|概算|参考|評価額/.test(line) || (key === "propertyTax" ? /月額/.test(line) : key !== "salePrice" && /年額|年間/.test(line))) continue;
          if (/万円/.test(qualifier) && /^\d[\d.,]*$/.test(value)) value += "万円";
        }
        if (!value || new RegExp("^(?:" + labels + ")(?:$|[ :])").test(value)) continue;
        if ((monetary.has(key) || ["exclusiveArea", "walkMinutes", "landShare", "buildingShare"].includes(key)) && sheetNumber(key, value) == null) continue;
        const values = result[key] ??= [];
        if (!values.some((candidate) => candidate.value === value && candidate.location === source.location)) values.push({ ...source, value });
      }
    }
  }
  return result;
}

export function sheetIdentity(fields: SheetFields) {
  return [fields.propertyName, fields.address].map((value) => cleanSheetValue(value ?? "").replace(/\s/g, "").toLowerCase()).join("|");
}

export function sheetPropertyRecord(fields: SheetFields) {
  return { ...emptyProperty, ...fields };
}
