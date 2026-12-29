// renderer.json from a folder of built renderers: node tools/pin-renderer.mjs <folder> <version> <address they are served from>
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [folder, version, from] = process.argv.slice(2),
  files = {};
for (const f of readdirSync(folder)
  .filter((x) => x.endsWith(".machine"))
  .sort()) {
  const name = "vigil-bake-" + f.slice(0, -".machine".length),
    program = readFileSync(join(folder, name));
  files[readFileSync(join(folder, f), "utf8").trim()] = {
    name,
    sha256: createHash("sha256").update(program).digest("hex"),
    bytes: program.length,
  };
}
if (!Object.keys(files).length) throw new Error("no renderer in " + folder);
console.log(JSON.stringify({ version, from, files }, null, 2));
