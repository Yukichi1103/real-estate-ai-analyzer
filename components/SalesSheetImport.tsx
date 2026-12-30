"use client";

import { useState } from "react";
import { propertyLabels } from "@/lib/property-document";
import { readSalesSheet } from "@/lib/sales-sheet-reader";
import { candidateValueKey, numericSheetKeys, salesSheetCandidates, sheetFieldIssue, sheetIdentity, sheetKeys, sheetNumber, type SheetFields, type SheetEvidence, type SheetKey, type SheetRegion } from "@/lib/sales-sheet";
import SalesSheetPreview from "./SalesSheetPreview";

import SaleTermsEditor from "./SaleTermsEditor";
import type { SaleTerms } from "@/lib/sale-terms";

const important = new Set<SheetKey>(["salePrice","currentRent","askingRent","managementFee","repairReserve","propertyTax","propertyTaxCombined","annualTaxUnspecified","exclusiveArea","wallArea","insideArea"]);

type Draft = {
  terms?: SaleTerms; managerId?: string; absent?: SheetKey[]; unresolvedOnly?: boolean;
  name: string; fields: SheetFields; candidates: ReturnType<typeof salesSheetCandidates>;
  approved: boolean; error?: string; unreadable?: boolean;
  file: File; pages: number; page: number; reviewed: Partial<Record<SheetKey, boolean>>;
  region?: SheetRegion; showOriginal?: boolean;
};
function requiresSeparateReview(draft: Draft, key: SheetKey) {
  if (!important.has(key) || !draft.fields[key]?.trim()) return false;
  const matching=(draft.candidates[key] ?? []).filter(candidate=>
    candidateValueKey(key,candidate.value)===candidateValueKey(key,draft.fields[key]!));
  return matching.length>0 && matching.every(candidate=>candidate.ocr && (candidate.confidence ?? 0)<60);
}

export const salesFieldLabels = { ...propertyLabels, room: "部屋番号", landShare: "土地割合（%）", buildingShare: "建物割合（%）", wallArea:"壁芯面積", insideArea:"内法面積", builtAge:"資料記載の築年数", propertyTaxCombined:"固定資産税・都市計画税合計（年額・円）", annualTaxUnspecified:"内訳未確認の年税額（円）" };
const labels = salesFieldLabels;

export default function SalesSheetImport({ capacity, existing, onApply, onRegister, managers = [] }: {
  capacity: number; existing: SheetFields[]; onApply: (fields: SheetFields[]) => void;
  managers?: { id:string; name:string }[];
  onRegister?: (items: { fields: SheetFields; file: File; pages: number; terms?: SaleTerms; managerId?: string; absent?: SheetKey[]; evidence?: SheetEvidence }[]) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = drafts.filter((draft) => !draft.unreadable && (draft.approved || (draft.reviewed.propertyName && draft.reviewed.address)));
  const update = (index: number, patch: Partial<Draft>) => setDrafts((old) => old.map((draft, i) => i === index ? { ...draft, ...patch } : draft));
  const ingest = async (list: File[]) => {
    if (!list.length || busy) return;
    if (list.length + drafts.length > 3 || list.length > capacity) {
      setMessage("取り込みは1物件1ファイル、空いている物件枠までです。");
      return;
    }
    setBusy(true);
    const results: Draft[] = [];
    for (const file of list) {
      try {
        setMessage(file.name + " を端末内で読み取っています。");
        const pages = await readSalesSheet(file, setMessage);
        const candidates = salesSheetCandidates(pages);
        const fields: SheetFields = {};
        const ambiguous = (["propertyName", "address", "room"] as const).some((key) =>
          new Set((candidates[key] ?? []).filter((value) => !value.ocr).map(({ value }) => value)).size > 1);
        for (const key of sheetKeys) {
          const all = candidates[key] ?? [];
          const embedded = all.filter(candidate=>!candidate.ocr);
          const values = embedded.length ? embedded : all;
          if (!ambiguous && new Set(values.map((candidate) => candidateValueKey(key, candidate.value))).size === 1) fields[key] = values[0].value;
        }
        results.push({ name: file.name, file, page: 1, pages: new Set(pages.map(({location}) => location)).size,
          fields, candidates, approved: false, reviewed: {},
          error: ambiguous ? "複数の物件名・所在地・部屋番号候補があります。単一物件のファイルに分けるか、原本から該当物件の値のみ入力してください。" : undefined });
      } catch {
        results.push({ name: file.name, file, page: 1, pages: 1, fields: {}, candidates: {}, approved: false, reviewed: {},
          unreadable:true,error: "読み取れませんでした。形式・容量（20 MB）・PDFページ数（12ページ）を確認するか、原本を見て入力してください。" });
      }
    }
    setDrafts((old) => [...old, ...results]);
    setMessage("原本と照合し、入力した項目を承認してください。");
    setBusy(false);
  };
  const apply = () => {
    const known = new Set(existing.map(sheetIdentity).filter((key) => key !== "||"));
    if (!selected.length || selected.length > capacity) return;
    const reviewedFields: SheetFields[] = [];
    for (const draft of selected) {
      const fields: SheetFields = Object.fromEntries(sheetKeys.filter((key) => draft.reviewed[key]).map((key) => [key, draft.fields[key]]));
      if (!fields.propertyName?.trim() || !fields.address?.trim()) {
        setMessage("重複確認のため、物件名と所在地を入力してください。区分は部屋番号まで含めてください。");
        return;
      }
      if (numericSheetKeys.some((key) => fields[key]?.trim() && sheetNumber(key, fields[key]) == null)) {
        setMessage("数値の単位と内容を確認してください。未確認の項目は空欄にしてください。");
        return;
      }
      const flagged=numericSheetKeys.filter(key=>draft.fields[key]?.trim() && (sheetFieldIssue(key,draft.fields[key]!) || requiresSeparateReview(draft,key)) && !draft.reviewed[key]);
      if (flagged.length) {
        setMessage("警告のある数値は原本と個別に照合してください。"+flagged.map(key=>labels[key]).join("、"));
        return;
      }
      const building = sheetNumber("buildingShare", fields.buildingShare);
      const land = sheetNumber("landShare", fields.landShare);
      if ((building ?? 0) > 100 || (land ?? 0) > 100 || (building != null && land != null && Math.abs(building + land - 100) > .0001)) {
        setMessage("土地・建物割合を確認してください。両方を入力する場合、合計は100%です。");
        return;
      }
      const key = sheetIdentity(fields);
      if (known.has(key)) {
        setMessage("物件名・所在地・部屋番号が一致する物件があります。重複する資料を除外してください。");
        return;
      }
      known.add(key);
      reviewedFields.push(fields);
    }
    if (onRegister) onRegister(selected.map(({ file, pages, terms, managerId, absent, candidates }, index) => {
      const fields=reviewedFields[index];
      const evidence:SheetEvidence={};
      for(const key of sheetKeys) {
        const value=fields[key];
        if(!value)continue;
        const matching=candidates[key]?.filter(c=>candidateValueKey(key,c.value)===candidateValueKey(key,value));
        const source=matching?.find(c=>!c.ocr) ?? matching?.find(c=>c.region) ?? matching?.[0];
        if(source) evidence[key]={value,raw:source.raw?.slice(0,1400),location:source.location,region:source.region};
      }
      return {file,pages,terms,managerId,absent,fields,evidence};
    }));
    else onApply(reviewedFields);
    setDrafts((old) => old.filter((draft) => !selected.includes(draft)));
    setMessage(selected.length + (onRegister ? "件を販売図面台帳に登録しました。" : "件を購入物件に反映しました。"));
  };
  return <details><summary>販売図面から購入物件を追加</summary>
    <p>PDF・JPEG・PNG・XLSXを最大3件。物件ごとにファイルを分けてください。資料はこの端末の画面内で処理します。</p>
    <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault(); void ingest(Array.from(event.dataTransfer.files));
    }}>
      <label>販売図面ファイル<input type="file" accept=".pdf,.jpeg,.jpg,.png,.xlsx" multiple disabled={busy || !capacity}
        onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void ingest(files); }} /></label>
    </div>
    <p role="status" aria-live="polite">{message}</p>
    {drafts.map((draft, index) => <details key={index} open={!draft.approved}><summary>{draft.name} ／ {draft.approved ? "承認済み" : "要確認"}</summary>
      {draft.error && <p>{draft.error}</p>}
      <button type="button" onClick={() => update(index, { showOriginal: !draft.showOriginal })}>{draft.showOriginal ? "原本を閉じる" : "抽出結果と原本を並べる"}</button>
      <div className={draft.showOriginal ? "salesReviewGrid" : undefined}>
      {draft.showOriginal && <SalesSheetPreview file={draft.file} page={draft.page} pages={draft.pages} region={draft.region}
        setPage={(page) => update(index, { page, region: undefined })} />}
      <div className="focusForm"><label><input type="checkbox" checked={!!draft.unresolvedOnly}
        onChange={e=>update(index,{unresolvedOnly:e.currentTarget.checked})}/>未入力・確認待ちだけ表示</label>
      {sheetKeys.filter(key=>!draft.unresolvedOnly || (!draft.reviewed[key] && !draft.absent?.includes(key))).map((key) => {
        const candidates = draft.candidates[key] ?? [];
        const issue = sheetFieldIssue(key, draft.fields[key] ?? "") ?? (requiresSeparateReview(draft,key) ? "OCR行の認識スコアが低いため、原本と個別に照合してください。" : undefined);
        const absent=draft.absent?.includes(key);
        const status=absent ? "資料に記載なし（確認済み）" : draft.reviewed[key] ? "確認済み"
          : draft.fields[key] && !issue && candidates.length ? "抽出済み" : candidates.length || draft.fields[key] ? "要確認" : "未抽出";
        return <div key={key} className="salesField"><p>{status}</p><label>{labels[key]}
          <input value={draft.fields[key] ?? ""} onChange={(event) => update(index, {
            fields: { ...draft.fields, [key]: event.currentTarget.value }, absent:draft.absent?.filter(k=>k!==key), approved: false, reviewed: { ...draft.reviewed, [key]: false },
          })} /></label>
          {issue && <small className="salesIssue">{issue}</small>}
          {candidates.length ? <ul>{candidates.map((candidate, n) => <li key={n}><button type="button" onClick={() => update(index, {
            fields: { ...draft.fields, [key]: candidate.value }, absent:draft.absent?.filter(k=>k!==key), approved: false, reviewed: { ...draft.reviewed, [key]: false },
            page: Number(candidate.location.match(/^\d+/)?.[0] ?? 1), region: candidate.region, showOriginal: true,
          })} title={candidate.raw}>{candidate.location} {candidate.ocr ? `OCR（${candidate.method}・行スコア ${candidate.confidence ?? "未取得"}）` : "資料記載候補"} {candidate.value}</button></li>)}</ul> :
            <small>資料から未抽出</small>}
          <label><input type="checkbox" aria-label={labels[key] + "を確認"} disabled={!draft.fields[key]?.trim()} checked={!!draft.reviewed[key]}
            onChange={(event) => update(index, { approved: false, reviewed: { ...draft.reviewed, [key]: event.currentTarget.checked } })} />{draft.reviewed[key] ? "確認済み" : "原本と照合する"}</label>
          {!draft.fields[key]?.trim() && <label><input type="checkbox" checked={!!absent}
            aria-label={labels[key]+"は資料に記載なし"} onChange={e=>update(index,{absent:e.currentTarget.checked
              ? [...(draft.absent ?? []),key] : draft.absent?.filter(k=>k!==key)})}/>資料に記載なし</label>}
        </div>;
      })}</div></div>
      {onRegister && <>
        {sheetNumber("salePrice",draft.fields.salePrice)!=null && <button type="button" onClick={()=>update(index,{
          terms:{...draft.terms,price:sheetNumber("salePrice",draft.fields.salePrice) ?? undefined},
        })}>図面記載価格を売値へ転記</button>}
        <SaleTermsEditor value={draft.terms ?? {}} change={terms => update(index,{terms})}/>
        <label>登録する管理会社<select value={draft.managerId ?? ""} onChange={e => update(index,{managerId:e.currentTarget.value || undefined})}>
          <option value="">資料記載の会社名と照合</option>{managers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label></>}
      <p>OCRの行スコアはエンジンの認識指標です。候補の正答確率を表しません。候補ボタンで原本のページを開き、位置を保持できた行を強調します。</p>
      <label><input type="checkbox" checked={draft.approved} disabled={busy || draft.unreadable}
        onChange={(event) => update(index, { approved: event.currentTarget.checked, reviewed: event.currentTarget.checked ?
          Object.fromEntries(sheetKeys.filter(key => draft.fields[key]?.trim() && (draft.reviewed[key] || (!requiresSeparateReview(draft,key) && (!numericSheetKeys.includes(key) || !sheetFieldIssue(key,draft.fields[key]!))))).map(key => [key, true])) : {} })} />原本と照合し、入力した項目を承認する</label>
      <button type="button" disabled={busy} onClick={() => setDrafts((old) => old.filter((_, i) => i !== index))}>この資料を除外</button>
    </details>)}
    <button type="button" disabled={busy || !selected.length || capacity < selected.length} onClick={apply}>{onRegister ? "承認済み物件を台帳へ登録" : "承認済み物件を反映"}</button>
  </details>;
}
