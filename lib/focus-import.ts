import type { PropertyRecord } from "./property-document";
import { emptyFocusProperty, type FocusType } from "./property-finance";
import { prefectures } from "./prefectures";

function readNumber(raw: string, unit: string, allowMan = false) {
  const value = raw.normalize("NFKC").trim().replaceAll(",", "");
  if (allowMan && /^\d+(?:\.\d+)?万円$/.test(value)) return Number(value.slice(0, -2)) * 10000;
  const digits = value.endsWith(unit) ? value.slice(0, -unit.length).trim() : value;
  return /^\d+(?:\.\d+)?$/.test(digits) && Number.isFinite(Number(digits)) ? Number(digits) : null;
}

export function propertyFromDocument(record: PropertyRecord, type: FocusType) {
  const address = record.address.trim();
  const condo = type === "区分マンション";
  return {
    ...emptyFocusProperty(type),
    id: crypto.randomUUID(),
    name: record.propertyName.trim(),
    address,
    prefecture: prefectures.find((name) => address.startsWith(name)) ?? "",
    station: record.nearestStation,
    walkMinutes: readNumber(record.walkMinutes, "分"),
    askingPrice: readNumber(record.salePrice, "円", true),
    area: readNumber(condo ? record.exclusiveArea : record.buildingArea, "m2"),
    landArea: readNumber(record.landArea, "m2"),
    builtYear: Number(record.builtDate.normalize("NFKC").match(/^\s*(\d{4})(?!\d)/)?.[1]) || null,
    structure: record.structure,
    builtDate: record.builtDate,
    floorPlan: record.layout,
    units: readNumber(record.totalUnits, "戸"),
    managementCompany: record.managementCompany,
    monthlyRent: condo ? readNumber(record.currentRent, "円", true) : null,
    askingRent: condo ? readNumber(record.askingRent, "円", true) : null,
    managementFee: condo ? readNumber(record.managementFee, "円", true) : null,
    repairReserve: condo ? readNumber(record.repairReserve, "円", true) : null,
    source: "担当者確認済み資料",
    acquiredAt: new Date().toISOString(),
  };
}
