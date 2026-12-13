// Stage 5：開發用截圖工具。用法：node shot.mjs <out.png> <width> <height> [scene] [level]
//   scene：home｜levels｜game｜teacher-game（教師模式進入關卡）｜settle（結算）
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright"); import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, r));
const [out, w = "1440", h = "900", scene = "home", level = "1-1", extra = ""] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const pg = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = []; pg.on("pageerror", e => errs.push(e.message));
await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html${extra}`);
await pg.waitForTimeout(400);
await pg.waitForFunction(() => !document.getElementById("boot") || document.getElementById("boot").hidden, null, { timeout: 15000 }).catch(() => {});   // RC3-A：等真實載入畫面結束
if (scene !== "home") await pg.evaluate(() => { const a = document.getElementById("sound-ask-off"); if (a) a.click(); });
if (scene !== "home") {
  if (scene.includes("teacher")) await pg.evaluate(() => { document.body.dataset.mode = "teacher"; refreshLevelOptions(); });
  else await pg.evaluate(id => { for (const x of LEVEL_ORDER) { unlockedLevelIds.add(x); if (x === id) break; } refreshLevelOptions(); }, level);
  await pg.evaluate(() => setMainScreen("levels"));
  if (scene.includes("game") || scene === "settle") {
    await pg.evaluate(id => enterSelectedLevel(id), level);
    await pg.waitForTimeout(700);
    if (!scene.includes("tut")) await pg.evaluate(() => { const t = document.getElementById("tour"); if (t) t.hidden = true; const c = document.getElementById("coach"); if (c) c.hidden = true; });
  }
  if (scene === "settle") await pg.evaluate(() => { LEVEL_ORDER.slice(0, LEVEL_ORDER.indexOf(LEVEL.id)).forEach(x => completedLevelIds.add(x)); state.completed = true; state.completedAtRun = 5; state.completedStats = { turns: 7, swaps: 0, execs: 31 }; openSettlement(); });
  await pg.waitForTimeout(600);
}
await pg.screenshot({ path: out, fullPage: process.env.FULL === "1" });
const info = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }));
console.log(JSON.stringify(info), errs.join(" | "));
await b.close(); srv.close();
