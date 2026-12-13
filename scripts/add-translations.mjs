// Merge translations into a dictionary, keeping keys sorted.
// Usage: node scripts/add-translations.mjs tr path/to/new.json
import { readFileSync, writeFileSync } from "node:fs";

const [lang, file] = process.argv.slice(2);
if (!lang || !file) {
  console.error("Usage: node scripts/add-translations.mjs <lang> <new-entries.json>");
  process.exit(1);
}
const dictPath = new URL(`../src/i18n/${lang}.json`, import.meta.url);
const dict = JSON.parse(readFileSync(dictPath, "utf8"));
const add = JSON.parse(readFileSync(file, "utf8"));
let added = 0;
for (const [k, v] of Object.entries(add)) {
  if (!(k in dict)) added++;
  dict[k] = v;
}
const sorted = Object.fromEntries(Object.entries(dict).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
writeFileSync(dictPath, JSON.stringify(sorted, null, 2) + "\n");
console.log(`${lang}: ${added} added, ${Object.keys(sorted).length} total`);
