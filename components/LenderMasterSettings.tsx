"use client";

import { useState } from "react";
import { emptyLenderTerms, lenderIds, readLenderMaster, type LenderMaster, type LenderTerms } from "@/lib/lender-master";

export default function LenderMasterSettings({master,change,locked,toggleFrozen}:{
  master:LenderMaster; change:(v:LenderMaster)=>void; locked:LenderMaster|null; toggleFrozen:()=>void;
}) {
  const [message,setMessage]=useState("");
  const [exported,setExported]=useState("");
  const [bank,setBank]=useState<typeof lenderIds[number]>("SBJ");
  const terms=master.lenders[bank] ?? emptyLenderTerms;
  const setTerm=(patch:Partial<LenderTerms>)=>change({...master,lenders:{...master.lenders,[bank]:{...terms,...patch}}});
  return <details><summary>金融機関マスター・判定設定</summary>
    <p>業務用提供条件として管理します。金融機関の公式条件や融資承認を示すものではありません。会社が承認した環境で条件ファイルを読み込んでください。入力内容は画面内に保持します。</p>
    <div className="salesGrid">
      <label>条件ファイルを読み込む<input type="file" accept=".json,application/json" onChange={async e=>{
        const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
        if(!file)return;
        try {
          if(file.size>64_000)throw Error();
          change(readLenderMaster(await file.text()));
          setExported("");setMessage("条件ファイルを読み込みました。");
        } catch { setMessage("条件を読み込めませんでした。JSONの形式・入力値・日付を確認してください。"); }
      }}/></label>
      <label>編集する金融機関<select value={bank} onChange={e=>setBank(e.currentTarget.value as typeof bank)}>
        {lenderIds.map(id=><option key={id}>{id}</option>)}
      </select></label>
      {([["rate","基準金利（%）",100],["maxYears","貸出期間の上限（年）",50],["payoffAge","完済年齢上限",120],["buildingLimit","築年数基準（年）",200]] as const).map(([key,label,max])=>
        <label key={key}>{label}<input type="number" min={key==="rate"?0:1} max={max} step={key==="rate"?0.01:1} value={terms[key] ?? ""} onChange={e=>{
          const value=e.currentTarget.valueAsNumber;
          if (e.currentTarget.value==="" || (Number.isFinite(value) && value<=(max) &&
              (key==="rate" ? value>=0 : Number.isInteger(value) && value>=1))) setTerm({[key]:Number.isFinite(value)?value:null});
        }}/></label>)}
      <label>条件確認日・提供日<input type="date" value={terms.checked} onChange={e=>setTerm({checked:e.currentTarget.value})}/></label>
      <label>適用開始日<input type="date" value={terms.effective} onChange={e=>setTerm({effective:e.currentTarget.value})}/></label>
      <label>条件の備考<textarea maxLength={500} value={terms.notes} onChange={e=>setTerm({notes:e.currentTarget.value})}/></label>
      <label>顧客年齢の端数<select value={master.ageRule} onChange={e=>change({...master,ageRule:e.currentTarget.value as LenderMaster["ageRule"]})}>
        <option value="elapsed">経過月を考慮</option><option value="full">満年齢（年未満切り捨て）</option>
      </select></label>
      <label>築年数の端数<select value={master.buildingRule} onChange={e=>change({...master,buildingRule:e.currentTarget.value as LenderMaster["buildingRule"]})}>
        <option value="elapsed">経過月を考慮</option><option value="full">満年数（年未満切り捨て）</option>
      </select></label>
      <label><input type="checkbox" checked={master.exclusivePayoffAge} onChange={e=>change({...master,exclusivePayoffAge:e.currentTarget.checked})}/>完済年齢上限に達する前の完済を条件とする</label>
    </div>
    <p>融資期間は全条件の最小値を年単位で切り捨てます。初期設定は上限年齢を含みます。適用開始年月と購入年月を比較する試算です。同月での日単位の適用は確認してください。空欄の日付は開始日未確認です。</p>
    <div className="salesActions">
      <button type="button" onClick={toggleFrozen}>{locked?"条件の固定を解除":"この試算のマスター条件を固定"}</button>
      <button type="button" onClick={()=>setExported(JSON.stringify({version:1,...(locked ?? master)},null,2))}>この試算のマスターを書き出す</button>
    </div>
    {locked && <p role="status">この試算は固定時点のマスターを使用しています。編集は固定を解除するまで反映しません。</p>}
    {exported && <label>保存用の条件JSON<textarea readOnly rows={8} value={exported} onFocus={e=>e.currentTarget.select()}/></label>}
    {message && <p role="status">{message}</p>}
  </details>;
}
