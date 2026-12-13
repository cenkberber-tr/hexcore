// Lists t()/tk() keys used in src/ that are missing from each dictionary,
// and dictionary entries no longer used. Exits 1 if anything is missing.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";

const root = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__") walk(p);
    }
    else if ([".ts", ".tsx"].includes(extname(p))) files.push(p);
  }
})(root);

// Matches t("...") / tk("...") with double-quoted literals (escaped quotes allowed).
const re = /\bt[k]?\(\s*"((?:[^"\\]|\\.)*)"/g;
const used = new Set();
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(re)) used.add(JSON.parse(`"${m[1]}"`));
}

// --prune removes entries that are no longer used anywhere.
const prune = process.argv.includes("--prune");

let failed = false;
for (const lang of ["tr"]) {
  const dictPath = join(root, "i18n", `${lang}.json`);
  const dict = JSON.parse(readFileSync(dictPath, "utf8"));
  const missing = [...used].filter((k) => !(k in dict)).sort();
  const unused = Object.keys(dict).filter((k) => !used.has(k)).sort();
  if (prune && unused.length) {
    for (const k of unused) delete dict[k];
    writeFileSync(dictPath, JSON.stringify(dict, null, 2) + "\n");
    console.log(`${lang}: pruned ${unused.length} unused entries`);
    unused.length = 0;
  }
  console.log(`${lang}: ${used.size} keys used, ${missing.length} missing, ${unused.length} unused`);
  for (const k of missing) console.log(`  missing: ${JSON.stringify(k)}`);
  for (const k of unused) console.log(`  unused:  ${JSON.stringify(k)}`);
  if (missing.length) failed = true;
}
process.exit(failed ? 1 : 0);
