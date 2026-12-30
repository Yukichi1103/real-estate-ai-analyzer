"use client";

import { useState } from "react";
import SalesSheetImport, { salesFieldLabels } from "./SalesSheetImport";
import SalesSheetPreview from "./SalesSheetPreview";
import { type SheetEvidence, type SheetKey, numericSheetKeys, sheetFieldIssue, sheetIdentity, sheetKeys, sheetNumber, type SheetFields } from "@/lib/sales-sheet";
import { readSalesSheet } from "@/lib/sales-sheet-reader";

import SaleTermsEditor from "./SaleTermsEditor";
import type { SaleTerms } from "@/lib/sale-terms";

export type SavedListing = { evidence?:SheetEvidence; terms?: SaleTerms; absent?: SheetKey[]; id: string; fields: SheetFields; file: File; pages: number; managerId: string; registered: string; updated: string };
export type ManagementCompany = { id: string; name: string; phone: string; email: string; address: string; notes: string };
const emptyManager: ManagementCompany = { id:"", name:"", phone:"", email:"", address:"", notes:"" };
const stamp = () => new Date().toISOString();
const companyKey = (name: string) => name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
export const listingLabel = (entry: SavedListing) => [entry.fields.propertyName, entry.fields.room].filter(Boolean).join(" ");

export default function SalesLedger({ entries, setEntries, managers, setManagers, onRegistered, onUpdated, onRemoved, desktop }: {
  entries: SavedListing[]; setEntries: (entries: SavedListing[]) => void;
  managers: ManagementCompany[]; setManagers: (managers: ManagementCompany[]) => void;
  onRegistered?: (entries:SavedListing[])=>void;
  onUpdated?: (entry:SavedListing)=>void;
  onRemoved?: (id:string)=>void;
  desktop?:boolean;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<SavedListing | null>(null);
  const [company, setCompany] = useState(emptyManager);
  const [notice, setNotice] = useState("");
  const [original, setOriginal] = useState(false);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const stored = entries.find((entry) => entry.id === selected);
  const displayed = editing?.id === selected ? editing : stored;
  function select(entry: SavedListing) {
    setSelected(entry.id); setEditing(null); setPage(1); setOriginal(false);
  }
  function saveListing() {
    if (!editing) return;
    const { fields } = editing;
    if (!fields.propertyName?.trim() || !fields.address?.trim()) { setNotice("物件名と所在地を入力してください。"); return; }
    if (numericSheetKeys.some((key) => fields[key]?.trim() && sheetNumber(key, fields[key]) == null)) {
      setNotice("確認済み物件の数値・単位を見直してください。"); return;
    }
    if (entries.some((entry) => entry.id !== editing.id && sheetIdentity(entry.fields) === sheetIdentity(fields))) {
      setNotice("物件名・所在地・部屋番号が重複しています。"); return;
    }
    const evidence:SheetEvidence={};
    if (stored?.file===editing.file) for(const key of sheetKeys) {
      const match=editing.evidence?.[key];
      if(match && match.value===fields[key])evidence[key]=match;
    }
    const updated = { ...editing, evidence, absent:editing.absent?.filter(key=>!fields[key]?.trim()), updated: stamp() };
    setEntries(entries.map((entry) => entry.id === editing.id ? updated : entry));
    onUpdated?.(updated);
    setEditing(null); setNotice("物件と原本を更新しました。");
  }
  function saveCompany() {
    const name = company.name.trim();
    if (!name) { setNotice("管理会社名を入力してください。"); return; }
    if (managers.some((item) => item.id !== company.id && companyKey(item.name) === companyKey(name))) {
      setNotice("同じ管理会社が登録済みです。"); return;
    }
    const next = { ...company, name, id: company.id || crypto.randomUUID() };
    setManagers(company.id ? managers.map((item) => item.id === company.id ? next : item) : [...managers,next]);
    setCompany(next); setNotice("管理会社を保存しました。");
  }
  return <>
    <SalesSheetImport capacity={3} managers={managers} existing={entries.map((entry) => entry.fields)} onApply={() => {}}
      onRegister={(items) => {
        const added = items.map((item) => {
          const now = stamp();
          const managerId = item.managerId ?? managers.find((manager) => companyKey(manager.name) === companyKey(item.fields.managementCompany ?? ""))?.id ?? "";
          return { ...item, id: crypto.randomUUID(), managerId, registered: now, updated: now };
        });
        setEntries([...entries, ...added]);
        if (added[0]) select(added[0]);
        onRegistered?.(added);
      }} />
    <details><summary>販売図面台帳</summary>
      <p>{desktop ? "Windows版では保存操作で架空台帳と原本を端末に記録します。" : "公開版の台帳と原本は開いている画面のメモリーに保持します。再読み込みすると消去されます。"}</p>
      <label>登録済み物件を検索<input value={query} onChange={(e) => setQuery(e.currentTarget.value)} /></label>
      <div className="salesActions">{entries.filter((entry) => companyKey([listingLabel(entry),entry.fields.address,entry.fields.nearestStation].join(" ")).includes(companyKey(query)))
        .map((entry) => <button key={entry.id} type="button" onClick={() => select(entry)}>{listingLabel(entry)} {entry.fields.address}</button>)}</div>
      {displayed && <div>
        <h3>{listingLabel(displayed)}</h3>
        <p>{displayed.fields.address} ／ 原本 {displayed.file.name}</p>
        <p>登録日 {displayed.registered.slice(0,10)} ／ 更新日 {displayed.updated.slice(0,10)}</p>
        <button type="button" onClick={() => setOriginal(!original)}>{original ? "原本を閉じる" : "登録した原本を表示"}</button>
        <button type="button" onClick={() => {
          const url = URL.createObjectURL(displayed.file);
          const link = document.createElement("a");
          link.href = url; link.download = displayed.file.name; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>登録原本を開く・保存</button>
        {original && <SalesSheetPreview file={displayed.file} pages={displayed.pages} page={page} setPage={setPage} />}
        {editing ? <div className="salesGrid">
          {sheetKeys.map((key) => <label key={key}>{salesFieldLabels[key]}
            <input value={editing.fields[key] ?? ""} onChange={(e) => setEditing({ ...editing, fields: { ...editing.fields, [key]: e.currentTarget.value } })} />
            <small>{sheetFieldIssue(key, editing.fields[key] ?? "")}</small></label>)}
          <SaleTermsEditor value={editing.terms ?? {}} change={terms => setEditing({...editing,terms})}/>
          <label>登録済み管理会社<select aria-label="登録済み管理会社" value={editing.managerId} onChange={(e) => setEditing({ ...editing, managerId:e.currentTarget.value })}>
            <option value="">未選択</option>{managers.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select></label>
          <label>原本を差し替え<input type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx" disabled={busy} onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              const parsed = await readSalesSheet(file, setNotice);
              setEditing((old) => old?.id === editing.id ? { ...old, file, pages: new Set(parsed.map((p) => p.location)).size } : old);
              setPage(1);
              setNotice("差し替えた原本と物件情報を照合してから更新してください。");
            } catch { setNotice("差し替えファイルを読み取れませんでした。"); }
            finally { setBusy(false); }
          }} /></label>
          <button type="button" disabled={busy} onClick={saveListing}>照合済みの更新を保存</button>
          <button type="button" disabled={busy} onClick={() => setEditing(null)}>編集を取り消す</button>
        </div> : <div className="salesActions">
          <button type="button" onClick={() => setEditing(displayed)}>登録情報・原本を編集</button>
          <button type="button" onClick={() => {
            if (!window.confirm("台帳からこの物件と原本を削除しますか？選択中の試算からもこの物件を外します。")) return;
            setEntries(entries.filter((entry) => entry.id !== displayed.id)); onRemoved?.(displayed.id); setSelected(""); setNotice("物件と原本を削除しました。");
          }}>物件・原本を削除</button>
        </div>}
        {displayed.evidence && Object.keys(displayed.evidence).length>0 && <details><summary>抽出時の原文と確認値</summary>
          <ul>{sheetKeys.flatMap(key=>{
            const source=displayed.evidence?.[key];
            return source ? [<li key={key}>{salesFieldLabels[key]} ／ {source.location} ／ {source.raw ?? "原文未取得"} → {source.value}</li>] : [];
          })}</ul>
        </details>}
        {!!displayed.absent?.length && <p>原本に記載なし（確認済み） {displayed.absent.map(key=>salesFieldLabels[key]).join("、")}</p>}
        {displayed.fields.managementCompany && <p>図面の管理会社候補 {displayed.fields.managementCompany} {displayed.managerId ? "" :
          <button type="button" onClick={() => setCompany({ ...emptyManager, name: displayed.fields.managementCompany! })}>管理会社名を入力欄へ転記</button>}</p>}
      </div>}
    </details>
    <details><summary>管理会社マスター</summary>
      <label>登録済み管理会社を選択<select value={company.id} onChange={(e) => setCompany(managers.find((item) => item.id === e.currentTarget.value) ?? emptyManager)}>
        <option value="">新規登録</option>{managers.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
      <div className="salesGrid">{([["name","管理会社名"],["phone","電話番号"],["email","メールアドレス"],["address","管理会社の所在地"],["notes","備考"]] as const).map(([key,label]) =>
        <label key={key}>{label}<input value={company[key]} onChange={(e) => setCompany({ ...company,[key]:e.currentTarget.value })} /></label>)}</div>
      <button type="button" onClick={saveCompany}>管理会社を保存</button>
      {company.id && <p>関連物件 {entries.filter((entry) => entry.managerId === company.id).map(listingLabel).join("、") || "なし"}</p>}
    </details>
    {notice && <p role="status">{notice}</p>}
  </>;
}
