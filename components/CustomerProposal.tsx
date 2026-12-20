"use client";

import { useState } from "react";
import type { ReportSheet } from "@/lib/proposal-report";
import { createCustomerPdf, displayReportValue } from "@/lib/proposal-pdf";
import { createProposalWorkbook } from "@/lib/investment-xlsx";

export default function CustomerProposal({ sheets }: { sheets: ReportSheet[] | null }) {
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const download = async (format: "pdf" | "xlsx") => {
    if (!sheets) return;
    setBusy(true);
    setMessage("");
    try {
      const bytes = format === "pdf" ? await createCustomerPdf(sheets) : createProposalWorkbook(sheets);
      const blob = new Blob([new Uint8Array(bytes).buffer], { type: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `顧客向け不動産投資提案書.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage("帳票を生成できませんでした。再試行してください。");
    } finally {
      setBusy(false);
    }
  };
  return <section className="customerMatch" aria-label="顧客向け投資提案書">
    <h3>顧客向け投資提案書</h3>
    <p>顧客提示を確認したプランを出力します。月次収支と住戸別明細はXLSXで確認できます。</p>
    <button disabled={!sheets} onClick={() => setPreview(!preview)}>{preview ? "プレビューを閉じる" : "提案書プレビュー"}</button>
    <button disabled={!sheets || busy} onClick={() => void download("pdf")}>提案書PDFダウンロード</button>
    <button disabled={!sheets || busy} onClick={() => void download("xlsx")}>提案書XLSXダウンロード</button>
    {message && <p role="status">{message}</p>}
    {preview && sheets && <article aria-label="提案書プレビュー">
      {sheets.filter((sheet) => ["物件概要", "購入資金計画", "融資比較", "売却戦略"].includes(sheet.title)).map((sheet) => (
        <section key={sheet.title}><h4>{sheet.title}</h4><div className="longTable"><table>
          <thead><tr>{sheet.rows[0].map((c, i) => <th key={i}>{displayReportValue(c.value)}</th>)}</tr></thead>
          <tbody>{sheet.rows.slice(1).map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{displayReportValue(c.value)}</td>)}</tr>)}</tbody>
        </table></div></section>
      ))}
    </article>}
  </section>;
}
