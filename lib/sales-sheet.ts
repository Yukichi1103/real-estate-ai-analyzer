import { emptyProperty } from "./property-document";

const aliases = {
  propertyName: "物件名|建物名|マンション名|名称",
  room: "部屋番号|住戸番号|号室",
  address: "所在地|住所",
  nearestStation: "最寄り?駅|交通",
  walkMinutes: "駅徒歩|徒歩",
  salePrice: "販売価格|売買価格|価格|売価",
  currentRent: "現況賃料|現在賃料|月額賃料|賃料",
  askingRent: "募集賃料|想定賃料",
  managementFee: "管理費",
  managementCompany: "管理会社名|管理会社|建物管理会社",
  repairReserve: "修繕積立金",
  exclusiveArea: "専有面積|壁芯面積",
  builtDate: "築年月|建築年月|竣工年月|築年|竣工",
  layout: "間取り",
  structure: "建物構造|構造",
  buildingShare: "建物割合|建物比率",
  landShare: "土地割合|土地比率",
  propertyTax: "固定資産税",
};
export type SheetKey = keyof typeof aliases;
export const sheetKeys = Object.keys(aliases) as SheetKey[];
export type SheetFields = Partial<Record<SheetKey, string>>;
export type SheetRegion = { x: number; y: number; width: number; height: number };
type SourceLine = { text: string; confidence: number; region?: SheetRegion };
export type SheetPage = { text: string; location: string; ocr?: boolean; confidence?: number;
  lines?: SourceLine[]; method?: string; onlyKeys?: SheetKey[] };
export type SheetCandidate = Omit<SheetPage, "text" | "lines" | "onlyKeys"> & { value: string; region?: SheetRegion };

const monetary = new Set<SheetKey>(["salePrice", "currentRent", "askingRent", "managementFee", "repairReserve", "propertyTax"]);
export const cleanSheetValue = (value: string) => value.normalize("NFKC").trim().replace(/^[:\s]+|[\s|]+$/g, "");
export function sheetNumber(key: SheetKey, raw = "") {
  const value = cleanSheetValue(raw).replace(/[,\s]/g, "");
  if (monetary.has(key)) {
    const mixed = value.match(/^(\d+(?:\.\d+)?)万(?:(\d+)円|円)?$/);
    if (mixed) {
      const yen = Number(mixed[1]) * 10000 + Number(mixed[2] ?? 0);
      return Number.isSafeInteger(yen) ? yen : null;
    }
  }
  const unit = monetary.has(key) ? "円" : key === "walkMinutes" ? "分" : key === "exclusiveArea" ? "m2" : "%";
  if (!new RegExp("^\\d+(?:\\.\\d+)?(?:" + unit + ")?$").test(value)) return null;
  const number = Number(value.replace(unit, ""));
  return Number.isFinite(number) && (!monetary.has(key) || Number.isSafeInteger(number)) ? number : null;
}

export function salesSheetCandidates(pages: SheetPage[]) {
  const result: Partial<Record<SheetKey, SheetCandidate[]>> = {};
  const labels = Object.values(aliases).join("|");
  for (const { text, lines, onlyKeys, ...source } of pages) {
    const rows = [...(lines ?? []), ...text.split(/\r?\n/).map((text) => ({text, confidence:source.confidence, region:undefined}))];
    for (const key of onlyKeys ?? sheetKeys) {
      for (const row of rows) {
        const normalized = row.text.normalize("NFKC");
        const line = source.ocr ? normalized.replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[ \t]+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, "") : normalized;
        const boundary = key === "walkMinutes" ? "(?:^|[| 駅])" : "(?:^|[| ])";
        const label = aliases[key];
        const match = line.match(new RegExp(boundary + "(?:" + label + ")(?: *\\(([^)]*)\\))?[ :|]*([^|]+)"));
        if (!match) continue;
        let value = cleanSheetValue(match[2].split(new RegExp(" +(?:" + labels + ")(?=[ :|]|$)"))[0]);
        if (key === "walkMinutes") value = value.match(/^\d+\s*分?/u)?.[0] ?? "";
        if (key === "nearestStation") value = value.replace(/\s*(?:駅徒歩|徒歩)\s*\d.*$/, "");
        if (key === "builtDate") value = value.replace(/\s+/g, "");
        if (key === "exclusiveArea") value = value.replace(/\s+/g,"").replace(/(?:平米|平方メートル)$/,"m2");
        if (monetary.has(key)) {
          const qualifier = match[1] ?? "";
          if (/推定|概算|参考|評価額/.test(line) || (key === "propertyTax" ? /月額/.test(line) : key !== "salePrice" && /年額|年間/.test(line))) continue;
          if (/万円/.test(qualifier) && /^\d[\d.,]*$/.test(value)) value += "万円";
          if (source.ocr && !/(?:円|万)/.test(value + qualifier)) continue;
        }
        if (!value || new RegExp("^(?:" + labels + ")(?:$|[ :])").test(value)) continue;
        if ((monetary.has(key) || ["exclusiveArea", "walkMinutes", "landShare", "buildingShare"].includes(key)) && sheetNumber(key, value) == null) continue;
        const values = result[key] ??= [];
        if (!values.some((candidate) => candidate.value === value && candidate.location === source.location && candidate.method === source.method)) {
          values.push({ ...source, confidence: row.confidence, region: row.region, value });
        }
      }
    }
  }
  return result;
}

export const numericSheetKeys: SheetKey[] = [...monetary, "walkMinutes", "exclusiveArea", "landShare", "buildingShare"];

export function candidateValueKey(key: SheetKey, value: string) {
  return numericSheetKeys.includes(key) ? sheetNumber(key, value) ?? cleanSheetValue(value) : cleanSheetValue(value).replace(/\s+/g, "");
}

export function sheetBuiltYear(raw = "", year = new Date().getFullYear()) {
  const value = cleanSheetValue(raw).replace(/\s+/g, "");
  const date = value.match(/^(?:(\d{4})|(明治|大正|昭和|平成|令和|明|大|昭|平|令)(元|\d{1,2}))(?:(?:年|[./-])(\d{1,2})(?:月)?)?年?$/);
  if (!date) return null;
  const eras: Record<string, [number, number]> = { 明:[1868,45], 大:[1912,15], 昭:[1926,64], 平:[1989,31], 令:[2019,year-2018] };
  const era = date[2] ? eras[date[2][0]] : undefined;
  const eraYear = date[3] === "元" ? 1 : Number(date[3]);
  const month = date[4] ? Number(date[4]) : null;
  const western = date[1] ? Number(date[1]) : era![0] + eraYear - 1;
  if (western < 1868 || western > year || (era && (eraYear < 1 || eraYear > era[1])) || (month != null && (month < 1 || month > 12))) return null;
  return western;
}

export function sheetFieldIssue(key: SheetKey, raw: string, year = new Date().getFullYear()) {
  const value = cleanSheetValue(raw);
  if (!value) return undefined;
  const amount = sheetNumber(key, value);
  if (numericSheetKeys.includes(key) && amount == null) return "数値・単位の表記を確認してください。";
  if (key === "address" && (!/[都道府県市区町村郡]/.test(value) || !/\p{Script=Han}{2}/u.test(value) || !/\d/.test(value))) {
    return "所在地の自治体名・番地を原本で確認してください。";
  }
  if (key === "builtDate") {
    if (sheetBuiltYear(value, year) == null || !/(?:年|[./-])\s*\d{1,2}(?:月)?$/.test(value)) return "築年月の年・月を原本で確認してください。";
  }
  if (key === "exclusiveArea" && amount != null && (amount < 5 || amount > 1000)) return "専有面積が5〜1,000㎡の確認範囲外です。";
  if (key === "salePrice" && amount != null && (amount < 100000 || amount > 10000000000)) return "販売価格の桁と円・万円を確認してください。";
  if (["currentRent", "askingRent", "managementFee", "repairReserve"].includes(key) && amount != null && amount > 10000000) return "月額と年額の区分、金額の桁を確認してください。";
  if (key === "propertyTax" && amount != null && amount > 10000000) return "固定資産税の年額・桁を確認してください。";
  return undefined;
}

export function sheetIdentity(fields: SheetFields) {
  const room = cleanSheetValue(fields.room ?? "").replace(/(?:号室|号)$/, "");
  return [fields.propertyName, fields.address, room].map((value) => cleanSheetValue(value ?? "").replace(/\s/g, "").toLowerCase()).join("|");
}

export function sheetPropertyRecord(fields: SheetFields) {
  return { ...emptyProperty, ...fields };
}
