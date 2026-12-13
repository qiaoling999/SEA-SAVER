#!/usr/bin/env node
// 更新 index.html 裡 CSS／JS 的版本號（?v=內容雜湊）。
// 用途：raw.githack、GitHub Pages、瀏覽器都會快取檔案；檔案一改，版本號就跟著變，
// 確保 index.html 永遠載入同一版的 css／js，不會出現「新 engine.js＋舊 script.js」這種混用。
// 每次修改 css/ 或 js/ 後執行：node tools/stamp-version.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = ["css/style.css", "js/levels.js", "js/engine.js", "js/script.js", "js/tutorial.js"];
const h = crypto.createHash("sha1");
for (const f of files) h.update(fs.readFileSync(path.join(root, f)));
const v = h.digest("hex").slice(0, 10);
const p = path.join(root, "index.html");
let html = fs.readFileSync(p, "utf8"), n = 0;
for (const f of files) {
  const re = new RegExp(`(["'])${f.replace(/[.]/g, "\\.")}(\\?v=[0-9a-f]+)?\\1`, "g");
  html = html.replace(re, (_, q) => { n++; return `${q}${f}?v=${v}${q}`; });
}
if (n !== files.length) { console.error(`只找到 ${n}/${files.length} 個引用，請檢查 index.html`); process.exit(1); }
fs.writeFileSync(p, html);
console.log(`版本號 ${v}（${n} 個檔案）`);
