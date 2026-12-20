import { readPdfPages, readSpreadsheetSheets } from "./browser-file-reader";
import type { SheetPage } from "./sales-sheet";

export async function readSalesSheet(file: File, progress: (message: string) => void): Promise<SheetPage[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error("1ファイル20 MBまで読み取れます。");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "xlsx") return readSpreadsheetSheets(await file.arrayBuffer(), true);
  if (ext !== "pdf" && !["jpeg", "jpg", "png"].includes(ext ?? "")) throw new Error("PDF・JPEG・PNG・XLSXを選択してください。");
  let worker: Awaited<ReturnType<typeof import("tesseract.js").createWorker>> | undefined;
  async function ocr(canvas: HTMLCanvasElement) {
    if (!worker) {
      progress("日本語OCRを準備しています。初回は約6 MBの実行ファイルと辞書を読み込みます。");
      const { createWorker } = await import("tesseract.js");
      const path = location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/ocr";
      worker = await createWorker("jpn", 1, {
        workerPath: path + "/worker.min.js", corePath: path + "/tesseract-core-lstm.wasm.js",
        langPath: path, workerBlobURL: false, cacheMethod: "none",
      });
    }
    progress("端末内で日本語を読み取っています。");
    const { data } = await worker.recognize(canvas);
    return { text: data.text, confidence: Math.round(data.confidence) };
  }
  try {
    if (ext === "pdf") return await readPdfPages(await file.arrayBuffer(), true, async (page) => {
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2300 / Math.max(size.width, size.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, viewport }).promise;
        return await ocr(canvas);
      } finally {
        canvas.width = canvas.height = 0;
      }
    }, 12);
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
      return [{ ...await ocr(canvas), location: "画像 1", ocr: true }];
    } finally {
      image.close();
      canvas.width = canvas.height = 0;
    }
  } finally {
    await worker?.terminate();
  }
}
