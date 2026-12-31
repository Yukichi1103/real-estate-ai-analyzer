import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as pause } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { unzipSync, strFromU8 } from "fflate";

const executable=resolve(process.argv[2] || "windows-qa/RealEstateAIAnalyzer.exe");
const output=resolve("test-results/windows-desktop");
await mkdir(output,{recursive:true});
const log=[];
let app,browser,page;


async function stop(graceful=false) {
  if(app?.exitCode===null) {
    const exited=new Promise((done)=>app.once("exit",done));
    if (graceful) {
      execFileSync("powershell.exe",["-NoProfile","-Command",`if (!(Get-Process -Id ${app.pid}).CloseMainWindow()) { exit 1 }`],
        {timeout:5000,windowsHide:true});
      await Promise.race([exited,pause(10000)]);
      expect(app.exitCode).toBe(0);
    } else {
      app.kill();
      await Promise.race([exited,pause(5000)]);
    }
  }
  await browser?.close().catch(()=>{});
  app=null;browser=null;page=null;
}

async function launch() {
  const profile=await mkdtemp(resolve(tmpdir(),"rea-webview-"));
  const browserLog=resolve(output,"webview2.log");
  app=spawn(executable,[],{stdio:["ignore","pipe","pipe"],env:{
    ...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=0 --enable-logging --log-file="${browserLog}"`,
    WEBVIEW2_USER_DATA_FOLDER:profile,
    CHROME_LOG_FILE:browserLog,
  }});
  let startupError;
  app.on("error",(error)=>{startupError=error;});
  for(const stream of [app.stdout,app.stderr]) stream.on("data",(chunk)=>log.push(chunk.toString()));
  let endpoint;
  for(let n=0;n<120;n++){
    if(startupError) throw startupError;
    if(app.exitCode!==null) throw Error("Application exited "+app.exitCode);
    try {
      for(const directory of [profile,resolve(profile,"EBWebView")]) {
        const port=Number((await readFile(resolve(directory,"DevToolsActivePort"),"utf8").catch(()=>"")).split(/\r?\n/)[0]);
        if(!Number.isInteger(port) || port<1 || port>65535)continue;
        const address="http://127.0.0.1:"+port;
        const response=await fetch(address+"/json/version",{signal:AbortSignal.timeout(1000)});
        if(response.ok) {endpoint=address;break;}
      }
      if(endpoint)break;
    } catch { /* WebView2 starts asynchronously */ }
    if(n===119) {
      const diagnostic=execFileSync("powershell.exe",["-NoProfile","-Command",
        "Get-Process RealEstateAIAnalyzer,msedgewebview2 -ErrorAction SilentlyContinue | Select-Object ProcessName,Id,SessionId,MainWindowTitle | Out-String; Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -in (Get-Process msedgewebview2 -ErrorAction SilentlyContinue).Id } | Select-Object LocalAddress,LocalPort,OwningProcess | Out-String"],
        {encoding:"utf8",timeout:10000,windowsHide:true});
      const flags=execFileSync("powershell.exe",["-NoProfile","-Command",[
        `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue`,
        "Select-Object ProcessId,ParentProcessId,@{n='HasQaDebugFlag';e={$_.CommandLine -match 'remote-debugging-port=0'}},@{n='HasQaProfile';e={$_.CommandLine -match 'rea-webview-'}}",
        "Format-Table -AutoSize | Out-String",
      ].join(" | ")],{encoding:"utf8",timeout:10000,windowsHide:true});
      const native=execFileSync("powershell.exe",["-NoProfile","-File","scripts/probe-windows-qa-window.ps1","-ProcessId",String(app.pid)],
        {encoding:"utf8",timeout:20000,windowsHide:true});
      console.error(diagnostic+flags+native);
      log.push(diagnostic+flags+native);
      throw Error("WebView2 debugging endpoint did not respond within 60 seconds");
    }
    await pause(500);
  }
  browser=await chromium.connectOverCDP(endpoint,{timeout:20000});
  const context=browser.contexts()[0];
  page=context.pages()[0] ?? await context.waitForEvent("page",{timeout:15000});
  page.on("pageerror",(error)=>log.push(error.message));
  page.on("console",(event)=>{if(event.type()==="error")log.push(event.text());});
  await context.route("**/*",(route)=>{
    const url=new URL(route.request().url());
    return ["http:","https:"].includes(url.protocol) && !["tauri.localhost","ipc.localhost","localhost","127.0.0.1"].includes(url.hostname)
      ? route.abort("internetdisconnected") : route.continue();
  });
  await page.reload({waitUntil:"domcontentloaded",timeout:25000});
  await expect(page.getByText(/Windows版デモ専用/)).toBeVisible({timeout:25000});
  return page;
}
function workspaceIcon() {
  return page.getByText("Windows版の架空台帳・バックアップ",{exact:true});
}
async function backupStatus(text) {
  await expect(page.getByText(text,{exact:true})).toBeVisible({timeout:15000});
}
const invoke=(command,args)=>page.evaluate(({command,args})=>window.__TAURI_INTERNALS__.invoke(command,args),{command,args});
try {
  await launch();
  await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
  const pdf=await PDFDocument.create();
  const png=await pdf.embedPng(await readFile("e2e/fixtures/windows-synthetic-sale.png"));
  pdf.addPage([725,392]).drawImage(png,{x:0,y:0,width:725,height:392});
  await page.getByLabel("販売図面ファイル").setInputFiles({name:"架空検証.pdf",mimeType:"application/pdf",buffer:Buffer.from(await pdf.save())});
  await expect(page.getByText(/OCR.*行スコア/).first()).toBeVisible({timeout:55000});
  const draft=page.getByText("架空検証.pdf ／ 要確認",{exact:true}).locator("..");
  await expect(draft.getByRole("textbox",{name:"販売価格（円）",exact:true})).toHaveValue(/2400\s*万\s*円/);
  for(const [label,value] of Object.entries({物件名:"架空検証住戸",所在地:"東京都千代田区丸の内1丁目",
    "現在賃料（月額・円）":"120000円","管理費（月額・円）":"8000円","修繕積立金（月額・円）":"10000円","固定資産税（年額・円）":"24000円"})){
    await draft.getByRole("textbox",{name:label,exact:true}).fill(value);
  }
  await draft.getByLabel("販売価格（円）を確認",{exact:true}).check();
  await draft.getByLabel("顧客への販売価格（円）",{exact:true}).fill("24000000");
  await draft.getByLabel("SBJの台帳評価額（円）").fill("12000000");
  await draft.getByLabel("原本と照合し、入力した項目を承認する").check();
  await page.getByRole("button",{name:"承認済み物件を台帳へ登録"}).click();
  const property=page.locator("#step-2 > fieldset");
  await property.getByLabel("購入年月").fill("2027-01");
  await property.getByLabel("購入諸費用（円）").fill("100000");
  await page.getByLabel("年収（円）",{exact:true}).fill("6000000");
  await page.getByLabel("既存借入の年間返済額（円）").fill("0");
  await page.getByLabel("SBJ評価額（円）").fill("12000000");
  await page.getByLabel("年利（%）").fill("0");
  await page.getByLabel("融資期間（年）").fill("10");
  await expect(page.locator("#step-4").getByRole("row",{name:/月間収支/}).getByRole("cell").last()).toHaveText("0円");
  await page.getByText("架空検証住戸の税務条件",{exact:true}).click();
  await page.getByLabel("建物取得価額（円）",{exact:true}).fill("12000000");
  await page.getByLabel("確認した耐用年数",{exact:true}).fill("30");
  await page.getByLabel("年間必要経費（利息・償却を除く）",{exact:true}).fill("240000");
  await page.getByLabel("土地取得借入利息の割合（%）",{exact:true}).fill("50");
  const taxRow=page.locator("#step-7").getByRole("row",{name:/^1戸/});
  await expect(taxRow.getByRole("cell").first()).toHaveText(/^[0-9,]+円$/);
  const taxBefore=await taxRow.getByRole("cell").first().textContent();
  await page.getByLabel("年収（円）",{exact:true}).fill("8000000");
  await expect(taxRow.getByRole("cell").first()).not.toHaveText(taxBefore);
  await page.getByLabel("年収（円）",{exact:true}).fill("6000000");
  await expect(page.getByText("国土数値情報 地価公示 2026年",{exact:true})).toBeVisible({timeout:30000});
  await expect(page.getByText("国土数値情報 都道府県地価調査 2026年",{exact:true})).toBeVisible();
  await expect(page.getByText(/35年後の想定家賃（築古比較による参考） 算定不能/)).toBeVisible();
  await page.getByText("管理会社マスター",{exact:true}).click();
  await page.getByLabel("管理会社名",{exact:true}).fill("架空の管理会社");
  await page.getByRole("button",{name:"管理会社を保存"}).click();
  await workspaceIcon().click();
  await page.getByLabel("架空資料だけを扱い、実在顧客情報を含めないことを確認しました").check();
  await page.getByRole("button",{name:"架空台帳を保存",exact:true}).click();
  await backupStatus("架空台帳をこのWindows端末に保存しました。");
  const snapshot=await invoke("load_demo_workspace");
  const persisted=JSON.parse(snapshot);
  expect(persisted.managers[0].name).toBe("架空の管理会社");
  expect(persisted.listings[0].fileName).toBe("架空検証.pdf");
  expect(persisted.listings[0].terms?.evaluations?.SBJ?.amount).toBe(12000000);
  expect(snapshot).not.toContain("6000000");

  // Validate render output in the native WebView while leaving the real Windows save dialog untouched.
  await page.evaluate(()=>{
    const original=URL.createObjectURL.bind(URL);
    window.qaExports=[];
    URL.createObjectURL=(blob)=>{
      const url=original(blob);
      if(["application/pdf","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(blob.type)) window.qaExports.push({url,type:blob.type});
      return url;
    };
  });
  const controls=page.locator(".salesPrintControls");
  for(const box of await controls.getByRole("checkbox").all()) await box.uncheck();
  await controls.getByLabel("繰り上げ返済",{exact:true}).check();
  for(const orientation of ["portrait","landscape"]){
    await controls.getByLabel("用紙の向き").selectOption(orientation);
    for(const [button,extension] of [["PDF出力","pdf"],["Excel出力","xlsx"]]){
      const n=await page.evaluate(()=>window.qaExports.length);
      await controls.getByRole("button",{name:button,exact:true}).click();
      await expect.poll(()=>page.evaluate(()=>window.qaExports.length),{timeout:25000}).toBe(n+1);
      const data=await page.evaluate(async()=>{
        const response=await fetch(window.qaExports.at(-1).url);
        return Array.from(new Uint8Array(await response.arrayBuffer()));
      });
      const bytes=Uint8Array.from(data);
      await writeFile(resolve(output,orientation+"."+extension),bytes);
      if(extension==="pdf"){
        const size=(await PDFDocument.load(bytes)).getPage(0).getSize();
        expect(size.width>size.height).toBe(orientation==="landscape");
      }else{
        const parts=unzipSync(bytes);
        expect(strFromU8(parts["xl/worksheets/sheet1.xml"])).toContain('paperSize="9" orientation="'+orientation+'"');
      }
    }
  }
  await page.screenshot({path:resolve(output,"windows-app.png"),fullPage:true});
  await stop(true);

  await launch();
  await expect(page.getByLabel("年収（円）",{exact:true})).toHaveValue("");
  await workspaceIcon().click();
  await page.getByLabel("架空資料だけを扱い、実在顧客情報を含めないことを確認しました").check();
  await page.getByRole("button",{name:"保存済み台帳を開く"}).click();
  await backupStatus("保存した架空台帳を再表示しました。");
  await expect(page.getByLabel("台帳から選択").locator("option")).toHaveText(["手入力","架空検証住戸"]);
  await page.getByLabel("台帳から選択").selectOption({label:"架空検証住戸"});
  await expect(page.locator("#step-2 > fieldset").getByLabel("顧客への販売価格（円）",{exact:true})).toHaveValue("24000000");
  await expect(page.getByLabel("SBJ評価額（円）")).toHaveValue("12000000");
  await expect(invoke("save_demo_workspace",{raw:JSON.stringify({...persisted,customer:{salary:1}})})).rejects.toBeTruthy();
  await invoke("delete_demo_workspace");
  expect(await invoke("load_demo_workspace")).toBeNull();
  await expect(invoke("restore_demo_workspace",{raw:"REA-DPAPI-1\ninvalid"})).rejects.toBeTruthy();
  expect(await invoke("load_demo_workspace")).toBeNull();
  expect(await invoke("restore_demo_workspace",{raw:snapshot})).toBe(snapshot);
  expect(JSON.parse(await invoke("load_demo_workspace")).listings).toHaveLength(1);
  await invoke("delete_demo_workspace");
  await stop(true);
  console.log("Windows native QA: extracted launch, OCR PDF, offline assets and cash flow, native persistence and restart, backup schema/restore/delete, generated A4 PDF and XLSX.");
}catch(error){
  if(page) await page.screenshot({path:resolve(output,"failure.png"),fullPage:true,timeout:5000}).catch(()=>{});
  await writeFile(resolve(output,"error.log"),String(error.stack || error)+"\n"+log.join("\n"));
  throw error;
}finally{
  await stop();
}
