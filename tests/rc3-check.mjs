// RC3：真實瀏覽器檢查（載入畫面、本機進度、規則、練習、介面）
// 用法：cd tests && node rc3-check.mjs [--only 名稱] [--shots 目錄] [--verbose]
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg("--shots", null) ? path.resolve(arg("--shots")) : null, ONLY = arg("--only", null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (process.argv.includes("--verbose")) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORDER = ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"];
const section = (name, title) => { if (ONLY && !ONLY.split(",").some(o => name.includes(o))) return false; console.log(title); return true; };
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n) }); };

// ---- 本機 http 伺服器：可以讓指定檔案變慢、失敗或永遠不回應（模擬慢速網路與資源失敗） ----
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".json": "application/json" };
let NET = { delay: 0, fail: [], hang: [] };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, "http://x").pathname), p = path.join(root, u);
  if (NET.hang.some(x => u.includes(x))) return;   // 永遠不回應
  if (NET.fail.some(x => u.includes(x)) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  const go = () => { r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r); };
  if (NET.delay && /\.(webp|png)$/.test(u)) setTimeout(go, NET.delay); else go();
});
await new Promise(r => srv.listen(0, r));
const BASE = `http://127.0.0.1:${srv.address().port}/index.html`;

async function open({ vp = { width: 1366, height: 768 }, cfg = "", http: useHttp = false, ctx: oldCtx = null, init = "" } = {}) {
  const ctx = oldCtx || await browser.newContext({ viewport: vp });
  if (!oldCtx) {
    await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20${cfg}};${init}` });
    await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  }
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto(useHttp ? BASE : "file://" + path.join(root, "index.html"), useHttp ? { waitUntil: "domcontentloaded" } : {}); await sleep(300);
  return { ctx, pg, errs };
}

// ======================= A1 載入畫面 =======================
if (section("boot", "A1. 載入畫面：實際進度、慢速、失敗降級、核心失敗重試")) {
  // 慢速：每張圖片 120ms
  NET = { delay: 120, fail: [], hang: [] };
  let { ctx, pg, errs } = await open({ http: true, cfg: ",boot:true" });
  const seen = [];
  for (let i = 0; i < 60; i++) {
    const s = await pg.evaluate(() => ({ p: +document.getElementById("boot-pct").textContent.replace("%", ""), hidden: document.getElementById("boot").hidden, fin: window.SeaBoot && SeaBoot.progress.finished, done: SeaBoot && SeaBoot.progress.done }));
    seen.push(s); if (s.hidden) break; await sleep(100);
  }
  const ps = seen.map(s => s.p);
  ok(seen.some(s => !s.hidden && s.p > 0 && s.p < 100), `慢速：有中間進度（不是一開始就 100%）${J(ps.slice(0, 12))}`);
  ok(ps.every((v, i) => i === 0 || v >= ps[i - 1]), "進度只增不減");
  ok(seen.filter(s => s.p === 100).every(s => s.fin), "顯示 100% 時一定已經完成");
  ok(seen[seen.length - 1].hidden, "載入完成後載入畫面消失（不會無限等待）");
  await shot(pg, "rc3-boot.png");
  await pg.click("#home-start"); await sleep(300);
  ok(await pg.isVisible("#level-screen"), "載入後可以開始遊戲");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();

  // 資源失敗：地圖底圖、一張船圖 404 → 降級、可玩
  NET = { delay: 0, fail: ["ocean_board.webp", "boat/east.webp"], hang: [] };
  ({ ctx, pg, errs } = await open({ http: true, cfg: ",boot:true" }));
  await pg.waitForFunction(() => document.getElementById("boot").hidden, null, { timeout: 8000 }).catch(() => {});
  const f = await pg.evaluate(() => ({ hidden: document.getElementById("boot").hidden, failed: SeaBoot.failed }));
  ok(f.hidden && f.failed.length === 2, `圖片失敗：記為降級、照常進入 ${J(f.failed)}`);
  await pg.click("#home-start"); await sleep(200); await pg.click('[data-level="1-1"]'); await sleep(900);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await pg.click('#btn-cards [data-btn="turnRight"]'); await pg.click("#btn-run"); await sleep(1500);
  const sh = await pg.evaluate(() => { const im = document.querySelector("img.ship-img"); const b = im && im.getBoundingClientRect(); return { ok: !!(b && b.width > 10 && im.complete && im.naturalWidth > 0), mode: im && im.dataset.srcMode, dir: im && im.dataset.dir }; });
  ok(sh.ok && sh.mode !== "dir", `東向船圖失敗時，轉向後小船仍然看得到（改用備用圖）${J(sh)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();

  // 永遠不回應的圖片 → 逾時降級
  NET = { delay: 0, fail: [], hang: ["reef_large.webp"] };
  ({ ctx, pg, errs } = await open({ http: true, cfg: ",boot:true,bootTimeout:5000" }));
  await pg.waitForFunction(() => document.getElementById("boot").hidden, null, { timeout: 6000 }).catch(() => {});
  const h = await pg.evaluate(() => ({ hidden: document.getElementById("boot").hidden, failed: SeaBoot.failed }));
  ok(h.hidden && h.failed.some(x => x.includes("reef_large")), `沒有回應的圖片：逾時後降級、不無限等待 ${J(h.failed)}`);
  ok(h.failed.length <= 3, `只有沒回應的圖片被降級（其他照常）${h.failed.length}`);
  await ctx.close();

  // 核心程式失敗 → 錯誤訊息與重新載入
  NET = { delay: 0, fail: ["js/script.js"], hang: [] };
  ({ ctx, pg, errs } = await open({ http: true, cfg: ",boot:true" }));
  await sleep(1500);
  const e = await pg.evaluate(() => ({ hidden: document.getElementById("boot").hidden, retry: !document.getElementById("boot-retry").hidden, pct: document.getElementById("boot-pct").textContent }));
  ok(!e.hidden && e.retry && e.pct !== "100%", `主程式載入失敗：停在載入畫面、顯示「重新載入」、不假稱 100% ${J(e)}`);
  NET = { delay: 0, fail: [], hang: [] };
  await pg.click("#boot-retry"); await pg.waitForLoadState("domcontentloaded"); await sleep(300);
  await pg.waitForFunction(() => document.getElementById("boot") && document.getElementById("boot").hidden, null, { timeout: 8000 }).catch(() => {});
  ok(await pg.evaluate(() => document.getElementById("boot").hidden && typeof setMainScreen === "function"), "恢復網路後按「重新載入」可以正常啟動");
  await ctx.close();
  NET = { delay: 0, fail: [], hang: [] };
}

// ======================= A2 本機進度 =======================
const settle = (pg, id, turns = 5, waits = 0) => pg.evaluate(([id, turns, waits]) => {
  switchLevel(id); setMainScreen("game"); state.completed = true; state.completedAtRun = turns - waits;
  state.completedStats = { turns, swaps: waits, execs: turns * 3 }; openSettlement();
  const r = { best: document.getElementById("settle-best").textContent, ending: false };
  document.getElementById("settle-dlg").hidden = true; return r;
}, [id, turns, waits]);
if (section("progress", "A2. 本機進度：保存、最佳紀錄、教師不污染、壞資料、清除")) {
  const { ctx, pg, errs } = await open({ cfg: ",progress:true" });
  let r = await settle(pg, "1-1", 6);
  ok(/第一次完成/.test(r.best), `第一次完成：記錄「${r.best}」`);
  r = await settle(pg, "1-1", 8);
  ok(/最佳紀錄：6 回合/.test(r.best), `較差成績（8 回合）不覆寫最佳：「${r.best}」`);
  r = await settle(pg, "1-1", 4);
  ok(/新紀錄！從 6 回合進步到 4 回合/.test(r.best), `較好成績覆寫：「${r.best}」`);
  // 額外挑戰紀錄
  await pg.evaluate(() => SeaProgress.recordBonus("1-4", "成功使用有效迴圈", 3));
  // 教師模式不寫入
  await pg.evaluate(() => { document.body.dataset.mode = "teacher"; refreshLevelOptions(); });
  await settle(pg, "3-5", 9);
  await pg.evaluate(() => { document.body.dataset.mode = "student"; refreshLevelOptions(); });
  let d = await pg.evaluate(() => JSON.parse(localStorage.getItem("seasaver.progress.v1")));
  ok(J(d.completed) === J(["1-1"]) && d.unlocked.includes("1-2") && !d.unlocked.includes("3-5") && !d.best["3-5"], `教師模式直接完成 3-5 不寫入學生進度 ${J({ c: d.completed, u: d.unlocked })}`);
  ok(d.best["1-1"].turns === 4 && d.best["1-1"].first === 6 && d.bonus["1-4"], `保存最佳 4、第一次 6、額外挑戰 ${J(d.best["1-1"])}`);
  // 重新整理後仍存在
  const p2 = await ctx.newPage(); const e2 = []; p2.on("pageerror", e => e2.push(String(e)));
  await p2.goto("file://" + path.join(root, "index.html")); await sleep(400);
  const back = await p2.evaluate(() => ({ done: [...completedLevelIds], un: [...unlockedLevelIds], best: SeaProgress.data.best["1-1"].turns }));
  ok(J(back.done) === J(["1-1"]) && back.un.includes("1-2") && back.best === 4, `關閉再開：完成、解鎖、最佳紀錄都還在 ${J(back)}`);
  await p2.evaluate(() => setMainScreen("levels")); await sleep(200);
  const node = await p2.evaluate(() => document.querySelector('[data-level="1-1"] .st-text').textContent);
  ok(/最佳 4 回合/.test(node), `關卡地圖顯示最佳紀錄「${node}」`);
  // 全部完成 → 結局一次；重新整理後不再重播；徽章保留
  for (const id of ORDER) await settle(p2, id, 5);
  await sleep(1600);
  ok(await p2.isVisible("#ending-dlg"), "學生模式 15 關全部完成：出現最終結局");
  await p2.click("#ending-map"); await sleep(100);
  const p3 = await ctx.newPage(); await p3.goto("file://" + path.join(root, "index.html")); await sleep(400);
  const st3 = await p3.evaluate(() => ({ badges: [...badgeShown], ending: endingShown, n: completedLevelIds.size }));
  ok(st3.n === 15 && J(st3.badges.sort()) === J([1, 2, 3]) && st3.ending, `重新整理後：15 關、三枚徽章、結局已看過 ${J(st3)}`);
  await settle(p3, "3-5", 4); await sleep(1600);
  ok(!(await p3.isVisible("#ending-dlg")), "已完成後重玩 3-5：不重複播放最終結局");
  // 清除紀錄：聲音設定保留
  await p3.evaluate(() => localStorage.setItem("seasaver.sound.v1", JSON.stringify({ bgm: 40, sfx: 35, asked: true, enabled: true })));
  await p3.evaluate(() => { setMainScreen("game"); try { endTour(); } catch (e) {} document.querySelectorAll(".dlg-back").forEach(d => { d.hidden = true; }); }); await sleep(200); await p3.click("#more-btn"); await p3.click("#menu-clear-progress"); await sleep(100);
  ok(await p3.isVisible("#clear-dlg"), "「清除遊戲紀錄」先出現確認視窗");
  await p3.click("#clear-cancel"); await sleep(100);
  ok(await p3.evaluate(() => completedLevelIds.size === 15), "按「不要清除」：紀錄不變");
  await p3.click("#more-btn"); await p3.click("#menu-clear-progress"); await p3.click("#clear-ok"); await sleep(300);
  const c = await p3.evaluate(() => ({ un: [...unlockedLevelIds], done: completedLevelIds.size, key: localStorage.getItem("seasaver.progress.v1"), snd: JSON.parse(localStorage.getItem("seasaver.sound.v1")).bgm, lv: LEVEL.id, map: !document.getElementById("level-screen").hidden }));
  ok(J(c.un) === J(["1-1"]) && c.done === 0 && c.key === null && c.snd === 40 && c.lv === "1-1" && c.map, `確定清除：只剩 1-1、聲音設定保留、回到關卡地圖 ${J(c)}`);
  ok(errs.length + e2.length === 0, `沒有頁面錯誤 ${errs.join(" ")} ${e2.join(" ")}`);
  await ctx.close();
}
if (section("progress-bad", "A2. 損壞資料、舊版本、儲存被拒：安全啟動")) {
  for (const [name, init, expect] of [
    ["壞掉的 JSON", `localStorage.setItem("seasaver.progress.v1","{oops");`, /無法讀取/],
    ["舊版本", `localStorage.setItem("seasaver.progress.v1",JSON.stringify({v:0,completed:["1-1","9-9"],unlocked:["1-1"]}));`, /舊版本/],
    ["奇怪的數值", `localStorage.setItem("seasaver.progress.v1",JSON.stringify({v:1,completed:"x",unlocked:[5],best:{"1-1":{turns:-3}},badges:["a"]}));`, null],
    ["儲存被拒", `Storage.prototype.getItem=function(){throw new Error("denied")};Storage.prototype.setItem=function(){throw new Error("denied")};`, /不允許保存/],
  ]) {
    const { ctx, pg, errs } = await open({ cfg: ",progress:true", init });
    await pg.evaluate(() => setMainScreen("levels")); await sleep(200);
    const s = await pg.evaluate(() => ({ un: [...unlockedLevelIds], note: (document.getElementById("progress-notice") || {}).textContent || "", map: document.querySelectorAll(".level-node").length }));
    ok(s.map === 15 && s.un.includes("1-1") && (!expect || expect.test(s.note)) && errs.length === 0, `${name}：安全啟動、15 個任務站${expect ? "、告知原因" : ""} ${J(s)} ${errs.join(" ")}`);
    await settle(pg, "1-1", 5);
    ok(errs.length === 0, `${name}：之後通關也不出錯`);
    await ctx.close();
  }
}
if (section("story-progress", "A2. 已看故事、跳過教學的選擇保存")) {
  const { ctx, pg, errs } = await open({ cfg: ",progress:true,story:true,tutorials:true" });
  await pg.click("#home-start"); await sleep(400);
  ok(await pg.evaluate(() => SeaStory.isOpen()), "第一次 START 播放故事");
  await pg.click("#story-skip");
  await pg.evaluate(() => { enterSelectedLevel("1-1"); }); await sleep(600);
  await pg.waitForFunction(() => /^guide-1-1/.test(SeaTutorial.snapshot().current || ""), null, { timeout: 5000 }).catch(() => {});
  await pg.evaluate(() => SeaTutorial.act("skip")); await sleep(200);
  ok(await pg.evaluate(() => SeaTutorial.snapshot().guide.status === "skipped"), "按「跳過教學」");
  const p2 = await ctx.newPage(); await p2.goto("file://" + path.join(root, "index.html")); await sleep(400);
  await p2.click("#home-start"); await sleep(400);
  ok(!(await p2.evaluate(() => SeaStory.isOpen())), "重新開啟網頁後：故事不再自動播放");
  await p2.evaluate(() => enterSelectedLevel("1-1")); await sleep(600);
  const g = await p2.evaluate(() => SeaTutorial.snapshot().guide);
  ok(g && g.status === "skipped", `重新開啟網頁後：仍尊重「跳過教學」${J(g && g.status)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log(`\n檢查 ${checks} 項`);
console.log(fails.length ? `結果：失敗 ${fails.length} 項` : "結果：全部通過");
await browser.close(); srv.close();
process.exit(fails.length ? 1 : 0);
