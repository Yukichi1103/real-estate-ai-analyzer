import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const excluded = /(?:^|\/)(?:private|uploads|\.env(?:\..*)?|financial-institutions[^/]*|demo-workspace\.json)(?:\/|$)/i;
const credential = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bgh[pousr]_[a-z0-9]{30,}\b|\bgithub_pat_[a-z0-9_]{30,}\b|\bAKIA[A-Z0-9]{16}\b/i;
async function check(directory) {
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    const path = join(directory,entry.name);
    if (excluded.test(path.replaceAll("\\","/"))) throw Error("Private path in public output: "+path);
    if (entry.isDirectory()) await check(path);
    else if (!entry.isFile()) throw Error("Unexpected output entry: "+path);
    else if (/\.(?:html|js|json|txt|css|map)$/i.test(entry.name) && credential.test(await readFile(path,"utf8")))
      throw Error("Possible credential in public output: "+path);
  }
}
await check("out");
