"use client";

import { useEffect, useRef, useState } from "react";
import { renderSalesPdfPage } from "@/lib/sales-sheet-reader";
import type { SheetRegion } from "@/lib/sales-sheet";

export default function SalesSheetPreview({ file, pages, page, setPage, region }: {
  file: File; pages: number; page: number; setPage: (n: number) => void; region?: SheetRegion;
}) {
  const pdf = /\.pdf$/i.test(file.name);
  const image = /\.(?:png|jpe?g)$/i.test(file.name);
  const [url, setUrl] = useState("");
  const [zoom, setZoom] = useState(100);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!image) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, image]);
  useEffect(() => {
    if (!pdf) return;
    let active = true;
    const rendered = document.createElement("canvas");
    setReady(false);
    setError(false);
    void renderSalesPdfPage(file, page, rendered).then(() => {
      if (!active || !canvas.current) return;
      const current = canvas.current;
      current.width = rendered.width;
      current.height = rendered.height;
      current.getContext("2d")!.drawImage(rendered, 0, 0);
      setReady(true);
    }).catch(() => { if (active) setError(true); }).finally(() => { rendered.width = rendered.height = 0; });
    return () => { active = false; };
  }, [file, page, pdf]);
  if (!pdf && !image) return <p>XLSXは元ファイルのシートと、右側の候補に表示されるシート番号を照合してください。</p>;
  return <div className="salesOriginal">
    <div className="salesPreviewTools">
      {pdf && <label>原本ページ<select value={page} onChange={(e) => setPage(Number(e.currentTarget.value))}>
        {Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>{i + 1} / {pages}</option>)}
      </select></label>}
      <label>原本の拡大率<select value={zoom} onChange={(e) => setZoom(Number(e.currentTarget.value))}>
        {[75,100,150,200,300].map((value) => <option key={value} value={value}>{value}%</option>)}
      </select></label>
    </div>
    {pdf && !ready && <p role="status">{error ? "原本ページを表示できませんでした。" : "原本ページを表示しています。"}</p>}
    <div className="salesPreviewScroll" tabIndex={0} aria-label="販売図面原本の表示領域">
      <div className="salesPreviewSurface" style={{ width: zoom + "%" }}>
        {pdf ? <canvas ref={canvas} hidden={!ready} aria-label={"販売図面原本 " + page + "ページ"} />
          : url && <img src={url} alt="販売図面原本" />}
        {region && (pdf ? ready : url) && <span className="salesEvidence" aria-label="候補の読み取り領域"
          style={{ left: region.x * 100 + "%", top: region.y * 100 + "%", width: region.width * 100 + "%", height: region.height * 100 + "%" }} />}
      </div>
    </div>
  </div>;
}
