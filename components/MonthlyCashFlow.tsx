"use client";

import { useMemo } from "react";
import type { InvestmentInput, SimulationYear } from "@/lib/investment-simulation";
import { monthlyCashFlow } from "@/lib/monthly-cash-flow";

export default function MonthlyCashFlow({ input, years, selectedYear }: {
  input: InvestmentInput; years: SimulationYear[]; selectedYear: number;
}) {
  const rows = useMemo(() => monthlyCashFlow(input, years), [input, years]);
  return <details className="longTable"><summary>月次キャッシュフロー（{selectedYear}年目）</summary>
    <p>年間賃料・通常経費・概算税差額を12等分し、大規模修繕は年末に計上します。税差額の配賦は実際の納税月の予測ではありません。</p>
    <table><thead><tr>{["月", "賃料収入", "運営・修繕費", "ローン返済", "税引前CF", "税引後CF（概算）", "累積税引後CF"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.filter((row) => row.year === selectedYear).map((row) => <tr key={row.month}>
        <th>{row.month}</th>{[row.rent, row.expense, row.payment, row.beforeTax, row.afterTax, row.cumulative].map((value, i) => <td key={i}>{Math.round(value).toLocaleString("ja-JP")}円</td>)}
      </tr>)}</tbody></table>
  </details>;
}
