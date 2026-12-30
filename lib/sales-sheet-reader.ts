import { openLocalPdf, readPdfPages, readSpreadsheetSheets } from "./browser-file-reader";
import { salesSheetCandidates, sheetKeys, type SheetPage, type SheetRegion } from "./sales-sheet";
import { prepareSalesImage } from "./sales-ocr-image";
import type { PSM } from "tesseract.js";

const retryLabels = {
  propertyName: /物件名|建物名|名称/,
  room: /部屋|住戸|号室/,
  address: /所在地|住所/,
  nearestStation: /最寄|交通|アクセス/,
  managementCompany: /管理会社|委託先/,
  propertyTax: /固定資産税/,
  propertyTaxCombined: /固都税|都市計画税/,
  exclusiveArea: /専有|面積/,
  builtDate: /築|竣工|^.{1,2}年月\s*[:・|].*\d{4}\s*年/,
  salePrice: /価[格各]|売価/,
  currentRent: /賃料|家賃/,
  managementFee: /管理/,
  repairReserve: /積立|修繕/,
};

export async function renderSalesPdfPage(file: File, number: number, canvas: HTMLCanvasElement) {
  const task = await openLocalPdf(await file.arrayBuffer());
  try {
    const doc = await task.promise;
    if (doc.numPages > 12) throw new Error("PDFは12ページまでです。");
    const page = await doc.getPage(number);
    const viewport = page.getViewport({ scale: 1.8 });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
  } finally {
    await task.destroy();
  }
}

export async function readSalesSheet(file: File, progress: (message: string) => void): Promise<SheetPage[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error("1ファイル20 MBまで読み取れます。");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "xlsx") return readSpreadsheetSheets(await file.arrayBuffer(), true);
  if (ext !== "pdf" && !["jpeg", "jpg", "png"].includes(ext ?? "")) throw new Error("PDF・JPEG・PNG・XLSXを選択してください。");
  let worker: Awaited<ReturnType<typeof import("tesseract.js").createWorker>> | undefined;
  async function ocr(canvas: HTMLCanvasElement, location: string, quick = false): Promise<SheetPage[]> {
    if (!worker) {
      progress("日本語OCRを準備しています。初回は約6 MBの実行ファイルと辞書を読み込みます。");
      const { createWorker } = await import("tesseract.js");
      const path = window.location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/ocr";
      worker = await createWorker("jpn", 1, {
        workerPath: path + "/worker.min.js", corePath: path + "/tesseract-core-lstm.wasm.js",
        langPath: path, workerBlobURL: false, cacheMethod: "none",
      });
    }
    progress("端末内で日本語を読み取っています。");
    const recognize = async (input: HTMLCanvasElement, psm: PSM, method: string, regions: boolean): Promise<SheetPage> => {
      await worker!.setParameters({ tessedit_pageseg_mode: psm });
      const { data } = await worker!.recognize(input, {}, { text: true, blocks: true });
      const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((p) => p.lines)).map((line) => ({
        text: line.text, confidence: Math.round(line.confidence),
        region: { x: line.bbox.x0 / input.width, y: line.bbox.y0 / input.height,
          width: (line.bbox.x1 - line.bbox.x0) / input.width, height: (line.bbox.y1 - line.bbox.y0) / input.height },
      }));
      const rows: typeof lines = [];
      for (const line of [...lines].sort((a,b) => a.region.y - b.region.y || a.region.x - b.region.x)) {
        const row = rows.find((entry) => Math.abs(entry.region.y - line.region.y) <= Math.min(entry.region.height, line.region.height) * .5 &&
          (entry.region.x + entry.region.width < line.region.x || line.region.x + line.region.width < entry.region.x));
        if (!row) rows.push({ ...line });
        else {
          const a = row.region, b = line.region;
          const left = Math.min(a.x,b.x);
          row.region = { x: left, y: Math.min(a.y,b.y), width: Math.max(a.x + a.width,b.x + b.width) - left,
            height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y,b.y) };
          row.text = a.x < b.x ? row.text.trim() + " | " + line.text.trim() : line.text.trim() + " | " + row.text.trim();
          row.confidence = Math.min(row.confidence, line.confidence);
        }
      }
      return { text: data.text, confidence: Math.round(data.confidence), location, ocr: true, method,
        lines: rows.map((row) => ({ ...row, region: regions ? row.region as SheetRegion : undefined })) };
    };
    const { PSM } = await import("tesseract.js");
    if (quick) return [await recognize(canvas,PSM.AUTO,"別解像度・自動",true)];
    const prepared = prepareSalesImage(canvas);
    try {
      const primary = await recognize(prepared.canvas, PSM.SINGLE_BLOCK, "補正・行", true);
      const reference = await recognize(canvas, PSM.AUTO, "原画像・自動", true);
      const candidates = salesSheetCandidates([primary, reference]);
      const core=Object.keys(retryLabels) as (keyof typeof retryLabels)[];
      const missing = core.filter((key) => !candidates[key]?.length);
      const regions = primary.lines;
      if (prepared.rotated) primary.lines = regions?.map((line) => ({ ...line, region: undefined }));
      if (!missing.length) return [primary, reference];
      progress("未取得の数値・年月を日英モデルで再確認しています。");
      await worker.reinitialize("jpn+eng", 1);
      try {
        const backup = await recognize(prepared.canvas, PSM.SPARSE_TEXT, "日英・分割", !prepared.rotated);
        const results = [primary, reference, { ...backup, onlyKeys: missing }];
        const found = salesSheetCandidates(results);
        for (const key of missing.filter((key) => !found[key]?.length)) {
          const line = regions?.find((row) => row.region && retryLabels[key].test(row.text.replace(/\s+/g,"")));
          if (!line?.region) continue;
          const { x, y, width, height } = line.region;
          const source = prepared.canvas;
          const pad = Math.max(6, Math.round(height * source.height * .3));
          const left = Math.max(0, Math.floor(x * source.width) - pad);
          const top = Math.max(0, Math.floor(y * source.height) - pad);
          const w = Math.min(source.width - left, Math.ceil(width * source.width) + pad * 2);
          const h = Math.min(source.height - top, Math.ceil(height * source.height) + pad * 2);
          if (w <= 0 || h <= 0) continue;
          const crop = document.createElement("canvas");
          crop.width = w * 2; crop.height = h * 2;
          try {
            crop.getContext("2d")!.drawImage(source, left, top, w, h, 0, 0, crop.width, crop.height);
            const focused = await recognize(crop, PSM.SINGLE_LINE, "日英・拡大行", false);
            results.push({ ...focused, onlyKeys: [key],
              lines: focused.lines?.map((row) => ({ ...row, region: prepared.rotated ? undefined : line.region })) });
          } finally {
            crop.width = crop.height = 0;
          }
        }
        return results;
      } finally {
        await worker.reinitialize("jpn", 1);
      }
    } finally {
      prepared.canvas.width = prepared.canvas.height = 0;
    }
  }
  try {
    if (ext === "pdf") return await readPdfPages(await file.arrayBuffer(), true, async (page, index) => {
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2300 / Math.max(size.width, size.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;
        const location=index+" ページ";
        const primary=await ocr(canvas,location);
        const candidates=salesSheetCandidates(primary);
        const core=["propertyName","address","salePrice","exclusiveArea"] as const;
        if (viewport.scale<=1.4 || core.every(key=>candidates[key]?.length)) return primary;
        // Interpolating a raster scan to three times its source size can erase small glyph edges.
        // A second rendering at a different scale supplies candidates only for missing fields.
        const missing=sheetKeys.filter(key=>!candidates[key]?.length);
        const reduced=page.getViewport({scale:Math.min(1.35,viewport.scale*.7)});
        canvas.width=Math.ceil(reduced.width);
        canvas.height=Math.ceil(reduced.height);
        await page.render({canvas,viewport:reduced,background:"#ffffff"}).promise;
        function restrict(pages:SheetPage[], targets:typeof missing) {
          return pages.flatMap(page=>{
            const keys=targets.filter(key=>!page.onlyKeys || page.onlyKeys.includes(key));
            return keys.length ? [{...page,onlyKeys:keys}] : [];
          });
        }
        const fast=restrict(await ocr(canvas,location,true),missing);
        const recovered=salesSheetCandidates(fast);
        const remaining=missing.filter(key=>!recovered[key]?.length);
        const required=["salePrice","exclusiveArea","currentRent"];
        if (!remaining.some(key=>required.includes(key))) return [...primary,...fast];
        const fallback=restrict(await ocr(canvas,location),remaining);
        return [...primary,...fast,...fallback];
      } finally {
        canvas.width = canvas.height = 0;
      }
    }, 12, embedded => {
      const fields=salesSheetCandidates([embedded]);
      return !fields.propertyName?.length && !fields.address?.length && !fields.salePrice?.length;
    });
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, 2600 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d")!;
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await ocr(canvas, "画像 1");
    } finally {
      image.close();
      canvas.width = canvas.height = 0;
    }
  } finally {
    await worker?.terminate();
  }
}
