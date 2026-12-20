import "./prepare-ocr.mjs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root=dirname(dirname(fileURLToPath(import.meta.url))),env={...process.env};
if(process.platform==="win32")env.NEXT_TEST_WASM_DIR=join(root,"node_modules","@next","swc-wasm-nodejs");
const cli=join(root,"node_modules","next","dist","bin","next");
const result=spawnSync(process.execPath,[cli,"dev",...(process.platform==="win32"?["--webpack"]:[]),...process.argv.slice(2)],{cwd:root,env,stdio:"inherit"});process.exit(result.status??1);
