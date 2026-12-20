"use client";

import { useState } from "react";

const stages = ["物件情報入力", "OCRの修正・原本照合", "融資条件設定", "収支計算の確認", "税額試算の確認", "PDF・Excel作成"] as const;
const seconds = (ms: number) => (ms / 1000).toFixed(1) + "秒";

export default function SalesTiming() {
  const [started, setStarted] = useState<number | null>(null);
  const [running, setRunning] = useState<{ stage: number; from: number } | null>(null);
  const [measured, setMeasured] = useState<Record<number, number>>({});
  const [baseline, setBaseline] = useState<Record<number, number | undefined>>({});
  const [elapsed, setElapsed] = useState<number | null>(null);
  return <details><summary>提案作業を計測</summary>
    <p>営業デモの目標は入力開始からPDF・Excel作成まで5分です。計測結果はこの画面内に保持します。従来の秒数には実測値を入力してください。</p>
    <button type="button" onClick={() => {
      setStarted(performance.now());
      setElapsed(null);
      setMeasured({});
      setRunning(null);
    }}>{started == null ? "全体の計測を開始" : "全体を再計測"}</button>
    <button type="button" disabled={started == null || elapsed != null || running != null}
      onClick={() => setElapsed(performance.now() - started!)}>提案書作成完了</button>
    <p role="status">{elapsed == null ? started == null ? "全体は未計測" : "全体を計測中" : "全体の実測 " + seconds(elapsed) + (elapsed <= 300000 ? "（5分以内）" : "（5分超）")}</p>
    <div className="longTable"><table><thead><tr><th>工程</th><th>従来の実測（秒）</th><th>システム利用時</th><th>削減時間・削減率</th></tr></thead>
    <tbody>{stages.map((stage, i) => {
      const base = baseline[i], actual = measured[i];
      return <tr key={stage}><th>{stage}</th><td><input aria-label={stage + "の従来実測秒"} type="number" min="0" step=".1" value={base ?? ""}
        onChange={(event) => { const n = event.currentTarget.valueAsNumber; setBaseline((old) => ({ ...old, [i]: Number.isFinite(n) && n >= 0 ? n : undefined })); }} /></td>
        <td><button type="button" disabled={(running != null && running.stage !== i) || elapsed != null}
          onClick={() => {
            const now = performance.now();
            if (running) {
              setMeasured((old) => ({ ...old, [i]: (old[i] ?? 0) + now - running.from }));
              setRunning(null);
            } else {
              if (started == null) setStarted(now);
              setRunning({ stage: i, from: now });
            }
          }}>{running?.stage === i ? "停止" : "計測"}<span className="sr-only"> {stage}</span></button> {actual == null ? "未測定" : seconds(actual)}</td>
        <td>{base == null || actual == null ? "未算定" : seconds(base * 1000 - actual) + (base > 0 ? " ／ " + ((1 - actual / 1000 / base) * 100).toFixed(1) + "%" : "")}</td>
      </tr>;
    })}</tbody></table></div>
  </details>;
}
