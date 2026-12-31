// Lists the client's interface art the app draws (src-tauri/base_art.txt), for Hexcore to keep in its data
// folder ahead of time (src-tauri/src/art.rs). Fixed addresses are read out of the source; one with a part
// that varies (`emblem_level_${n}.png`) takes every file of that shape in its folder on CommunityDragon.
//   node scripts/base-art.mjs           writes the list anew
//   node scripts/base-art.mjs --sizes   also adds up how large it all is
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ART = /\.(?:png|jpe?g|webp|svg|webm)$/i;
/** Folders whose files are many and each seldom seen: they are kept once they were. */
const LEAVE = /^plugins\/rcp-be-lol-game-data\/|\/video\/spells\//;
/** A shape that fits more than this isn't a set of states. */
const MOST = 400;
/** Films are large: only those from the lobby to the draft come ahead, the rest are kept once they played. */
const FILMS = /\/videos\/(?:timer-|find-match-button)|\/position-assignment/;

const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) f.name !== "__tests__" && walk(p);
    else if (/\.tsx?$/.test(f.name)) files.push(p);
  }
})("src");
const parsed = files.map((f) => ({ env: {}, tree: ts.createSourceFile(f, fs.readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true) }));

const ANY = "\u0000";
const shared = {};
/** The text of an expression; what can't be told is ANY when `loose`. */
function text(n, env, loose) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isAsExpression(n) || ts.isParenthesizedExpression(n)) return text(n.expression, env, loose);
  if (ts.isIdentifier(n)) return env[n.text] ?? shared[n.text] ?? (loose ? ANY : undefined);
  if (ts.isTemplateExpression(n)) {
    let s = n.head.text;
    for (const x of n.templateSpans) {
      const v = text(x.expression, env, loose);
      if (v === undefined) return undefined;
      s += v + x.literal.text;
    }
    return s;
  }
  return loose ? ANY : undefined;
}
const found = new Set();
const shapes = new Set();
for (let pass = 0; pass < 4; pass++) {
  for (const { env, tree } of parsed) {
    (function visit(n) {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
        const v = text(n.initializer, env, false);
        if (v !== undefined) {
          env[n.name.text] = v;
          const out = n.parent.parent;
          if (ts.isVariableStatement(out) && out.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) shared[n.name.text] = v;
        }
      }
      if (pass === 3 && (ts.isTemplateExpression(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))) {
        for (const m of (text(n, env, true) ?? "").matchAll(/https:\/\/raw\.communitydragon\.org\/latest\/([^\s"')]+(?:\([^)]*\)[^\s"')]*)?)/g)) {
          const at = m[1];
          if (!ART.test(at) || LEAVE.test(at)) continue;
          if (at.includes(ANY)) shapes.add(at);
          else found.add(at);
        }
      }
      ts.forEachChild(n, visit);
    })(tree);
  }
}

const listings = new Map();
const listing = (dir) => {
  if (!listings.has(dir)) listings.set(dir, fetch(`https://raw.communitydragon.org/json/latest/${dir}/`, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.json() : [])).catch(() => null));
  return listings.get(dir);
};
const missed = [];
const sizes = new Map();
const wide = [];
const each = async (list, work, at = 8) => {
  const left = [...list];
  await Promise.all(Array.from({ length: at }, async () => { while (left.length) await work(left.pop()); }));
};
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
await each(shapes, async (shape) => {
  const cut = shape.lastIndexOf("/");
  const [dir, name] = [shape.slice(0, cut), shape.slice(cut + 1)];
  if (dir.includes(ANY)) return void wide.push(shape);
  const all = await listing(dir);
  if (!all) return void missed.push(dir);
  const fit = new RegExp(`^${name.split(ANY).map(quote).join("[\\w().-]*")}$`, "i");
  const hits = all.filter((f) => f.type === "file" && fit.test(f.name));
  if (hits.length > MOST) return void wide.push(`${shape} (${hits.length})`);
  for (const h of hits) if (!LEAVE.test(`${dir}/${h.name}`)) found.add(`${dir}/${h.name}`);
});
// Only what is really there, and how large.
const dirs = new Set([...found].map((f) => f.slice(0, f.lastIndexOf("/"))));
await each(dirs, async (dir) => {
  const all = await listing(dir);
  if (!all) return void missed.push(dir);
  for (const f of all) sizes.set(`${dir}/${f.name}`.toLowerCase(), f.size ?? 0);
});
if (missed.length) {
  console.error(`No answer for ${[...new Set(missed)].join(", ")}: nothing written, run it again.`);
  process.exit(1);
}
const list = [...found].filter((f) => sizes.has(f.toLowerCase()) && (!/\.webm$/i.test(f) || FILMS.test(f))).sort();
const gone = [...found].filter((f) => !sizes.has(f.toLowerCase()));
fs.writeFileSync("src-tauri/base_art.txt", list.join("\n") + "\n");
console.log(`${list.length} files${gone.length ? `, ${gone.length} not on CommunityDragon` : ""}`);
if (process.argv.includes("--sizes")) {
  const mb = (l) => (l.reduce((n, f) => n + sizes.get(f.toLowerCase()), 0) / 1048576).toFixed(1);
  console.log(`${mb(list)} MB, films ${mb(list.filter((f) => /webm$/.test(f)))} MB of it (${list.filter((f) => /webm$/.test(f)).length})`);
  console.log("gone:", gone.join("\n  "), "\nleft out:", wide.map((s) => s.replaceAll(ANY, "*")).join("\n  "));
  console.log("largest:", [...list].sort((a, b) => sizes.get(b.toLowerCase()) - sizes.get(a.toLowerCase())).slice(0, 15).map((f) => `${(sizes.get(f.toLowerCase()) / 1048576).toFixed(1)} ${f.slice(8)}`).join("\n  "));
}
