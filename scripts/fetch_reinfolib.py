"""Fetch validated XIT001 transactions without exposing the API key."""
from __future__ import annotations
import json, os, random, re, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE="https://www.reinfolib.mlit.go.jp/ex-api/external"
OUT=Path(__file__).resolve().parents[1]/"public"/"data"/"transactions.json"
SOURCE_URL="https://www.reinfolib.mlit.go.jp/help/apiManual/xit001/"

def request(endpoint:str,params:dict[str,str],attempts:int=4)->dict:
    key=os.environ.get("REINFOLIB_API_KEY","").strip()
    if not key: raise RuntimeError("REINFOLIB_API_KEY is not set")
    url=f"{BASE}/{endpoint}?{urllib.parse.urlencode(params)}"
    for attempt in range(attempts):
        try:
            req=urllib.request.Request(url,headers={"Ocp-Apim-Subscription-Key":key,"User-Agent":"RealEstateAIAnalyzer/0.3"})
            with urllib.request.urlopen(req,timeout=60) as response: payload=json.load(response)
            if not isinstance(payload,dict): raise ValueError("API response must be a JSON object")
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code not in (429,500,502,503,504) or attempt+1==attempts: raise
        except (urllib.error.URLError,TimeoutError):
            if attempt+1==attempts: raise
        time.sleep((2**attempt)+random.random())
    raise RuntimeError("unreachable")

def number(value:object)->float|None:
    match=re.search(r"[\d.]+",str(value or "").replace(",",""))
    return float(match.group()) if match else None

def property_type(value:object)->str|None:
    name=str(value or "")
    if "中古マンション" in name or "区分所有" in name:return "used-condo"
    if "土地と建物" in name:return "used-house"
    if name in ("宅地(土地)","土地") or ("土地" in name and "建物" not in name):return "land"
    return None

def normalize(raw:dict,index:int,fetched_at:str)->dict|None:
    price,area=number(raw.get("TradePrice")),number(raw.get("Area"));kind=property_type(raw.get("Type"))
    if not price or not area or not kind:return None
    unit=number(raw.get("UnitPrice")) or price/area;tsubo=number(raw.get("PricePerUnit")) or unit*3.305785;built=number(raw.get("BuildingYear"))
    return {"id":f"xit001-{raw.get('MunicipalityCode','unknown')}-{raw.get('DistrictCode',index)}-{index}","propertyType":kind,"typeLabel":raw.get("Type") or "未取得","prefecture":raw.get("Prefecture") or "未取得","city":raw.get("Municipality") or "未取得","district":raw.get("DistrictName") or "未取得","municipalityCode":raw.get("MunicipalityCode") or "","price":round(price),"areaSqm":area,"pricePerSqm":round(unit),"pricePerTsubo":round(tsubo),"buildingYear":round(built) if built else None,"floorPlan":raw.get("FloorPlan") or None,"structure":raw.get("Structure") or None,"station":raw.get("NearestStation") or None,"stationMinutes":number(raw.get("TimeToNearestStation")),"period":raw.get("Period") or "未取得","cityPlanning":raw.get("CityPlanning") or None,"priceCategory":raw.get("PriceCategory") or "不動産取引価格情報","fetchedAt":fetched_at}

def main()->None:
    year=os.environ.get("REINFOLIB_YEAR","2025");area=os.environ.get("REINFOLIB_AREA","13").zfill(2);quarter=os.environ.get("REINFOLIB_QUARTER","").strip()
    params={"year":year,"area":area,"priceClassification":"01","language":"ja"}
    if quarter:params["quarter"]=quarter
    raw=request("XIT001",params);rows=raw.get("data")
    if not isinstance(rows,list):raise ValueError("XIT001 response has no data array; previous data preserved")
    fetched_at=datetime.now(timezone.utc).isoformat();records=[item for i,row in enumerate(rows) if isinstance(row,dict) and (item:=normalize(row,i,fetched_at))]
    if rows and not records:raise ValueError("No supported valid records; previous data preserved")
    payload={"schemaVersion":2,"status":"available" if records else "unavailable","fetchedAt":fetched_at,"source":"国土交通省 不動産情報ライブラリ XIT001（不動産取引価格情報）","sourceUrl":SOURCE_URL,"query":{"year":year,"area":area,"quarter":quarter or None,"priceClassification":"01"},"count":len(records),"records":records}
    OUT.parent.mkdir(parents=True,exist_ok=True);temp=OUT.with_suffix(".tmp");temp.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":")),encoding="utf-8");temp.replace(OUT)
    print(f"validated {len(records)} transaction records for area={area}, year={year}")

if __name__=="__main__":main()
