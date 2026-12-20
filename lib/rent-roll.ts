export type RentUnit = {
  room: string; layout: string; area: number | null; rent: number | null;
  fee: number | null; occupied: boolean; contract: string; vacantMonths: number | null;
  askingRent: number | null;
};

export type FutureCost = { year: number; amount: number; description: string; recurring: boolean };

export const emptyUnit: RentUnit = {
  room: "", layout: "", area: null, rent: null, fee: null, occupied: false,
  contract: "", vacantMonths: null, askingRent: null,
};

export function summarizeRentRoll(units: RentUnit[]) {
  const occupied = units.filter((unit) => unit.occupied);
  const total = (values: (number | null)[]) =>
    values.some((value) => value == null) ? null : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const current = units.length ? total(occupied.flatMap((unit) => [unit.rent, unit.fee])) : null;
  const full = units.length ? total(units.flatMap((unit) => [
    unit.occupied ? unit.rent : unit.askingRent, unit.fee,
  ])) : null;
  return { current, full, occupied: occupied.length, units: units.length };
}

export const rentRollHeader = "部屋番号,間取り,専有面積,現況賃料,共益費,入居状況,契約期間,空室月数,募集賃料";

export function parseRentRoll(text: string): RentUnit[] {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const cells = (line: string) => line.split(line.includes("|") ? /\s*\|\s*/ : ",").map((v) => v.trim());
  if (cells(lines[0]).join(",") !== rentRollHeader) throw new Error("指定の9列テンプレートを使ってください。");
  const number = (value: string) => {
    if (!value) return null;
    if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) throw new Error("数値欄は半角数字で入力してください。");
    return Number(value);
  };
  const rows = lines.slice(1).filter((line) => line.trim() && cells(line).join(",") !== rentRollHeader).map((line) => {
    const values = cells(line);
    const [room, layout, area, rent, fee, status, contract, vacantMonths, askingRent] = values;
    if (values.length !== 9 || !room || !["入居", "空室"].includes(status)) throw new Error("部屋番号、列数、入居状況を確認してください。");
    return { room, layout, area: number(area), rent: number(rent), fee: number(fee),
      occupied: status === "入居", contract, vacantMonths: number(vacantMonths), askingRent: number(askingRent) };
  });
  if (!rows.length) throw new Error("部屋明細がありません。");
  return rows;
}
