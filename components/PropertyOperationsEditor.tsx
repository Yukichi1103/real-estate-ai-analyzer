"use client";

import { useState } from "react";
import { readLocalFile } from "@/lib/browser-file-reader";
import { propertyOperations, type FocusProperty } from "@/lib/property-finance";
import { emptyUnit, parseRentRoll, rentRollHeader, summarizeRentRoll, type RentUnit } from "@/lib/rent-roll";

export default function PropertyOperationsEditor({ property, update }: {
  property: FocusProperty;
  update: (patch: Partial<FocusProperty>) => void;
}) {
  const [draft, setDraft] = useState<RentUnit[] | null>(null);
  const [message, setMessage] = useState("");
  const rows = draft ?? property.rentRoll ?? [];
  const apartment = property.type === "一棟アパート";
  const roll = summarizeRentRoll(property.rentRoll ?? []);
  const ops = propertyOperations(property);
  const costs = property.futureCosts ?? [];
  const yen = (value: number | null) => value == null ? "未確認" : value.toLocaleString("ja-JP") + "円";
  const field = (label: string, value: number | null | undefined, change: (value: number | null) => void) =>
    <label>{label}<input type="number" min="0" step="any" value={value ?? ""} onChange={(e) => {
      const n = e.currentTarget.valueAsNumber;
      change(Number.isFinite(n) && n >= 0 ? n : null);
    }} /></label>;
  const importFile = async (file: File) => {
    try {
      const text = await readLocalFile(file, true);
      setDraft(parseRentRoll(text));
      setMessage("読み取った明細を確認し、登録してください。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "読み取れませんでした。");
    }
  };
  const save = () => {
    const names = rows.map((row) => row.room.normalize("NFKC").trim());
    if (names.includes("") || new Set(names).size !== names.length) {
      setMessage("空欄または重複している部屋番号を修正してください。");
      return;
    }
    update({ rentRoll: rows });
    setDraft(null);
    setMessage("レントロールを登録し、物件評価と融資比較を更新しました。");
  };
  return <div className="customerMatch">
    <h3>物件属性・運営条件</h3>
    <div className="focusForm">
      <label>所在地<input value={property.address} onChange={(e) => update({ address: e.target.value })} /></label>
      <label>築年月<input placeholder="未確認" value={property.builtDate ?? (property.builtYear?.toString() ?? "")} onChange={(e) => update({ builtDate: e.target.value })} /></label>
      <label>構造<input value={property.structure} onChange={(e) => update({ structure: e.target.value })} /></label>
      {field("土地面積（㎡）", property.landArea, (landArea) => update({ landArea }))}
      {field("取得土地価格", property.acquisitionLandPrice, (acquisitionLandPrice) => update({ acquisitionLandPrice }))}
      {field("取得建物価格", property.acquisitionBuildingPrice, (acquisitionBuildingPrice) => update({ acquisitionBuildingPrice }))}
      {apartment ? field("物件全体の満室年間賃料", property.annualFullRent, (annualFullRent) => update({ annualFullRent })) : <>
        {field("募集月額賃料", property.askingRent, (askingRent) => update({ askingRent }))}
        <label>入居状況<select value={property.occupancy} onChange={(e) => update({ occupancy: e.target.value as FocusProperty["occupancy"] })}><option>未確認</option><option>賃貸中</option><option>空室</option></select></label>
        <label>オーナーチェンジ<input type="checkbox" checked={property.ownerChange} onChange={(e) => update({ ownerChange: e.target.checked })} /></label>
      </>}
    </div>
    {apartment && <details><summary>一棟アパートのレントロール</summary>
      <p>CSV・XLSXは次の順の9列を使用します。共益費なしは0円と入力してください。</p>
      <p>{rentRollHeader}</p>
      <label>レントロール取込<input type="file" accept=".csv,.xlsx,.pdf" onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void importFile(file); }} /></label>
      <button onClick={() => setDraft([...rows, { ...emptyUnit }])}>部屋を追加</button>
      {rows.map((row, index) => {
        const change = (patch: Partial<RentUnit>) => setDraft(rows.map((item, i) => i === index ? { ...item, ...patch } : item));
        return <fieldset key={index} className="focusForm"><legend>部屋 {index + 1}</legend>
          <label>部屋番号<input value={row.room} onChange={(e) => change({ room: e.target.value })} /></label>
          <label>間取り<input value={row.layout} onChange={(e) => change({ layout: e.target.value })} /></label>
          {field("専有面積", row.area, (area) => change({ area }))}
          {field("現況賃料", row.rent, (rent) => change({ rent }))}
          {field("共益費", row.fee, (fee) => change({ fee }))}
          <label>入居状況<select value={row.occupied ? "入居" : "空室"} onChange={(e) => change({ occupied: e.target.value === "入居" })}><option>入居</option><option>空室</option></select></label>
          <label>契約期間<input value={row.contract} onChange={(e) => change({ contract: e.target.value })} /></label>
          {field("空室月数", row.vacantMonths, (vacantMonths) => change({ vacantMonths }))}
          {field("募集賃料", row.askingRent, (askingRent) => change({ askingRent }))}
          <button onClick={() => setDraft(rows.filter((_, i) => i !== index))}>この部屋を削除</button>
        </fieldset>;
      })}
      {draft && <><button onClick={save}>確認済みレントロールを登録</button><button onClick={() => { setDraft(null); setMessage(""); }}>変更を取り消す</button></>}
      {message && <p role="status">{message}</p>}
      <p>現況月額 {yen(roll.current)} ／ 満室月額 {yen(roll.full)} ／ 現況年額 {yen(ops.currentAnnual)} ／ 満室年額 {yen(ops.fullAnnual)}</p>
      {roll.units > 0 && <p>入居率 {(roll.occupied / roll.units * 100).toFixed(1)}% ／ 空室率 {((1 - roll.occupied / roll.units) * 100).toFixed(1)}%</p>}
      {((roll.current != null && property.annualCurrentRent != null && roll.current * 12 !== property.annualCurrentRent)
        || (roll.full != null && property.annualFullRent != null && roll.full * 12 !== property.annualFullRent)
        || (roll.units > 0 && property.units != null && roll.units !== property.units))
        && <p role="alert">物件全体の登録値と部屋明細に差があります。融資比較は確認済み部屋明細を使用します。</p>}
    </details>}
    <details><summary>{apartment ? "大規模修繕予定" : "管理費・修繕積立金の増額予定"}</summary>
      <p>{apartment ? "指定年に一度だけ支出します。" : "指定年以降、毎年の運営費に増額分を加えます。年間増額を入力してください。"}</p>
      {costs.map((cost, index) => {
        const change = (patch: Partial<typeof cost>) => update({ futureCosts: costs.map((item, i) => i === index ? { ...item, ...patch } : item) });
        return <fieldset key={index} className="focusForm"><legend>予定 {index + 1}</legend>
          {field("実施年", cost.year, (year) => change({ year: Math.min(50, Math.max(1, Math.floor(year ?? 1))) }))}
          {field("増額・費用（円）", cost.amount, (amount) => change({ amount: amount ?? 0 }))}
          <label>内容<input value={cost.description} onChange={(e) => change({ description: e.target.value })} /></label>
          <button onClick={() => update({ futureCosts: costs.filter((_, i) => i !== index) })}>予定を削除</button>
        </fieldset>;
      })}
      <button onClick={() => update({ futureCosts: [...costs, { year: 1, amount: 0, description: "", recurring: !apartment }] })}>予定を追加</button>
    </details>
  </div>;
}
