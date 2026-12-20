"use client";

import { useState } from "react";
import type { ReportSheet } from "@/lib/proposal-report";
import { createCustomerPdf, displayReportValue } from "@/lib/proposal-pdf";
import { createProposalWorkbook } from "@/lib/investment-xlsx";

export default function CustomerProposal({ sheets, title = "顧客向け投資提案書" }: { sheets: ReportSheet[] | null; title?: string }) {
  const [preview, setPreview] = useState(false);
  const [sheetTitle, setSheetTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const previewSheets = sheets?.filter((sheet) => sheetTitle ? sheet.title === sheetTitle :
    sheet.preview ?? ["物件概要", "購入資金計画", "融資比較", "売却戦略"].includes(sheet.title));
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
      link.download = `${title}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage("帳票を生成できませんでした。再試行してください。");
    } finally {
      setBusy(false);
    }
  };
  return <section className="customerMatch" aria-label={title}>
    <h3>{title}</h3>
    <p>{title === "顧客別総合投資提案書" ? "PDFは月次明細の先頭12か月を掲載します。全期間の明細はXLSXをご覧ください。" : "顧客提示を確認したプランを出力します。月次収支と住戸別明細はXLSXで確認できます。"}</p>
    <button disabled={!sheets} onClick={() => setPreview(!preview)}>{preview ? "プレビューを閉じる" : "提案書プレビュー"}</button>
    <button disabled={!sheets || busy} onClick={() => void download("pdf")}>提案書PDFダウンロード</button>
    <button disabled={!sheets || busy} onClick={() => void download("xlsx")}>提案書XLSXダウンロード</button>
    {message && <p role="status">{message}</p>}
    {preview && sheets && <article aria-label="提案書プレビュー">
      <label>表示する帳票<select value={sheetTitle} onChange={(event) => setSheetTitle(event.currentTarget.value)}>
        <option value="">主要項目</option>{sheets.map((sheet) => <option key={sheet.title}>{sheet.title}</option>)}
      </select></label>
      {previewSheets?.map((sheet) => (
        <section key={sheet.title}><h4>{sheet.title}</h4><div className="longTable"><table>
          <thead><tr>{sheet.rows[0].map((c, i) => <th key={i}>{displayReportValue(c.value)}</th>)}</tr></thead>
          <tbody>{sheet.rows.slice(1).map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{displayReportValue(c.value)}</td>)}</tr>)}</tbody>
        </table></div></section>
      ))}
    </article>}
  </section>;
}
