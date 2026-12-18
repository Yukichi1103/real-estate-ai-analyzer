"""Prebuilt server-side client for the MLIT Real Estate Information Library API."""
from __future__ import annotations
import json, os, random, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://www.reinfolib.mlit.go.jp/ex-api/external"
OUT = Path(__file__).resolve().parents[1] / "public" / "data" / "transactions.json"

def request(endpoint: str, params: dict[str, str], attempts: int = 4) -> dict:
    key = os.environ.get("REINFOLIB_API_KEY")
    if not key:
        raise RuntimeError("REINFOLIB_API_KEY is not set")
    url = f"{BASE}/{endpoint}?{urllib.parse.urlencode(params)}"
    for attempt in range(attempts):
        try:
            req = urllib.request.Request(url, headers={"Ocp-Apim-Subscription-Key": key, "User-Agent": "RealEstateAIAnalyzer/0.2"})
            with urllib.request.urlopen(req, timeout=45) as response:
                payload = json.load(response)
            if not isinstance(payload, dict):
                raise ValueError("API response must be a JSON object")
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt + 1 == attempts:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt + 1 == attempts:
                raise
        time.sleep((2**attempt) + random.random())
    raise RuntimeError("unreachable")

def main() -> None:
    # Default scope is intentionally small; expand via workflow matrix after validating quotas.
    data = request("XIT001", {"year": os.environ.get("REINFOLIB_YEAR", "2025"), "area": os.environ.get("REINFOLIB_AREA", "13")})
    payload = {"schemaVersion": 1, "fetchedAt": datetime.now(timezone.utc).isoformat(), "source": "MLIT XIT001", "data": data}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUT.with_suffix(".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    temp.replace(OUT)

if __name__ == "__main__": main()
