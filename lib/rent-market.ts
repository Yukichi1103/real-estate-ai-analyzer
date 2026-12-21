export const privateRentIndex = [
  [1996,105.6],[1997,106.4],[1998,106.9],[1999,106.8],[2000,106.6],[2001,106.4],[2002,106.1],[2003,105.9],
  [2004,105.4],[2005,105],[2006,104.8],[2007,104.6],[2008,104.4],[2009,103.9],[2010,103.2],[2011,102.8],
  [2012,102.3],[2013,101.7],[2014,101.2],[2015,100.9],[2016,100.5],[2017,100.2],[2018,100],[2019,100],
  [2020,100],[2021,99.9],[2022,99.9],[2023,100],[2024,100.3],[2025,100.7],
] as const;
export const housingRent = [[1998,49257],[2003,51064],[2008,53565],[2013,54052],[2018,55695],[2023,59656]] as const;

export type RentAssumption = { grossAnnual: number; change: number; vacancy: number; year35Monthly?:number };
export type RentScenario = "強気" | "中立" | "弱気";
export const scenarioNames: RentScenario[] = ["強気", "中立", "弱気"];
export const exampleChanges: Record<RentScenario, number> = { 強気: .5, 中立: 0, 弱気: -1 };

export function monthlyRent(annual: number, elapsed: number, assumption?: RentAssumption) {
  if (!assumption) return annual / 12;
  if (elapsed >= 420 && assumption.year35Monthly != null) return assumption.year35Monthly * (1 - assumption.vacancy / 100);
  return assumption.grossAnnual / 12 * (1 + assumption.change / 100) ** Math.floor(elapsed / 12) * (1 - assumption.vacancy / 100);
}

export type RentalObservation = {
  area: string; station: string; walk: number; layout: string; sqm: number; age: number; structure: string;
  month: string; rent: number; kind: "募集" | "成約"; source: string;
  lat?:number; lon?:number;
};
export type RentalTarget = Pick<RentalObservation, "area" | "station" | "walk" | "layout" | "sqm" | "age" | "structure">;
export const similarityLevels = ["同地域・同駅・同間取り・同構造、徒歩±3分、面積±15%、築年±5年",
  "同地域・同駅・同間取り、徒歩±6分、面積±30%、築年±10年",
  "同地域、面積±40%、築年±15年"] as const;

export function parseObservations(input: string): RentalObservation[] {
  const value: unknown = JSON.parse(input);
  if (!Array.isArray(value) || value.length > 10000) throw new Error("JSON配列を指定してください（上限10,000件）。");
  const stringKeys = ["area", "station", "layout", "structure", "source"] as const;
  return value.map((row: RentalObservation, index) => {
    const valid = row && stringKeys.every((key) => typeof row[key] === "string" && row[key].trim()) &&
      [row.walk, row.sqm, row.age, row.rent].every((number) => typeof number === "number" && Number.isFinite(number) && number >= 0) &&
      row.sqm > 0 && row.rent > 0 && typeof row.month === "string" && /^(19\d{2}|20\d{2})-(0[1-9]|1[0-2])$/.test(row.month) &&
      (row.kind === "募集" || row.kind === "成約") &&
      ((row.lat == null && row.lon == null) || (typeof row.lat === "number" && typeof row.lon === "number" &&
        Math.abs(row.lat)<=90 && Math.abs(row.lon)<=180));
    if (!valid) throw new Error(`${index + 1}件目の必須属性が欠けているか、形式が無効です。`);
    return row;
  });
}

export function comparableRents(records: RentalObservation[], target: RentalTarget, level: number, from = "1996-01", to = "2026-12") {
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();
  if (!target.area || target.sqm <= 0 || target.age < 0 ||
      (level < 2 && (!target.station || !target.layout || target.walk < 0)) || (level === 0 && !target.structure)) return [];
  return records.filter((row) => row.month >= from && row.month <= to &&
    normalize(row.area) === normalize(target.area) && Math.abs(row.sqm - target.sqm) <= target.sqm * [.15, .30, .40][level] &&
    Math.abs(row.age - target.age) <= [5, 10, 15][level] &&
    (level === 2 || (normalize(row.station) === normalize(target.station) && normalize(row.layout) === normalize(target.layout) &&
      Math.abs(row.walk - target.walk) <= (level === 0 ? 3 : 6))) &&
    (level > 0 || normalize(row.structure) === normalize(target.structure)));
}

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}
