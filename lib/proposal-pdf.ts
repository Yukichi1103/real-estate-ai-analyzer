import type { ReportSheet, Value } from "./proposal-report";

export const displayReportValue = (value: Value) => value == null ? "未確認"
  : typeof value === "number" ? value.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) : value;

export async function createCustomerPdf(sheets: ReportSheet[], orientation?: "portrait" | "landscape") {
  const { PDFDocument } = await import("pdf-lib");
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  let sequence = 0;
  for (const { title, rows } of sheets) {
    // Monthly and rent-roll detail is available in the workbook.
    const options = sheets.find((sheet) => sheet.title === title)!;
    if (options.pdfRows === 0 || (options.pdfRows == null && (title === "月次収支" || title === "レントロール"))) continue;
    const columns = rows[0].length;
    const landscape = orientation ? orientation === "landscape" : columns >= 6;
    const width = landscape ? 842 : 595;
    const height = landscape ? 595 : 842;
    const entries = rows.slice(1, options.pdfRows == null ? undefined : options.pdfRows + 1);
    const pageSize = landscape ? 15 : 24;
    for (let offset = 0; offset < Math.max(1, entries.length); offset += pageSize) {
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(2, 2);
      ctx.fillStyle = "#f8f7f4";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#0b1426";
      ctx.fillRect(0, 0, width, 104);
      ctx.fillStyle = "#c5a572";
      ctx.fillRect(0, 104, width, 3);
      ctx.font = '11px "Yu Gothic", "Meiryo", sans-serif';
      ctx.fillText("不動産投資ご提案書", 32, 35);
      ctx.fillStyle = "#ffffff";
      ctx.font = 'bold 23px "Yu Gothic", "Meiryo", sans-serif';
      ctx.fillText(title + (offset ? "（続き）" : ""), 32, 78);
      const firstWidth = columns > 2 ? Math.min(118, (width - 64) / columns * 1.5) : 150;
      const otherWidth = (width - 64 - firstWidth) / (columns - 1);
      const table = [rows[0], ...entries.slice(offset, offset + pageSize)];
      table.forEach((row, i) => {
        const top = 127 + i * 25;
        ctx.fillStyle = i === 0 ? "#142238" : i % 2 === 0 ? "#f0ede6" : "#ffffff";
        ctx.fillRect(32, top, width - 64, 25);
        ctx.fillStyle = i ? "#20242c" : "#ffffff";
        ctx.font = `${i ? "" : "bold "}${columns >= 9 ? 8 : 10}px "Yu Gothic", "Meiryo", sans-serif`;
        row.forEach(({value}, j) => {
          const left = j === 0 ? 32 : 32 + firstWidth + (j - 1) * otherWidth;
          const available = (j === 0 ? firstWidth : otherWidth) - 10;
          const text = displayReportValue(value);
          if ((i === 0 || ((title === "計算前提・出典" || title === "出典・注意事項") && j === 1)) && ctx.measureText(text).width > available) {
            let split = 1;
            while (split < text.length && ctx.measureText(text.slice(0, split + 1)).width <= available) split++;
            ctx.fillText(text.slice(0, split), left + 5, top + 10);
            ctx.fillText(text.slice(split), left + 5, top + 21, available);
            return;
          }
          if (typeof value === "number") {
            ctx.fillText(text, left + 5, top + 16, available);
            return;
          }
          let shortened = text;
          while (shortened.length > 1 && ctx.measureText(shortened + (shortened === text ? "" : "…")).width > available) shortened = shortened.slice(0, -1);
          ctx.fillText(shortened + (shortened === text ? "" : "…"), left + 5, top + 16);
        });
      });
      if (title === "物件概要" && offset === 0) {
        const annual = sheets.find((sheet) => sheet.title === "年次収支")?.rows.slice(1) ?? [];
        const first = annual[0]?.[0].value;
        const values = annual.filter((row) => row[0].value === first).map((row) => row[6].value).filter((v): v is number => typeof v === "number").slice(0, 50);
        if (values.length > 1) {
          const top = 490, left = 45, chartWidth = width - 90, chartHeight = 160;
          const min = Math.min(0, ...values), max = Math.max(0, ...values);
          const y = (value: number) => top + 35 + chartHeight - (value - min) / (max - min || 1) * chartHeight;
          ctx.font = 'bold 11px "Yu Gothic", "Meiryo", sans-serif';
          ctx.fillStyle = "#142238";
          ctx.fillText("先頭プランの年間税引前キャッシュフロー（万円）", left, top + 14);
          ctx.strokeStyle = "#c5a572";
          ctx.beginPath(); ctx.moveTo(left, y(0)); ctx.lineTo(left + chartWidth, y(0)); ctx.stroke();
          ctx.strokeStyle = "#142238";
          ctx.lineWidth = 2;
          ctx.beginPath();
          values.forEach((value, index) => {
            const x = left + chartWidth * index / (values.length - 1);
            if (index) ctx.lineTo(x, y(value)); else ctx.moveTo(x, y(value));
          });
          ctx.stroke();
          ctx.font = '9px "Yu Gothic", "Meiryo", sans-serif';
          ctx.fillText(`1年目 ${displayReportValue(values[0] / 10000)}万円`, left, top + 220);
          ctx.fillText(`${values.length}年目 ${displayReportValue(values.at(-1)! / 10000)}万円`, width - 160, top + 220);
        }
      }
      if (options.chart && offset === 0 && entries.length <= 8) {
        const { label, series } = options.chart;
        const top = 365, left = 42, chartWidth = width - 84;
        const allValues = series.flatMap(({values}) => values);
        const max = Math.max(1, ...allValues), min = Math.min(0, ...allValues);
        const chartY = (value:number) => top + 148 - (value-min)/(max-min)*120;
        ctx.strokeStyle = "#aab2bc";
        ctx.beginPath(); ctx.moveTo(left,chartY(0)); ctx.lineTo(left+chartWidth,chartY(0)); ctx.stroke();
        ctx.font = 'bold 10px "Yu Gothic", "Meiryo", sans-serif';
        ctx.fillStyle = "#142238";
        ctx.fillText(label, left, top);
        series.forEach(({label: name, values}, index) => {
          ctx.strokeStyle = ["#142238", "#967343", "#17745b"][index % 3];
          ctx.setLineDash(index === 1 ? [4, 3] : []);
          ctx.beginPath();
          values.forEach((value, i) => {
            const x = left + i * chartWidth / Math.max(1, values.length - 1);
            const y = chartY(value);
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          });
          ctx.stroke();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fillText(name, left + index * 125, top + 170);
        });
        ctx.setLineDash([]);
      }
      ctx.fillStyle = "#64748b";
      ctx.font = '9px "Yu Gothic", "Meiryo", sans-serif';
      ctx.fillText("登録条件に基づく試算。税額は概算です。詳細は計算前提・出典を参照。", 32, height - 26);
      ctx.fillText(String(++sequence), width - 45, height - 26);
      const page = pdf.addPage([width, height]);
      const png = await pdf.embedPng(canvas.toDataURL("image/png"));
      page.drawImage(png, { x: 0, y: 0, width, height });
    }
  }
  return pdf.save();
}
