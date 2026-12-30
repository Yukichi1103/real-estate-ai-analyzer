#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod windows_protection;

const PROTECTED_PREFIX: &str = "REA-DPAPI-1\n";
const PROTECTED_LIMIT: usize = 110 * 1024 * 1024;

fn encode_workspace(raw: &str) -> Result<String, String> {
    valid_workspace(raw)?;
    #[cfg(windows)]
    {
        let encrypted = windows_protection::protect(raw.as_bytes())?;
        return Ok(format!("{PROTECTED_PREFIX}{}", STANDARD.encode(encrypted)));
    }
    #[cfg(not(windows))]
    Err("暗号化台帳にはWindowsが必要です。".into())
}

fn decode_workspace(raw: &str) -> Result<String, String> {
    let decoded = if let Some(encoded) = raw.strip_prefix(PROTECTED_PREFIX) {
        #[cfg(windows)]
        {
            let bytes = STANDARD.decode(encoded).map_err(|_| "バックアップの形式が無効です。")?;
            String::from_utf8(windows_protection::unprotect(&bytes)?)
                .map_err(|_| "バックアップの形式が無効です。")?
        }
        #[cfg(not(windows))]
        {
            let _ = encoded;
            return Err("暗号化台帳にはWindowsが必要です。".into());
        }
    } else {
        raw.to_owned()
    };
    valid_workspace(&decoded)?;
    Ok(decoded)
}

use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::Value;
use std::{fs, io::{Read, Write}, path::{Path, PathBuf}, time::Duration};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const WORKSPACE_LIMIT: usize = 80 * 1024 * 1024;
const LAND_LIMIT: usize = 32 * 1024 * 1024;
const LAND_ORIGIN: &str = "https://yukichi1103.github.io/real-estate-ai-analyzer/data/";
const ALLOWED_FIELDS: &[&str] = &[
    "propertyName","room","address","nearestStation","walkMinutes","salePrice","currentRent",
    "askingRent","managementFee","managementCompany","repairReserve","exclusiveArea","builtDate",
    "layout","structure","buildingShare","landShare","propertyTax","propertyTaxCombined",
    "annualTaxUnspecified","wallArea","insideArea","builtAge",
];

fn data_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join(name))
}

fn read_if_present(path: &Path, limit: usize) -> Result<Option<String>, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    let mut raw = String::new();
    file.take(limit as u64 + 1).read_to_string(&mut raw).map_err(|e| e.to_string())?;
    if raw.len() > limit { return Err("ファイルが制限容量を超えています。".into()); }
    Ok(Some(raw))
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or("保存先が無効です。")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}

fn fields_only(value: &Value, allowed: &[&str]) -> bool {
    value.as_object().is_some_and(|map| map.keys().all(|key| allowed.contains(&key.as_str())))
}
fn text(value: &Value, limit: usize) -> bool {
    value.as_str().is_some_and(|v| v.len() <= limit)
}

fn valid_workspace(raw: &str) -> Result<(), String> {
    let invalid = || "このファイルは架空資料専用の台帳バックアップ形式ではありません。".to_string();
    if raw.len() > WORKSPACE_LIMIT { return Err("台帳全体の容量は80 MiBまでです。".into()); }
    let state: Value = serde_json::from_str(raw).map_err(|_| invalid())?;
    if !fields_only(&state, &["version","scope","listings","managers","rent"]) ||
        state["version"].as_u64() != Some(1) || state["scope"].as_str() != Some("synthetic-demo") { return Err(invalid()); }
    let listings = state["listings"].as_array().ok_or_else(invalid)?;
    let managers = state["managers"].as_array().ok_or_else(invalid)?;
    if listings.len() > 100 || managers.len() > 500 { return Err(invalid()); }
    for listing in listings {
        if !fields_only(listing, &["id","fields","fileName","fileType","fileBytes","pages","managerId","registered","updated","terms","absent","evidence"]) ||
            !fields_only(&listing["fields"], ALLOWED_FIELDS) ||
            !listing["fields"].as_object().unwrap().values().all(|v| text(v, 1000)) ||
            !["id","fileName","fileType","managerId","registered","updated"].iter().all(|key| text(&listing[*key], 512)) ||
            !matches!(listing["pages"].as_u64(), Some(1..=12)) { return Err(invalid()); }
        if let Some(evidence) = listing.get("evidence") {
            if !fields_only(evidence, ALLOWED_FIELDS) { return Err(invalid()); }
            for (key, field) in evidence.as_object().unwrap() {
                if !fields_only(field, &["value","raw","location","region"]) ||
                    !text(&field["value"], 1000) || field["value"] != listing["fields"][key.as_str()] ||
                    !text(&field["location"], 240) || field.get("raw").is_some_and(|raw| !text(raw, 6000)) {
                    return Err(invalid());
                }
                if let Some(region) = field.get("region") {
                    let keys = ["x","y","width","height"];
                    if !fields_only(region, &keys) || !keys.iter().all(|key|
                        region[*key].as_f64().is_some_and(|number| (0.0..=1.0).contains(&number))) {
                        return Err(invalid());
                    }
                }
            }
        }
        if let Some(absent) = listing.get("absent") {
            if !absent.as_array().is_some_and(|items| items.len() <= ALLOWED_FIELDS.len() &&
                items.iter().all(|key| key.as_str().is_some_and(|key| ALLOWED_FIELDS.contains(&key)))) {
                return Err(invalid());
            }
        }
        if let Some(terms) = listing.get("terms") {
            let yen = |value: &Value| value.as_u64().is_some_and(|amount| amount <= 9_007_199_254_740_991);
            if !fields_only(terms, &["price","evaluations","notes"]) ||
                terms.get("price").is_some_and(|value| !yen(value) || value.as_u64() == Some(0)) ||
                terms.get("notes").is_some_and(|value| !text(value, 8000)) { return Err(invalid()); }
            if let Some(evaluations) = terms.get("evaluations") {
                if !fields_only(evaluations, &["SBJ","滋賀","UI","楽天"]) { return Err(invalid()); }
                for evaluation in evaluations.as_object().unwrap().values() {
                    if !fields_only(evaluation, &["amount","checked"]) ||
                        evaluation.get("amount").is_some_and(|value| !yen(value)) ||
                        evaluation.get("checked").is_some_and(|value| !text(value, 10)) { return Err(invalid()); }
                }
            }
        }
        let encoded = listing["fileBytes"].as_str().ok_or_else(invalid)?;
        if encoded.len() > 28 * 1024 * 1024 { return Err(invalid()); }
        let bytes = STANDARD.decode(encoded).map_err(|_| invalid())?;
        let name = listing["fileName"].as_str().unwrap().to_lowercase();
        let signature = if name.ends_with(".pdf") { bytes.starts_with(b"%PDF-") }
            else if name.ends_with(".xlsx") { bytes.starts_with(b"PK\x03\x04") }
            else if name.ends_with(".png") { bytes.starts_with(b"\x89PNG\r\n\x1a\n") }
            else if name.ends_with(".jpg") || name.ends_with(".jpeg") { bytes.starts_with(&[0xff,0xd8,0xff]) }
            else { false };
        if !signature || bytes.len() > 20 * 1024 * 1024 { return Err(invalid()); }
    }
    for manager in managers {
        let keys = ["id","name","phone","email","address","notes"];
        if !fields_only(manager,&keys) || !keys.iter().all(|key| text(&manager[*key], 4000)) { return Err(invalid()); }
    }
    if !state["rent"].is_null() {
        let rent = &state["rent"];
        if !fields_only(rent,&["loaded","records"]) || !text(&rent["loaded"], 32) { return Err(invalid()); }
        let rows = rent["records"].as_array().ok_or_else(invalid)?;
        if rows.len() > 10000 { return Err(invalid()); }
        for row in rows {
            if !fields_only(row,&["area","station","walk","layout","sqm","age","structure","month","rent","kind","source","lat","lon"]) ||
                !["area","station","layout","structure","month","kind","source"].iter().all(|key| text(&row[*key],1000)) ||
                !["walk","sqm","age","rent"].iter().all(|key| row[*key].as_f64().is_some_and(|v| v>=0.0)) { return Err(invalid()); }
        }
    }
    Ok(())
}

#[tauri::command]
fn load_demo_workspace(app: AppHandle) -> Result<Option<String>,String> {
    load_workspace_file(&data_path(&app,"demo-workspace.json")?)
}

fn load_workspace_file(path: &Path) -> Result<Option<String>,String> {
    let Some(saved) = read_if_present(path, PROTECTED_LIMIT)? else { return Ok(None); };
    let raw = decode_workspace(&saved)?;
    if !saved.starts_with(PROTECTED_PREFIX) {
        atomic_write(path, encode_workspace(&raw)?.as_bytes())?;
    }
    Ok(Some(raw))
}

#[tauri::command]
fn save_demo_workspace(app: AppHandle, raw: String) -> Result<(),String> {
    atomic_write(&data_path(&app,"demo-workspace.json")?,encode_workspace(&raw)?.as_bytes())
}

#[tauri::command]
fn restore_demo_workspace(app: AppHandle, raw: String) -> Result<String,String> {
    if raw.len() > PROTECTED_LIMIT { return Err("バックアップの容量を超えています。".into()); }
    let decoded = decode_workspace(&raw)?;
    save_demo_workspace(app, decoded.clone())?;
    Ok(decoded)
}

#[tauri::command]
fn delete_demo_workspace(app: AppHandle) -> Result<(),String> {
    match fs::remove_file(data_path(&app,"demo-workspace.json")?) {
        Ok(())=>Ok(()), Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(()), Err(e)=>Err(e.to_string()),
    }
}

#[tauri::command]
async fn save_desktop_file(app: AppHandle, kind: String, encoded: String) -> Result<bool,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (name, extension) = match kind.as_str() {
            "backup" => ("REA-架空台帳バックアップ.reabak","reabak"),
            "pdf" => ("投資試算.pdf","pdf"),
            "xlsx" => ("投資試算.xlsx","xlsx"),
            _ => return Err("対応しない形式です。".into()),
        };
        if encoded.len() > 110*1024*1024 {return Err("出力ファイルが容量制限を超えています。".into());}
        let mut bytes = STANDARD.decode(encoded).map_err(|_| "出力データが無効です。".to_string())?;
        if kind=="backup" {
            bytes = encode_workspace(std::str::from_utf8(&bytes).map_err(|_| "バックアップの形式が無効です。")?)?.into_bytes();
        } else if (kind=="pdf" && !bytes.starts_with(b"%PDF-")) || (kind=="xlsx" && !bytes.starts_with(b"PK\x03\x04")) {
            return Err("出力ファイルの形式が無効です。".into());
        }
        let Some(path)=app.dialog().file().add_filter(extension,&[extension]).set_file_name(name).blocking_save_file() else {return Ok(false);};
        let path = path.into_path().map_err(|e|e.to_string())?;
        if !path.extension().and_then(|v|v.to_str()).is_some_and(|v|v.eq_ignore_ascii_case(extension)) {
            return Err(format!("保存先には .{extension} を指定してください。"));
        }
        atomic_write(&path,&bytes)?;
        Ok(true)
    }).await.map_err(|e|e.to_string())?
}

fn land_name(kind:&str) -> Result<&'static str,String> {
    match kind {
        "land-prices"=>Ok("land-prices.json"), "land-survey"=>Ok("land-survey.json"),
        _=>Err("対象外のデータです。".into()),
    }
}
fn land_version(raw:&str) -> Result<String,String> {
    let val:Value=serde_json::from_str(raw).map_err(|e|e.to_string())?;
    let date=val["asOf"].as_str().ok_or("地価の基準日がありません。")?;
    let points=val["points"].as_array().ok_or("地点がありません。")?;
    if date.len()!=10 || points.is_empty() || points.len()>100000 || !val["fetchedAt"].is_string() ||
        !points.iter().all(|p| p["address"].is_string() && p["lat"].is_number() && p["lon"].is_number() &&
            p["pricePerSqm"].as_u64().is_some_and(|n|n>0) && p["history"].is_array()) {
        return Err("地価データの形式が無効です。".into());
    }
    Ok(date.into())
}
#[tauri::command]
fn read_cached_land(app: AppHandle, kind:String) -> Result<Option<String>,String> {
    let raw=read_if_present(&data_path(&app,land_name(&kind)?)?,LAND_LIMIT)?;
    if let Some(ref s)=raw {land_version(s)?;}
    Ok(raw)
}
#[tauri::command]
async fn refresh_cached_land(app: AppHandle, kind:String) -> Result<String,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let name=land_name(&kind)?;
        let mut raw=String::new();
        reqwest::blocking::Client::builder().timeout(Duration::from_secs(40))
            .redirect(reqwest::redirect::Policy::none()).build().map_err(|e|e.to_string())?
            .get(format!("{LAND_ORIGIN}{name}")).send().and_then(|r|r.error_for_status())
            .map_err(|e|e.to_string())?.take(LAND_LIMIT as u64+1).read_to_string(&mut raw).map_err(|e|e.to_string())?;
        if raw.len()>LAND_LIMIT {return Err("地価データの容量制限を超えています。".into());}
        let version=land_version(&raw)?;
        let path=data_path(&app,name)?;
        if let Some(old)=read_if_present(&path,LAND_LIMIT)? {
            if land_version(&old).is_ok_and(|v|v>version) {return Ok(old);}
        }
        atomic_write(&path,raw.as_bytes())?;
        Ok(raw)
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn print_desktop_page(window:WebviewWindow) -> Result<(),String> {
    window.print().map_err(|e|e.to_string())
}
fn main() {
    tauri::Builder::default().plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![load_demo_workspace,save_demo_workspace,restore_demo_workspace,delete_demo_workspace,save_desktop_file,
            read_cached_land,refresh_cached_land,print_desktop_page])
        .run(tauri::generate_context!())
        .expect("Real Estate AI Analyzer could not start");
}


#[cfg(all(test, windows))]
mod workspace_tests {
    use super::*;

    #[test]
    fn migrates_only_valid_plaintext_and_preserves_unreadable_files() {
        const DATA: &str = r#"{"version":1,"scope":"synthetic-demo","listings":[],"managers":[],"rent":null}"#;
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("workspace.json");
        atomic_write(&file, DATA.as_bytes()).unwrap();
        assert_eq!(load_workspace_file(&file).unwrap().as_deref(), Some(DATA));
        let protected = fs::read_to_string(&file).unwrap();
        assert!(protected.starts_with(PROTECTED_PREFIX));
        assert!(!protected.contains("synthetic-demo"));
        assert_eq!(load_workspace_file(&file).unwrap().as_deref(), Some(DATA));
        let damaged = format!("{PROTECTED_PREFIX}invalid");
        atomic_write(&file, damaged.as_bytes()).unwrap();
        assert!(load_workspace_file(&file).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), damaged);
    }
}
