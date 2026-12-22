"use client";

import { evaluationBanks, type SaleTerms } from "@/lib/sale-terms";

export default function SaleTermsEditor({ value, change }: { value: SaleTerms; change: (value: SaleTerms) => void }) {
  return <fieldset><legend>顧客への売値・金融機関評価</legend>
    <div className="salesGrid">
      <label>顧客への販売価格（円）<input type="number" min="1" step="1" value={value.price ?? ""}
        onChange={e => change({...value, price: e.currentTarget.valueAsNumber > 0 ? Math.round(e.currentTarget.valueAsNumber) : undefined})}/></label>
      {evaluationBanks.map(bank => <div key={bank}>
        <label>{bank}の台帳評価額（円）<input type="number" min="0" step="1" value={value.evaluations?.[bank]?.amount ?? ""}
          onChange={e => {
            const n = e.currentTarget.valueAsNumber;
            change({...value, evaluations:{...value.evaluations, [bank]:{...value.evaluations?.[bank],amount:n >= 0 ? Math.round(n) : undefined}}});
          }}/></label>
        <label>{bank}の評価確認日<input type="date" value={value.evaluations?.[bank]?.checked ?? ""}
          onChange={e => change({...value,evaluations:{...value.evaluations,[bank]:{...value.evaluations?.[bank],checked:e.currentTarget.value}}})}/></label>
      </div>)}
      <label>評価に関する備考<textarea maxLength={2000} value={value.notes ?? ""}
        onChange={e => change({...value,notes:e.currentTarget.value})}/></label>
    </div>
  </fieldset>;
}
