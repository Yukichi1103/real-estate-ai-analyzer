"""Download key-free official datasets and build browser-safe static JSON.

Only Python's standard library is used so this can run on GitHub Actions at no cost.
"""
from __future__ import annotations

import csv
import io
import json
import re
import os
import time
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data"
LAND_URL = "https://nlftp.mlit.go.jp/ksj/old/data/L01/L01-2026P/L01-2026P-48-01.0a.zip"
SURVEY_URL = "https://nlftp.mlit.go.jp/ksj/old/data/L02/L02-2026P/L02-2026P-48-01.0a.zip"
BOJ_URL = "https://www.stat-search.boj.or.jp/ssi/mtshtml/fm01_d_1.html"
CPI_URL = "https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.htm"
USER_AGENT = "RealEstateAIAnalyzer/0.2 (public-data updater)"
PREFECTURES = ["北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県","茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県","新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県","三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県","鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県","福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県"]


def fetch(url: str, attempts: int = 3) -> bytes:
    error: Exception | None = None
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read()
        except Exception as exc:  # retry transient network/server failures
            error = exc
            if attempt + 1 < attempts:
                time.sleep(2**attempt)
    raise RuntimeError(f"download failed after {attempts} attempts: {url}") from error


def number(value: str) -> int | None:
    try:
        result = int(value)
        return result if result > 0 else None
    except (TypeError, ValueError):
        return None


def build_land_prices(raw: bytes, year: int = 2026, survey: bool = False) -> dict:
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        name = next(name for name in archive.namelist() if name.lower().endswith(".csv"))
        rows = csv.DictReader(io.TextIOWrapper(archive.open(name), encoding="cp932", newline=""))
        points = []
        for row in rows:
            area_code = row.get("行政区域コード", "")
            pref_code = int(area_code[:2]) if len(area_code) >= 2 and area_code[:2].isdigit() else 0
            history = []
            for observed_year in range(1995, year + 1):
                key = f"価格{'H' + str(observed_year - 1988).zfill(2) if observed_year < 2019 else 'R' + str(observed_year - 2018).zfill(2)}"
                value = number(row.get(key, ""))
                if value is not None:
                    history.append([observed_year, value])
            current = number(row.get(f"価格R{year - 2018:02}", ""))
            if current is None:
                continue
            points.append({
                "id": f"{area_code}-{row.get('番号用途区分','')}-{row.get('番号連番','')}",
                "prefecture": PREFECTURES[pref_code - 1] if 1 <= pref_code <= 47 else "",
                "city": row.get("基準地地名" if survey else "標準地名", ""),
                "address": row.get("所在・地番", "") or row.get("住居表示", ""),
                "pricePerSqm": current,
                "pricePerTsubo": round(current * 3.305785),
                "landArea": number(row.get("地積", "")),
                "use": row.get("利用区分", "") or row.get("利用現況", ""),
                "zoning": row.get("都市計画用途地域", "") or row.get("用途地域", ""),
                "buildingCoverage": number(row.get("建蔽率", "")),
                "floorAreaRatio": number(row.get("容積率", "")),
                "station": row.get("駅名", ""),
                "stationDistanceM": number(row.get("駅距離", "")),
                "lat": round(float(row["緯度"]) / 3600, 6),
                "lon": round(float(row["経度"]) / 3600, 6),
                "history": history,
            })
    label = "都道府県地価調査" if survey else "地価公示"
    return {
        "schemaVersion": 1,
        "dataset": f"国土数値情報 {label} {year}年",
        "asOf": f"{year}-{'07' if survey else '01'}-01",
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "source": SURVEY_URL if survey else LAND_URL,
        "attributionUrl": f"https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-{'L02' if survey else 'L01'}-{year}.html",
        "license": f"国土交通省「国土数値情報 {label}データ」を加工して作成（CC BY 4.0）",
        "count": len(points),
        "points": points,
    }


def build_indicators(boj_raw: bytes, cpi_raw: bytes) -> dict:
    boj = boj_raw.decode("utf-8", errors="replace")
    matches = re.findall(r"(20\d{2}/\d{2}/\d{2})\s*</th>\s*<td[^>]*>\s*([0-9.]+)", boj, re.I)
    if not matches:
        text = re.sub(r"<[^>]+>", " ", boj)
        matches = re.findall(r"(20\d{2}/\d{2}/\d{2})\s+([0-9.]+)", text)
    call_date, call_rate = matches[-1] if matches else (None, None)
    cpi_html = cpi_raw.decode("shift_jis", errors="replace")
    cpi_text = re.sub(r"<[^>]+>", " ", cpi_html)
    cpi_text = re.sub(r"\s+", " ", cpi_text)
    cpi_block = re.search(r"\(1\).*?</strong>.*?100[^0-9]*([0-9.]+).*?([0-9.]+)[%％]の上昇", cpi_html, re.S)
    cpi_index = cpi_block.group(1) if cpi_block else None
    cpi_yoy = cpi_block.group(2) if cpi_block else None
    cpi_period = re.search(r"(20\d{2})年（令和\d+年）(\d+)月分", cpi_text)
    return {
        "schemaVersion": 1,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "indicators": [
            {"id": "boj-call-rate", "label": "無担保コール翌日物（平均）", "value": float(call_rate) if call_rate else None, "unit": "%", "asOf": call_date, "source": BOJ_URL, "license": "出所：日本銀行。商用目的の転載・複製は日本銀行への事前相談が必要", "status": "actual" if call_rate else "missing"},
            {"id": "cpi", "label": "消費者物価指数（総合）", "value": float(cpi_index) if cpi_index else None, "unit": "指数", "asOf": f"{cpi_period.group(1)}-{int(cpi_period.group(2)):02d}" if cpi_period else None, "source": CPI_URL, "license": "公共データ利用規約（第1.0版）／CC BY 4.0互換・出典表示", "status": "actual" if cpi_index else "missing", "yoy": float(cpi_yoy) if cpi_yoy else None},
        ],
    }


def atomic_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    log = {"startedAt": datetime.now(timezone.utc).isoformat(), "success": False, "errors": []}
    try:
        if os.environ.get("INDICATORS_ONLY") != "1":
            atomic_json(OUT / "land-prices.json", build_land_prices(fetch(LAND_URL)))
            atomic_json(OUT / "land-survey.json", build_land_prices(fetch(SURVEY_URL), 2026, True))
        atomic_json(OUT / "indicators.json", build_indicators(fetch(BOJ_URL), fetch(CPI_URL)))
        log["success"] = True
    except Exception as exc:
        log["errors"].append(str(exc))
        raise
    finally:
        log["finishedAt"] = datetime.now(timezone.utc).isoformat()
        atomic_json(OUT / "update-status.json", log)


if __name__ == "__main__":
    main()
