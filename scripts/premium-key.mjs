// The key pair behind premium codes. The private half signs codes (Hexcore Panel › Admin) and stays
// on the maintainer's computer, beside the updater's key: %USERPROFILE%\.tauri\hexcore-premium.key.
// It must never enter the repo. The public half (src-tauri/premium.pub) is built into Hexcore and
// only checks codes. A key that is there is never replaced: every code given out hangs on it.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const keyPath = path.join(os.homedir(), ".tauri", "hexcore-premium.key");
// A raw 32-byte seed inside the fixed frame Node wants it in.
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");

if (!fs.existsSync(keyPath)) {
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("base64"), { flag: "wx", mode: 0o600 });
  console.log(`New key: ${keyPath}\nKeep a copy somewhere safe: without it no new codes can be made.`);
}
const seed = Buffer.from(fs.readFileSync(keyPath, "utf8").trim(), "base64");
if (seed.length !== 32) throw new Error(`${keyPath} is not a premium key`);
const key = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, seed]), format: "der", type: "pkcs8" });
const pub = crypto.createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
fs.writeFileSync(path.join(root, "src-tauri", "premium.pub"), `${pub}\n`);
console.log(`Public half: ${pub}`);
