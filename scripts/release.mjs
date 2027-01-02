// Builds a signed release and writes everything a GitHub release needs into
// release/<version>/:
//   Hexcore_<version>_x64-setup.exe      (installer to share / download, also what the updater runs)
//   Hexcore_<version>_x64-setup.exe.sig  (updater signature)
//   latest.json                          (updater manifest)
// Upload all three to a GitHub release tagged v<version>. The app looks for
// …/releases/latest/download/latest.json, so the newest release wins.
//
// Versions are MAJOR.MINOR.PATCH and each release moves exactly one part up by one
// (MAJOR: a new generation, MINOR: quality and feature updates, PATCH: bug fixes; the
// lower parts go back to 0). The newest entry of src/lib/changelog.ts must be this
// version, one step after the entry below it.
//
// The private key never enters the repo: it's read from
// TAURI_SIGNING_PRIVATE_KEY_PATH or %USERPROFILE%\.tauri\hexcore.key.
//
// The installer is our own window (setup/) with Tauri's NSIS installer appended to it: window,
// installer, its length (8 bytes, little endian), "HXSETUP1". setup/src/steps.rs unpacks it.
// Usage: node scripts/release.mjs ["release notes"] [--skip-build]
//
// The maintainer's own copy (Hexcore is no longer published since 2027-01; it never looks for updates):
//   node scripts/release.mjs --local
// writes only the installer, to release/local/<version>/.
//
// The farewell version (src/farewell/: one page, then it removes Hexcore), one PATCH step up:
//   node scripts/release.mjs --farewell
// writes the three files to release/farewell/<version>/. Nothing is published by this script.
//
// Update test (installs side by side as "Hexcore Test", never touches the real app):
//   node scripts/release.mjs "notes" --test-server=http://127.0.0.1:8787 --version=0.1.1
// builds with the updater pointed at that server and writes release/test/<version>/;
// serve that folder's latest.json and installer from the server.
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const extraNote = args.find((a) => !a.startsWith("--")) ?? "";
const testServer = flag("test-server")?.replace(/\/$/, "");
const farewell = args.includes("--farewell");
const local = args.includes("--local");
if (local && (farewell || testServer)) {
  console.error("--local stands alone.");
  process.exit(1);
}

const conf = JSON.parse(fs.readFileSync(path.join(root, "src-tauri/tauri.conf.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const cargoToml = fs.readFileSync(path.join(root, "src-tauri/Cargo.toml"), "utf8");
const cargoVersion = cargoToml.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (pkg.version !== conf.version || cargoVersion !== conf.version) {
  console.error(`Version mismatch: tauri.conf.json=${conf.version}, package.json=${pkg.version}, Cargo.toml=${cargoVersion}`);
  process.exit(1);
}
// A test build may override the version; a real one must use the files' version, and the farewell
// version is the step after it: the files keep the version the maintainer goes on with.
const nextPatch = conf.version.replace(/\d+$/, (n) => String(Number(n) + 1));
const version = (testServer && flag("version")) || (farewell ? nextPatch : conf.version);

const parse = (v) => v.match(/^(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number) ?? null;
const isNext = (prev, next) => {
  const [a, b] = [parse(prev), parse(next)];
  if (!a || !b) return false;
  if (b[0] === a[0] + 1) return b[1] === 0 && b[2] === 0;
  if (b[0] !== a[0]) return false;
  if (b[1] === a[1] + 1) return b[2] === 0;
  return b[1] === a[1] && b[2] === a[2] + 1;
};
if (!parse(version)) {
  console.error(`${version} is not MAJOR.MINOR.PATCH`);
  process.exit(1);
}
if (!testServer && !farewell) {
  const changelog = fs.readFileSync(path.join(root, "src/lib/changelog.ts"), "utf8");
  const listed = [...changelog.matchAll(/version:\s*"([^"]+)"/g)].map((m) => m[1]);
  if (listed[0] !== version) {
    console.error(`Add the notes for ${version} at the top of src/lib/changelog.ts first (newest there: ${listed[0]}).`);
    process.exit(1);
  }
  if (listed[1] && !isNext(listed[1], version)) {
    console.error(`${listed[1]} → ${version} skips or mixes steps: move exactly one part up by one, the lower ones to 0.`);
    process.exit(1);
  }
}

// The manifest's notes: this version's changelog lines in English and Turkish, so the app
// that finds the update can show them in its own language before installing.
function releaseNotes() {
  const changelog = fs.readFileSync(path.join(root, "src/lib/changelog.ts"), "utf8");
  const at = changelog.indexOf(`version: "${version}"`);
  const block = farewell ? fs.readFileSync(path.join(root, "src/farewell/notes.ts"), "utf8") : at < 0 ? "" : changelog.slice(at, changelog.indexOf("],", at));
  const en = [...block.matchAll(/tk\("((?:[^"\\]|\\.)*)"\)/g)].map((m) => JSON.parse(`"${m[1]}"`));
  if (extraNote) en.push(extraNote);
  const tr = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/tr.json"), "utf8"));
  return JSON.stringify({ en, tr: en.map((n) => tr[n] ?? n) });
}
const notes = releaseNotes();

const endpoint = conf.plugins.updater.endpoints[0];
const repoMatch = endpoint.match(/github\.com\/([^/]+\/[^/]+)\/releases/);
if (!testServer && (!repoMatch || endpoint.includes("GITHUB_USER"))) {
  console.error("Set the GitHub repository in src-tauri/tauri.conf.json → plugins.updater.endpoints first.");
  process.exit(1);
}
const repo = repoMatch?.[1];

const signing = () => ({
  ...process.env,
  // What the build is (src/lib/edition.ts, src/main.tsx).
  VITE_UPDATES: local || farewell ? "" : "1",
  VITE_FAREWELL: farewell ? "1" : "",
  TAURI_SIGNING_PRIVATE_KEY: fs.readFileSync(keyPath, "utf8"),
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "",
});
const productName = testServer ? "Hexcore Test" : conf.productName;
const keyPath = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH ?? path.join(os.homedir(), ".tauri", "hexcore.key");
if (!fs.existsSync(keyPath)) {
  console.error(`Signing key not found at ${keyPath}`);
  process.exit(1);
}

const setupWindow = path.join(root, "setup/target/release/hexcore-setup.exe");
if (!args.includes("--skip-build")) {
  // First: the NSIS installer takes the window along, as the uninstaller's.
  execSync("cargo build --release --locked", {
    cwd: path.join(root, "setup"),
    stdio: "inherit",
    env: { ...process.env, HEXCORE_VERSION: version, HEXCORE_PRODUCT: productName },
  });
  // A test build installs side by side under its own name and asks the local server.
  const override = testServer
    ? JSON.stringify({
        productName: "Hexcore Test",
        identifier: "app.hexcore.desktop.test",
        version,
        plugins: { updater: { endpoints: [`${testServer}/latest.json`], dangerousInsecureTransportProtocol: true } },
      })
    : farewell
      ? JSON.stringify({ version })
      : null;
  const configPath = path.join(os.tmpdir(), "hexcore-build-config.json");
  if (override) fs.writeFileSync(configPath, override);
  execSync(["pnpm tauri build", override && `--config "${configPath}"`, farewell && "--features farewell"].filter(Boolean).join(" "), {
    cwd: root,
    stdio: "inherit",
    env: signing(),
  });
}

const nsisDir = path.join(root, "src-tauri/target/release/bundle/nsis");
// The exact product name: a test build of the same version ("Hexcore Test_…") sits in the
// same folder and must never be picked up as the real installer.
const exe = [`${productName}_${version}_x64-setup.exe`].find((f) => fs.existsSync(path.join(nsisDir, f)));
if (!exe || !fs.existsSync(setupWindow)) {
  console.error(`No ${version} installer in ${nsisDir}, or no setup window at ${setupWindow}`);
  process.exit(1);
}

// GitHub mangles spaces and curly quotes in asset names, so publish a plain name.
const name = `${testServer ? "HexcoreTest" : "Hexcore"}_${version}_x64-setup.exe`;
const out = path.join(root, "release", ...(testServer ? ["test", version] : local ? ["local", version] : farewell ? ["farewell", version] : [version]));
fs.mkdirSync(out, { recursive: true });
const inner = fs.readFileSync(path.join(nsisDir, exe));
const length = Buffer.alloc(8);
length.writeBigUInt64LE(BigInt(inner.length));
fs.writeFileSync(path.join(out, name), Buffer.concat([fs.readFileSync(setupWindow), inner, length, Buffer.from("HXSETUP1")]));
if (local) {
  console.log(`\nYour own copy is in ${out}: ${name}. It goes over the installed one and never looks for updates.`);
  process.exit(0);
}
fs.rmSync(path.join(out, `${name}.sig`), { force: true });
execSync(`pnpm tauri signer sign "${path.join(out, name)}"`, { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: signing() });

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature: fs.readFileSync(path.join(out, `${name}.sig`), "utf8").trim(),
      url: testServer ? `${testServer}/${name}` : `https://github.com/${repo}/releases/download/v${version}/${name}`,
    },
  },
};
fs.writeFileSync(path.join(out, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(
  testServer
    ? `\nTest release in ${out}: serve latest.json and ${name} at ${testServer}.`
    : `\nRelease files in ${out}. Create GitHub release v${version} in ${repo} as a draft, upload all three, compare them, then publish.`,
);
