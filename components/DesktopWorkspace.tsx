"use client";

import { useEffect, useState } from "react";
import { deleteDemo, isTauri, loadDemo, packDemo, restoreDemo, saveDemo, saveDesktopFile, unpackDemo, type StoredRent } from "@/lib/desktop";
import type { SavedListing, ManagementCompany } from "./SalesLedger";

type Props={
  listings:SavedListing[];
  managers:ManagementCompany[];
  rent:StoredRent|null;
  onRestore:(listings:SavedListing[],managers:ManagementCompany[],rent:StoredRent|null)=>void;
};
export default function DesktopWorkspace({listings,managers,rent,onRestore}:Props) {
  const [desktop,setDesktop]=useState(false);
  const [agreed,setAgreed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>setDesktop(isTauri()),[]);
  if(!desktop) return null;
  async function perform(action:()=>Promise<void>) {
    if(!agreed || busy)return;
    setBusy(true);setMessage("");
    try{await action();}
    catch(error){setMessage(typeof error==="string"?error:error instanceof Error?error.message:"ローカル操作に失敗しました。");}
    finally{setBusy(false);}
  }
  const snapshot=()=>packDemo(listings,managers,rent);
  function restore(raw:string){
    const data=unpackDemo(raw);
    onRestore(data.listings,data.managers,data.rent);
  }
  return <details><summary>Windows版の架空台帳・バックアップ</summary>
    <p>保存対象は架空の物件・管理会社・販売図面と比較用家賃ファイルです。顧客条件・融資・試算入力は台帳やバックアップへ保存しません。台帳と新しいバックアップはWindowsユーザーに紐づけて暗号化します。暗号化バックアップは原則として同じ端末・ユーザーで復元してください。</p>
    <label><input type="checkbox" checked={agreed} disabled={busy} onChange={e=>setAgreed(e.currentTarget.checked)}/>
      架空資料だけを扱い、実在顧客情報を含めないことを確認しました</label>
    <div className="salesActions">
      <button type="button" disabled={!agreed||busy} onClick={()=>void perform(async()=>{
        await saveDemo(await snapshot());setMessage("架空台帳をこのWindows端末に保存しました。");
      })}>架空台帳を保存</button>
      <button type="button" disabled={!agreed||busy} onClick={()=>void perform(async()=>{
        const saved=await loadDemo();
        if(!saved){setMessage("保存済みの架空台帳がありません。");return;}
        restore(saved);setMessage("保存した架空台帳を再表示しました。");
      })}>保存済み台帳を開く</button>
      <button type="button" disabled={!agreed||busy} onClick={()=>void perform(async()=>{
        const bytes=new TextEncoder().encode(await snapshot());
        setMessage(await saveDesktopFile("backup",bytes)?"バックアップを保存しました。":"バックアップ保存を取り消しました。");
      })}>バックアップを作成</button>
      <button type="button" disabled={!agreed||busy} onClick={()=>{
        if(!window.confirm("端末内の架空台帳と現在開いている物件・管理会社を消去しますか？以前に手動出力したファイルは対象外です。"))return;
        void perform(async()=>{await deleteDemo();onRestore([],[],null);setMessage("端末内の架空台帳を削除しました。");});
      }}>ローカル台帳を削除</button>
    </div>
    <label>バックアップを選択して復元<input type="file" accept=".reabak,.json,application/json" disabled={!agreed||busy} onChange={e=>{
      const file=e.currentTarget.files?.[0];e.currentTarget.value="";
      if(!file || !window.confirm("現在の架空台帳に代えて、選択したバックアップを保存・復元しますか？"))return;
      void perform(async()=>{
        if(file.size>110*1024*1024)throw new Error("バックアップは110 MiBまでです。");
        const raw=await restoreDemo(await file.text());restore(raw);setMessage("バックアップを復元しました。");
      });
    }} /></label>
    {message && <p role="status">{message}</p>}
  </details>;
}
