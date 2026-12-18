import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env };
if (process.platform === "win32") env.NEXT_TEST_WASM_DIR = join(root, "node_modules", "@next", "swc-wasm-nodejs");
const cli = join(root, "node_modules", "next", "dist", "bin", "next");
const result = spawnSync(process.execPath, [cli, "build", ...(process.platform === "win32" ? ["--webpack"] : [])], { cwd: root, env, stdio: "inherit" });
process.exit(result.status ?? 1);
