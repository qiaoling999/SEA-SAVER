// RC3.2-D1／D2：離線備援包與「子路徑網址」（GitHub Pages 形式）的實際啟動檢查
// 用法：cd tests && node offline-check.mjs <離線包 zip> [--shots 目錄]
// ・解壓離線包，用包內的方式啟動本機伺服器（python3 -m http.server、node serve.js），封鎖所有外部網路
// ・也用 file:// 直接開啟 index.html
// ・另外把專案放在 /SEA-SAVER/ 子路徑下（模擬 https://qiaoling999.github.io/SEA-SAVER/）檢查相對路徑
// 每種方式都檢查：載入畫面結束、沒有 404 或載入失敗、15 關都能進入、四個練習、故事、聲音檔（http）、存檔、重新整理後進度還在
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import http from "node:http";
import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const ZIP = process.argv[2]; if (!ZIP || !fs.existsSync(ZIP)) { console.log("用法：node offline-check.mjs <zip>"); process.exit(2); }
const SHOTS = (i => i > 0 ? path.resolve(process.argv[i + 1]) : null)(process.argv.indexOf("--shots"));
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else console.log("  ✓ " + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = v => JSON.stringify(v);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sea-offline-"));
execFileSync("unzip", ["-q", ZIP, "-d", tmp]);
const dir = path.join(tmp, fs.readdirSync(tmp)[0]);
const listed = fs.readdirSync(dir);
console.log("離線包內容：" + listed.join("、"));
ok(["index.html", "css", "js", "assets", "serve.js", "操作說明.txt", "版本資訊.txt", "啟動遊戲（Windows）.bat", "啟動遊戲（Mac）.command"].every(f => listed.includes(f)), "包含遊戲、素材、啟動方式、操作說明、版本資訊");
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? [path.join(d, e.name), ...walk(path.join(d, e.name))] : [path.join(d, e.name)]);
const files = walk(dir);
const SECRET = /sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|AIza[0-9A-Za-z_-]{30,}|api[_-]?key["' ]*[:=]/i;
const bad = files.filter(f => /(^|\/)(node_modules|tests|docs|\.git)(\/|$)|\.env$/.test(path.relative(dir, f)) || (/\.(js|html|txt|css)$/.test(f) && SECRET.test(fs.readFileSync(f, "utf8")))).map(f => path.relative(dir, f)).join(" ");
ok(bad === "", `沒有 node_modules、測試、文件、.git、API 金鑰或存取權杖 ${bad}`);

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

async function play(base, label, { offline = true, http: viaHttp = true } = {}) {
  console.log(`\n[${label}] ${base}`);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const external = [], failed = [];
  if (offline) await ctx.route("**/*", r => { const u = r.request().url(); if (/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|file:)/.test(u)) return r.continue(); external.push(u); return r.abort(); });
  const pg = await ctx.newPage(); const errs = [];
  pg.on("pageerror", e => errs.push(String(e)));
  pg.on("response", r => { if (r.status() >= 400) failed.push(r.status() + " " + r.url()); });
  pg.on("requestfailed", r => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) failed.push("failed " + r.url()); });
  await pg.goto(base + "index.html");
  await pg.waitForFunction(() => { const b = document.getElementById("boot"); return !b || b.hidden; }, null, { timeout: 30000 }).catch(() => {});
  const boot = await pg.evaluate(() => ({ hidden: document.getElementById("boot").hidden, failed: window.SeaBoot && SeaBoot.failed }));
  ok(boot.hidden && !(boot.failed && boot.failed.length), `${label}：載入畫面完成，沒有載入失敗的素材 ${J(boot)}`);
  // 開聲音（http 才會下載音檔）
  await pg.evaluate(() => { const b = document.getElementById("sound-ask-on"); if (b) b.click(); });
  await pg.click("#home-start"); await sleep(300);
  if (await pg.evaluate(() => window.SeaLaunch && SeaLaunch.isOpen())) await pg.click("#launch-guided");
  await sleep(300); await pg.evaluate(() => { if (window.SeaStory && SeaStory.isOpen()) SeaStory.close(); });
  ok(await pg.evaluate(() => !document.getElementById("level-screen").hidden), `${label}：可以進入關卡地圖`);
  // 教師模式走一遍 15 關（載入每一關的圖片），學生進度另外檢查
  await pg.evaluate(() => enterTeacherMode());
  for (const id of await pg.evaluate(() => LEVEL_ORDER)) {
    await pg.evaluate(l => { enterSelectedLevel(l); try { endTour(); } catch (e) {} }, id); await sleep(250);
  }
  for (const k of ["loop", "current", "weather", "untangle"]) { await pg.evaluate(x => SeaPractice.open(x), k); await sleep(250); await pg.evaluate(() => SeaPractice.close("t")); }
  await pg.evaluate(() => SeaStory.open()); await sleep(200);
  for (let i = 0; i < 4; i++) { await pg.evaluate(() => document.getElementById("story-next").click()); await sleep(120); }
  await pg.evaluate(() => { leaveTeacherMode(); setMainScreen("levels"); }); await sleep(800);
  // 壞掉的圖片＝已經嘗試載入但沒有內容（隱藏區塊裡延遲載入、還沒開始下載的不算）
  const imgs = await pg.evaluate(() => [...document.images].filter(i => i.getAttribute("src") && i.complete && i.naturalWidth === 0).map(i => i.getAttribute("src")));
  const loaded = await pg.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth > 0).length);
  ok(imgs.length === 0 && loaded > 20, `${label}：沒有壞掉的圖片（已載入 ${loaded} 張） ${J(imgs.slice(0, 5))}`);
  if (viaHttp) {
    await sleep(1500);
    const snd = await pg.evaluate(() => SeaSound.debug());
    ok(snd.sfxMode === "webaudio" && !snd.blocked, `${label}：聲音開啟（音效 ${snd.sfxMode}）`);
  }
  // 存檔：完成 1-1 → 重新整理後仍在
  await pg.evaluate(() => { enterSelectedLevel("1-1"); try { endTour(); } catch (e) {} state.completed = true; state.completedAtRun = 1; state.completedStats = { turns: 3, swaps: 0, execs: 3 }; openSettlement(); });
  await sleep(300); await pg.reload(); await sleep(800);
  const prog = await pg.evaluate(() => ({ done: [...completedLevelIds], unl: [...unlockedLevelIds].sort(), st: SeaProgress.status }));
  ok(prog.done.includes("1-1") && prog.unl.includes("1-2"), `${label}：存檔正常，重新整理後進度還在 ${J(prog)}`);
  ok(failed.length === 0, `${label}：沒有任何遊戲檔案載入失敗 ${J(failed.slice(0, 5))}`);
  if (offline) ok(external.every(u => /fonts\.(googleapis|gstatic)\.com/.test(u)), `${label}：封鎖外部網路後只有 Google 字型無法載入（改用內建字型） ${J([...new Set(external.map(u => new URL(u).host))])}`);
  ok(errs.length === 0, `${label}：沒有頁面錯誤 ${errs.join(" ")}`);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.evaluate(() => setMainScreen("home")); await sleep(300); await pg.screenshot({ path: path.join(SHOTS, `offline-${label.replace(/[^\w-]/g, "_")}.png`) }); }
  await ctx.close();
}

async function serveWith(cmd, args, port, label) {
  const p = spawn(cmd, args, { cwd: dir, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await new Promise((res, rej) => http.get(`http://127.0.0.1:${port}/index.html`, r => { r.resume(); r.statusCode === 200 ? res() : rej(); }).on("error", rej)); break; } catch (e) { await sleep(200); } }
  try { await play(`http://127.0.0.1:${port}/`, label); } finally { p.kill(); }
}
await serveWith("python3", ["-m", "http.server", "8765", "--bind", "127.0.0.1"], 8765, "python3 http.server");
await serveWith("node", ["serve.js"], 8000, "node serve.js");
await play("file://" + dir + "/", "直接開啟 index.html", { http: false });

// GitHub Pages 形式：網站放在 /SEA-SAVER/ 子路徑（用 git 的目前工作目錄內容）
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const pagesSrv = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (!u.startsWith("/SEA-SAVER/")) { r.writeHead(404); return r.end(); }
  const f = path.join(dir, u.slice("/SEA-SAVER/".length) || "index.html");
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});
await new Promise(r => pagesSrv.listen(8766, "127.0.0.1", r));
await play("http://127.0.0.1:8766/SEA-SAVER/", "子路徑 SEA-SAVER（GitHub Pages 形式）");
pagesSrv.close();

await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
console.log("結果：全部通過");
