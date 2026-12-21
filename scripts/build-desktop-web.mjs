import { spawnSync } from "node:child_process";

const env = { ...process.env };
delete env.NEXT_PUBLIC_BASE_PATH;
const result = spawnSync(process.execPath, ["scripts/build.mjs"], { env, stdio: "inherit" });
process.exit(result.status ?? 1);
