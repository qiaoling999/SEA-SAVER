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

// ======================= B 核心規則 =======================
import { RC3_NO_UNTANGLE } from "./lib/rc3-routes.mjs";
import { RC2_ROUTES } from "./lib/rc2-routes.mjs";
const B = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
const idle = async pg => { const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(40); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; } await sleep(200); };
const runIt = async pg => { await pg.click("#btn-run"); await idle(pg); };
const waitIt = async pg => { await pg.click("#btn-wait"); await sleep(80); await pg.click("#wait-ok"); await idle(pg); };
const info = pg => pg.evaluate(() => ({ units: cardCount(program), lim: cmdLimit(), n: program.length, spec: __T.programSpec(), count: document.getElementById("prog-count").textContent, note: document.getElementById("cap-note").hidden ? "" : document.getElementById("cap-note").textContent, open: !!openLoop }));
const enterLv = async (pg, id) => { await pg.evaluate(l => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, id); await sleep(600); await pg.evaluate(() => { try { endTour(); } catch (e) {} }); };
const typeSpec = async (pg, spec) => { for (const t of spec) { if (typeof t === "object") { await B(pg, "loop"); for (const x of t.loop) await B(pg, x); await pg.click('.loop-act[data-loopact="close"]'); } else await B(pg, t); } };

if (section("loop-units", "B1. 迴圈額度：整個迴圈 1 個外部單位、裡面最多 5 個")) {
  const { ctx, pg, errs } = await open();
  await enterLv(pg, "1-4");
  ok(await pg.evaluate(() => LEVELS["1-1"].cmdLimit === 5 && LEVELS["2-1"].cmdLimit === 6 && LEVELS["3-1"].cmdLimit === 8), "上限 5／6／8 來自 levels.js");
  for (const t of ["forward", "forward", "forward"]) await B(pg, t);
  await B(pg, "loop"); await B(pg, "forward"); await pg.click('.loop-act[data-loopact="close"]');
  let r = await info(pg);
  ok(r.units === 4 && /4\/5/.test(r.count), `3 個前進＋迴圈(前進)＝4 個單位 ${J(r)}`);
  await B(pg, "turnLeft"); r = await info(pg);
  ok(r.units === 5 && /已滿/.test(r.count), `還能再加 1 個外部指令 → 5/5 已滿 ${J(r.count)}`);
  await B(pg, "turnRight"); r = await info(pg);
  ok(r.units === 5 && r.n === 5 && /最多 5 個指令單位/.test(r.note), `外層已滿：第 6 個外部指令被拒並說明 ${J(r.note)}`);
  await pg.click('.loop-act[data-loopact="open"]'); await sleep(50);
  for (const t of ["turnLeft", "forward", "turnRight", "backward"]) await B(pg, t);
  r = await info(pg);
  ok(r.units === 5 && J(r.spec[3]) === J({ loop: ["forward", "turnLeft", "forward", "turnRight", "backward"] }) && /5\/5/.test(r.count), `外層滿了仍可在迴圈裡加到 5 個 ${J(r.spec[3])} ${r.count}`);
  await B(pg, "forward"); r = await info(pg);
  ok(r.spec[3].loop.length === 5 && /最多放 5 個/.test(r.note), `迴圈裡第 6 個被拒、有明確提示 ${J(r.note)}`);
  ok(await pg.isVisible('.loop-act[data-loopact="close"]'), "外層滿了仍可按「結束迴圈」");
  await pg.click('.loop-act[data-loopact="close"]');
  const num = await pg.evaluate(() => [...document.querySelectorAll("#program .bslot.inloop .bno")].map(e => e.textContent));
  ok(J(num) === J(["4-1", "4-2", "4-3", "4-4", "4-5"]), `迴圈裡的編號 4-1～4-5 只表示順序 ${J(num)}`);
  // 刪除、重排、清空、找回後計數一致
  await pg.click('#program [data-path="3.0"]'); await pg.click("#pt-del"); r = await info(pg);
  ok(r.units === 5 && r.spec[3].loop.length === 4, "刪除迴圈裡的指令：外部單位不變");
  await pg.click('#program [data-path="0"]'); await pg.click("#pt-del"); r = await info(pg);
  ok(r.units === 4 && /4\/5/.test(r.count), "刪除外部指令：4/5");
  await pg.click('#program [data-path="2"]'); await pg.click("#pt-up"); r = await info(pg);
  ok(r.units === 4 && r.spec[1].loop, `重排迴圈整塊：計數不變 ${J(r.spec)}`);
  // 巢狀、拾取放入、空迴圈
  await pg.click("#pt-clear"); await B(pg, "loop"); await B(pg, "loop"); r = await info(pg);
  ok(r.units === 1 && /不能再放另一個迴圈/.test(r.note), `迴圈裡不能再開迴圈 ${J(r.note)}`);
  await B(pg, "pickup"); r = await info(pg);
  ok(/不能放進迴圈/.test(r.note) && r.spec[0].loop.length === 0, "拾取不能放進迴圈");
  ok(await pg.isDisabled("#btn-run"), "空迴圈不能 RUN");
  await B(pg, "forward"); await pg.click('.loop-act[data-loopact="close"]');
  await B(pg, "loop"); await B(pg, "turnLeft"); await pg.click('.loop-act[data-loopact="close"]'); r = await info(pg);
  ok(r.units === 2, `兩個迴圈的外部計數各 1 ${J(r)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("loop-run", "B2. 單一指令迴圈可以執行；有效迴圈判定；環境只在回合末作用一次")) {
  const { ctx, pg, errs } = await open();
  await enterLv(pg, "1-4");
  // 把小船放到一個前後各 2 格都是空海面的位置（只為了測規則；不改地圖）
  const place = () => pg.evaluate(() => {
    const free = (x, y) => x >= 1 && x <= 8 && y >= 1 && y <= 8 && !isReef(x, y) && !getZoneAt(x, y) && !state.bottles.some(b => b[0] === x && b[1] === y);
    for (let y = 3; y <= 6; y++) for (let x = 1; x <= 8; x++) if ([y - 2, y - 1, y, y + 1, y + 2].every(yy => free(x, yy))) { state.ship.x = x; state.ship.y = y; state.ship.dir = "up"; renderBoard(); return [x, y, "up"]; }
    return null; });
  const s0 = await place();
  await typeSpec(pg, [{ loop: ["forward"] }]); await runIt(pg);
  let r = await pg.evaluate(() => ({ ship: [state.ship.x, state.ship.y], valid: state.loopsValid, hits: records.loopHits.length, execs: state.execCount }));
  ok(Math.abs(r.ship[1] - s0[1]) + Math.abs(r.ship[0] - s0[0]) === 2 && r.valid === 1 && r.hits === 1, `迴圈(前進)：前進 2 格、算有效迴圈（額外挑戰）${J({ s0, r })}`);
  ok(r.execs === 2, `展開的實際動作另計：2 個 ${r.execs}`);
  await place(); await typeSpec(pg, [{ loop: ["backward"] }]); await runIt(pg);
  r = await pg.evaluate(() => ({ valid: state.loopsValid }));
  ok(r.valid === 2, "迴圈(後退) 也算有效");
  await typeSpec(pg, [{ loop: ["turnLeft"] }]); await runIt(pg);
  r = await pg.evaluate(() => ({ valid: state.loopsValid, hit: records.loopHits.length }));
  ok(r.valid === 2 && r.hit === 2, "迴圈(左轉)：可以執行，但不算有效迴圈（不刷額外挑戰）");
  await place(); await typeSpec(pg, [{ loop: ["forward", "backward"] }]); await runIt(pg);
  ok((await pg.evaluate(() => state.loopsValid)) === 2, "迴圈(前進、後退) 回到原地：不算有效");
  // Level 3：迴圈裡的指令跑完後，環境只在回合末作用一次（和模擬、預判同一套）
  await enterLv(pg, "3-1");
  const sim = await pg.evaluate(() => { __T.buildProgram([{ loop: ["turnLeft"] }]); const o = __T.simulateFull(); return o && o.final && o.final.ship ? [o.final.ship.x, o.final.ship.y] : "none"; });
  await pg.evaluate(() => { program = []; renderCards(); });
  await typeSpec(pg, [{ loop: ["turnLeft"] }]); await runIt(pg);
  r = await pg.evaluate(() => ({ ship: [state.ship.x, state.ship.y], turns: state.turns, drift: records.runHistory[0].steps.length }));
  ok(r.turns === 1 && J(sim) === J(r.ship), `Level 3 迴圈 RUN：1 回合、實際位置＝模擬 ${J({ sim, r })}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("no-untangle", "B3. 1-4／1-5 不用迴圈、3-4／3-5 不解纏都能通關並解鎖")) {
  const { ctx, pg, errs } = await open();
  for (const [lv, route] of [["1-4", RC2_ROUTES["1-4"]], ["1-5", RC2_ROUTES["1-5"]], ["3-4", RC3_NO_UNTANGLE["3-4"]], ["3-5", RC3_NO_UNTANGLE["3-5"]]]) {
    await enterLv(pg, lv);
    await pg.evaluate(() => { LEVEL_ORDER.forEach(x => { if (x !== LEVEL.id) unlockedLevelIds.delete(x); }); unlockedLevelIds.add(LEVEL.id); });
    for (const seq of route) { if (!seq.length) { await waitIt(pg); continue; } await pg.evaluate(sq => __T.buildProgram(sq), seq); await runIt(pg); if (await pg.isVisible("#settle-dlg")) break; }
    const r = await pg.evaluate(() => ({ done: state.completed, loops: state.loopsValid || 0, unt: state.untangles || 0, next: nextLevelId(), settle: !document.getElementById("settle-dlg").hidden, mp: document.getElementById("mission-progress").innerText.replace(/\s+/g, " ") }));
    ok(r.done && r.settle && (lv === "3-5" || r.next), `${lv}：${lv[0] === "1" ? "沒有迴圈" : "沒有解纏"}也通關、結算、解鎖下一關 ${J({ ...r, mp: undefined })}`);
    ok(!/解纏 1 次|成功解纏\s*0／1/.test(r.mp.split("額外挑戰")[0]), `${lv}：主要任務沒有「解纏」項目「${r.mp.slice(0, 80)}」`);
    await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; document.querySelectorAll("#ending-dlg").forEach(d => { d.hidden = true; }); });
  }
  const txt = await pg.evaluate(() => LEVEL_ORDER.map(id => LEVELS[id].missionStudent || "").join("|") + document.body.innerText);
  ok(!/要成功解纏|並成功解纏|必須使用迴圈|一定要用迴圈/.test(txt), "沒有過時的強制文字");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("prediction", "B4. 預判：不自動出題、不鎖 RUN；自主預判；不答不扣分")) {
  const { ctx, pg, errs } = await open();
  for (const lv of ["1-2", "2-1", "3-1", "3-3"]) {
    await enterLv(pg, lv);
    const r1 = lv === "1-2" ? ["forward", "unload"] : ["forward"];
    await pg.evaluate(sq => __T.buildProgram(sq), r1); await sleep(100);
    const r = await pg.evaluate(() => ({ q: !!document.querySelector("#pred-body .pred-opts"), offer: !!document.getElementById("pred-optin"), run: !document.getElementById("btn-run").disabled, lock: !document.getElementById("run-lock").hidden }));
    ok(!r.q && r.run && !r.lock, `${lv}：第一次也不自動出題、RUN 可以直接按 ${J(r)}`);
    if (r.offer) {
      await pg.click("#pred-optin"); await sleep(100);
      const q = await pg.evaluate(() => ({ q: !!document.querySelector("#pred-body .pred-opts"), t: (document.querySelector("#pred-body .pred-target") || {}).textContent || "", run: !document.getElementById("btn-run").disabled }));
      ok(q.q && q.run, `${lv}：按「我想預判」才出題，仍可不答直接 RUN ${J(q.t)}`);
    }
    await runIt(pg);
    const after = await pg.evaluate(() => document.getElementById("pred-body").innerText + "|" + document.getElementById("hint").innerText);
    ok(!/沒有作答|沒有回答|未回答/.test(after), `${lv}：沒有作答不顯示「沒有作答」之類的訊息`);
  }
  if (await pg.evaluate(() => LEVEL.fogCycle || LEVEL.weatherSeq)) {
    // 霧天：題目只能選可見的海廢（引擎答案不外洩）
    const leak = await pg.evaluate(() => { const p = currentPredictionRaw(); return !!(p && p.targetId !== "ship" && fogHiddenIds().includes(p.targetId)); });
    ok(!leak, "霧天預判目標不是被霧遮住的海廢");
  }
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("recall", "B5. 找回程式：只取回上一組指令，船不回溯；等待不覆蓋；草稿要確認")) {
  const { ctx, pg, errs } = await open();
  await enterLv(pg, "2-1");
  ok(await pg.isDisabled("#pt-undo"), "還沒有 RUN 過：「找回程式」不能按");
  ok(/找回程式/.test(await pg.textContent("#pt-undo")), "按鈕名稱是「找回程式」");
  await B(pg, "forward"); await B(pg, "turnRight");
  ok(await pg.isDisabled("#pt-undo"), "編輯中途沒有快照：仍不能按（不是編輯復原）");
  await runIt(pg);
  const after = await pg.evaluate(() => ({ ship: [state.ship.x, state.ship.y, state.ship.dir], turns: state.turns, cargo: state.cargo.length, bottles: JSON.stringify(state.bottles) }));
  ok(!(await pg.isDisabled("#pt-undo")), "RUN 之後可以找回");
  await waitIt(pg);
  const w = await pg.evaluate(() => ({ turns: state.turns, ok: !document.getElementById("pt-undo").disabled }));
  ok(w.turns === after.turns + 1 && w.ok, "等待一回合：快照還在");
  const beforeRecall = await pg.evaluate(() => ({ ship: [state.ship.x, state.ship.y, state.ship.dir], turns: state.turns, bottles: JSON.stringify(state.bottles) }));
  await pg.click("#pt-undo"); await sleep(100);
  const r = await pg.evaluate(() => ({ spec: __T.programSpec(), ship: [state.ship.x, state.ship.y, state.ship.dir], turns: state.turns, bottles: JSON.stringify(state.bottles), hint: document.getElementById("hint").innerText }));
  ok(J(r.spec) === J(["forward", "turnRight"]) && J(r.ship) === J(beforeRecall.ship) && r.turns === beforeRecall.turns && r.bottles === beforeRecall.bottles, `找回剛剛的指令；船、回合、海廢都不回溯 ${J(r.spec)}`);
  ok(/船的位置不會改變/.test(r.hint), "說明「小船的位置不會改變」");
  ok(await pg.isDisabled("#pt-undo"), "和快照相同時不需要再找回（停用）");
  await pg.click("#pt-clear"); await B(pg, "backward");
  await pg.click("#pt-undo"); await sleep(80);
  let d = await pg.evaluate(() => ({ spec: __T.programSpec(), txt: document.getElementById("pt-undo").textContent }));
  ok(J(d.spec) === J(["backward"]) && /確認/.test(d.txt), `已有草稿：第一次按只提示確認，不覆寫 ${J(d)}`);
  await pg.click("#pt-undo"); await sleep(80);
  d = await pg.evaluate(() => __T.programSpec());
  ok(J(d) === J(["forward", "turnRight"]), "再按一次確認才換成剛剛的程式");
  await pg.evaluate(() => { document.getElementById("btn-run").click(); }); await sleep(30);
  ok(await pg.evaluate(() => !running || document.getElementById("pt-undo").disabled), "執行中不能找回");
  await idle(pg);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= C 互動練習 =======================
const CX = [13.72, 38.09, 61.72, 86.28], CY = [13.16, 37.67, 61.79, 86.25];
const objCell = (pg, sel) => pg.evaluate(([sel, CX, CY]) => {
  const b = document.getElementById("pr-board").getBoundingClientRect(), r = document.querySelector(sel).getBoundingClientRect();
  const px = (r.left + r.width / 2 - b.left) / b.width * 100, py = (r.top + r.height / 2 - b.top) / b.height * 100;
  const ix = CX.findIndex(c => Math.abs(c - px) < 1.2), iy = CY.findIndex(c => Math.abs(c - py) < 1.2);
  return ix < 0 || iy < 0 ? `off(${px.toFixed(1)},${py.toFixed(1)})` : "ABCD"[ix] + (iy + 1);
}, [sel, CX, CY]);
const prIdle = async pg => { for (let k = 0; k < 8 && !(await pg.evaluate(() => SeaPractice._busy())); k++) await sleep(40); for (let k = 0; k < 150 && await pg.evaluate(() => SeaPractice._busy()); k++) await sleep(60); await sleep(250); };
const fpState = pg => pg.evaluate(() => JSON.stringify({ s: state, p: __T.programSpec(), r: records, l: LEVEL.id, lv: LEVEL }));
if (section("practice", "C. 四個 4×4 互動練習：真的操作、引擎一致、不影響正式遊戲")) {
  const { ctx, pg, errs } = await open({ cfg: ",practice:true" });
  await enterLv(pg, "1-4"); await sleep(600);
  ok(await pg.evaluate(() => SeaPractice.isOpen()), "1-4 第一次進入自動打開迴圈練習");
  const f0 = await fpState(pg);
  const board = await pg.evaluate(() => ({ bg: document.querySelector("#pr-board .pr-bg").getAttribute("src"), cells: document.querySelectorAll("#pr-board .pr-cell").length, n: document.querySelectorAll("#practice-dlg").length }));
  ok(/board_4x4\.webp$/.test(board.bg) && board.cells === 0, `棋盤用 board_4x4.webp、沒有再疊一層格線 ${J(board)}`);
  ok(await objCell(pg, "#pr-ship") === "B4" && await objCell(pg, "#pr-layer .pr-waste") === "C2", "迴圈：小船在 B4 格子中心、寶特瓶在 C2 格子中心");
  const size = await pg.evaluate(() => { const b = document.getElementById("pr-board").getBoundingClientRect().width / 4, s = document.getElementById("pr-ship").getBoundingClientRect().width; return s / b; });
  ok(size > 0.55 && size < 0.72, `船約為格子的 55～70%（${size.toFixed(2)}）`);
  // 普通兩個前進：額度用完，不能再放拾取
  await pg.click('[data-add="forward"]'); await pg.click('[data-add="forward"]'); await pg.click('[data-add="pickup"]');
  let t = await pg.evaluate(() => document.getElementById("pr-pass").innerText);
  ok(/2 個單位/.test(t) && /用完/.test(t), `兩個前進就用完 2 個單位、拾取放不進去「${t.slice(0, 40)}」`);
  await pg.click("#pr-run"); await prIdle(pg);
  t = await pg.evaluate(() => document.getElementById("pr-pass").innerText);
  ok(/再試一次/.test(t) && /拾取/.test(t), `兩個前進沒有拾取：具體提示、可以重試「${t.slice(0, 50)}」`);
  await pg.click("#pr-clear");
  await pg.click('[data-add="loop"]'); await pg.click('[data-add="forward"]'); await pg.click('[data-add="end"]'); await pg.click('[data-add="pickup"]');
  ok(/外部單位 2\/2/.test(await pg.textContent(".pr-units")), "迴圈(前進)＋拾取＝2 個外部單位");
  await pg.evaluate(() => { window.__busyLog = []; const iv = setInterval(() => { if (SeaPractice._busy()) window.__busyLog.push([...document.querySelectorAll("#pr-side button")].filter(b => !b.disabled).length); }, 25); setTimeout(() => clearInterval(iv), 3000); document.getElementById("pr-run").click(); });
  await sleep(200);
  const busyNow = await pg.evaluate(() => window.__busyLog.slice());
  ok(busyNow.length > 0 && busyNow.every(n => n === 0), `動畫中按鈕全部停用（防連點）${J(busyNow.slice(0, 6))}`);
  const mid = await objCell(pg, "#pr-ship");
  await prIdle(pg);
  t = await pg.evaluate(() => document.getElementById("pr-pass").innerText);
  const endCell = await objCell(pg, "#pr-ship");
  ok(/撿到了/.test(t) && /省的是指令空間/.test(t) && endCell === "B2", `B4 → B3 → B2、右側 C2 拾取成功；說明省的是指令空間（途中 ${mid}，終點 ${endCell}）「${t.slice(0, 30)}」`);
  ok(await pg.isVisible("#pr-done"), "完成後出現「回到關卡」");
  await shot(pg, "rc3-practice-loop.png");
  await pg.click("#pr-done"); await sleep(100);
  ok(await fpState(pg) === f0, "迴圈練習沒有改變正式遊戲（state、程式、紀錄、LEVEL）");

  // 洋流
  await pg.evaluate(() => SeaPractice.open("current")); await sleep(200);
  ok(await objCell(pg, "#pr-ship") === "C3" && await objCell(pg, "#pr-layer .pr-waste") === "A3", "洋流示範：船 C3、瓶 A3");
  for (let k = 0; k < 5; k++) await pg.click("#pr-run", { force: true, noWaitAfter: true }).catch(() => {});
  await prIdle(pg);
  const c1 = { ship: await objCell(pg, "#pr-ship"), w: await objCell(pg, "#pr-layer .pr-waste"), next: await pg.evaluate(() => document.querySelectorAll(".pr-nextbtn").length), txt: await pg.textContent("#pr-pass") };
  ok(c1.ship === "D3" && c1.w === "B3" && /距離<?\/?b?>?沒有變|沒有變/.test(c1.txt), `一起往東漂 1 格（D3、B3），距離不變 ${J({ s: c1.ship, w: c1.w })}`);
  ok(c1.next === 1, `快速連點 5 次：只有一個「下一步」按鈕（${c1.next}）`);
  await shot(pg, "rc3-practice-current-demo.png");
  await pg.click("#pr-nextbtn"); await sleep(150);
  ok(await objCell(pg, "#pr-ship") === "D3" && await objCell(pg, "#pr-layer .pr-waste") === "A3", "小任務：船 D3（朝南）、瓶 A3");
  await pg.click("#pr-c-pick"); await prIdle(pg);
  t = await pg.textContent("#pr-pass");
  ok(/沒有成功/.test(t), "太早拾取：引擎判定沒有成功（洋流照常推動）");
  await pg.click("#pr-reset"); await sleep(100);
  await pg.click("#pr-wait"); await prIdle(pg); await pg.click("#pr-wait"); await prIdle(pg);
  ok(await objCell(pg, "#pr-ship") === "D3" && await objCell(pg, "#pr-layer .pr-waste") === "C3", "等兩回合：小船被邊界擋住留在 D3、瓶漂到 C3（作業格）");
  await pg.click("#pr-c-pick"); await prIdle(pg);
  t = await pg.textContent("#pr-pass");
  ok(/撿到了/.test(t) && /邊界擋住/.test(t) && await pg.isVisible("#pr-done"), `小任務完成，說明原因「${t.slice(0, 40)}」`);
  await shot(pg, "rc3-practice-current.png");
  await pg.click("#pr-done");

  // 天氣
  for (const [round, final] of [[0, "C2"], [1, "C1"]]) {
    if (round === 0) { await pg.evaluate(() => SeaPractice.open("weather")); await sleep(200); }
    ok(await objCell(pg, "#pr-ship") === "B4", `天氣${round ? "（強風）" : "（弱風）"}：船 B4 朝北`);
    await pg.click("#pr-c-fwd"); await pg.click("#pr-nextbtn"); await prIdle(pg);
    ok(await objCell(pg, "#pr-ship") === "B3", "① 指令：前進到 B3");
    await pg.click("#pr-nextbtn"); await prIdle(pg);
    ok(await objCell(pg, "#pr-ship") === "C3", "② 洋流：往東到 C3（船頭不轉）");
    ok(await pg.evaluate(() => document.getElementById("pr-ship").dataset.dir) === "up", "漂移不改變船頭方向");
    await pg.click(`.pr-pick[data-x="${"ABCD".indexOf(final[0]) + 1}"][data-y="${final[1]}"]`); await prIdle(pg);
    t = await pg.textContent("#pr-pass");
    const endC = await objCell(pg, "#pr-ship");
    ok(endC === final && /選對了/.test(t), `③ 風${round ? "（強風逐格 2 格）" : "（弱風 1 格）"}：終點 ${final}，選對了（實際 ${endC}）「${t.slice(0, 50)}」`);
    if (round === 0) { await shot(pg, "rc3-practice-weather.png"); ok(await pg.evaluate(() => document.querySelectorAll(".pr-nextbtn").length) === 1, "只有一個「下一個示範」按鈕"); await pg.click("#pr-nextbtn"); await sleep(150); }
  }
  ok(await pg.isVisible("#pr-done"), "天氣練習完成");
  await pg.click("#pr-done");

  // 解纏
  await pg.evaluate(() => SeaPractice.open("untangle")); await sleep(200);
  ok(await objCell(pg, "#pr-ship") === "B3" && await objCell(pg, "#pr-layer .pr-waste") === "C3", "解纏：船 B3 朝北、塑膠袋纏在 C3 礁石");
  const z = await pg.evaluate(() => ({ bag: +getComputedStyle(document.querySelector("#pr-layer .pr-waste")).zIndex, reef: +getComputedStyle(document.querySelector("#pr-layer .pr-reef")).zIndex }));
  ok(z.bag > z.reef, `塑膠袋畫在礁石上方（不被遮住）${J(z)}`);
  await pg.click('[data-add="pickup"]'); await pg.click("#pr-run"); await prIdle(pg);
  t = await pg.textContent("#pr-say");
  ok(/先解纏，再拾取/.test(t), `先拾取：提示「塑膠袋被礁石卡住了，先解纏，再拾取」`);
  await pg.click("#pr-nextbtn").catch(() => {}); await sleep(100);
  await pg.click('[data-add="untangle"]'); await pg.click('[data-add="pickup"]'); await pg.click("#pr-run"); await prIdle(pg);
  t = await pg.textContent("#pr-pass");
  ok(/先「解纏」再「拾取」/.test(t) && await pg.isVisible("#pr-done"), `解纏 → 拾取 同一回合成功「${t.slice(0, 30)}」`);
  await shot(pg, "rc3-practice-untangle.png");
  // 動畫中關閉：不留背景動作
  await pg.click("#pr-again"); await sleep(100); await pg.click('[data-add="untangle"]'); await pg.click('[data-add="pickup"]'); await pg.click("#pr-run"); await sleep(120);
  await pg.click("#pr-x"); await sleep(1200);
  const after = await pg.evaluate(() => ({ open: SeaPractice.isOpen(), busy: SeaPractice._busy(), layer: document.getElementById("pr-layer").children.length, dlg: document.querySelectorAll("#practice-dlg").length }));
  ok(!after.open && !after.busy && after.layer === 0 && after.dlg === 1, `動畫中關閉：沒有背景動作、沒有殘留 DOM ${J(after)}`);
  for (let k = 0; k < 4; k++) { await pg.evaluate(() => SeaPractice.open("current")); await pg.click("#pr-x"); }
  ok(await pg.evaluate(() => document.querySelectorAll("#practice-dlg, .pr-nextbtn").length) === 1, "多次開關：只有一個練習視窗、沒有重複按鈕");
  ok(await fpState(pg) === f0, "四個練習都沒有改變正式遊戲");
  ok(await pg.evaluate(() => MAP_SIZE === 8 && !LEVEL.mapSize && document.querySelectorAll("#board .cell").length === 64), "正式地圖仍是 8×8");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("tangle-order", "C. 纏繞：事件 →「海廢被困住了！」情報 → 解纏說明；先撿走就不強制")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await enterLv(pg, "3-4");
  const seq = [];
  const drain = async () => { for (let k = 0; k < 8; k++) { await sleep(250); const c = await pg.evaluate(() => SeaTutorial.snapshot().current); if (!c) break; if (!seq.includes(c)) seq.push(c); await pg.click("#coach-x").catch(() => pg.evaluate(() => SeaTutorial.dismiss())); } };
  await drain();
  for (let k = 0; k < 4 && !seq.includes("tip-l3-tangle"); k++) { await waitIt(pg); await drain(); }
  const iE = seq.indexOf("info-entangle"), iT = seq.indexOf("tip-l3-tangle");
  ok(iE >= 0 && iT > iE, `「海廢被困住了！」情報在解纏說明之前 ${J(seq)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= D 美術、介面、動畫 =======================
if (section("visual", "D. 橫幅、卸載圖、勾勾、霧、情報圖、階段標籤")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await enterLv(pg, "1-2");
  const h = await pg.evaluate(() => { const t = document.querySelector("#game-screen .top"), cs = getComputedStyle(t); return { bg: cs.backgroundImage.includes("rc3/ui/header.webp"), size: cs.backgroundSize, h1: t.querySelector("h1").textContent, more: !!t.querySelector("#more-btn"), pill: !!t.querySelector("#current-level-pill") }; });
  ok(h.bg && /cover/.test(h.size) && h.h1 === "SEA SAVER" && h.more && h.pill, `新橫幅是背景層（等比例 cover），標題、Level、更多仍是 DOM ${J(h)}`);
  const u = await pg.evaluate(() => [...document.querySelectorAll('[data-btn="unload"] img, #cmd-unload img')].map(i => ({ src: i.getAttribute("src"), w: i.naturalWidth, h: i.naturalHeight })));
  ok(u.length && u.every(x => /rc3\/cards\/SEA_SAVER_unload_RC2\.webp/.test(x.src) && (x.w === 0 || (x.w === 400 && x.h === 460))), `所有卸載圖換成新版（400×460）${J(u)}`);
  await pg.evaluate(() => __T.buildProgram(["unload"]));
  const pimg = await pg.evaluate(() => document.querySelector("#program .bslot img").getAttribute("src"));
  ok(/unload_RC2/.test(pimg), "程式排列區的卸載也是新圖");
  await pg.evaluate(() => { LEVEL_ORDER.slice(0, 6).forEach(x => completedLevelIds.add(x)); setMainScreen("levels"); }); await sleep(300);
  const ck = await pg.evaluate(() => [...document.querySelectorAll('.level-node[data-st="done"]')].map(n => { const st = n.querySelector(".status"), b = st.getBoundingClientRect(), d = n.querySelector(".station-disc").getBoundingClientRect();
    return { txt: st.textContent.trim(), before: getComputedStyle(st, "::before").content, after: getComputedStyle(st, "::after").content, topRight: b.left > d.left + d.width / 2 && b.top <= d.top + 8, label: n.querySelector(".st-text").textContent }; }));
  ok(ck.length === 6 && ck.every(c => c.txt === "✓" && (c.before === "none" || c.before === "normal") && (c.after === "none" || c.after === "normal") && c.topRight && /已完成/.test(c.label)), `完成的任務站只有一個勾勾、固定在右上、有文字 ${J(ck[0])}`);
  const isl = await pg.evaluate(() => Math.round(document.querySelector(".island-img").getBoundingClientRect().width));
  ok(isl >= 160, `選關三島放大（${isl}px，RC2 是 148px）`);
  await shot(pg, "rc3-levels.png");
  // 霧：隱藏的海廢不畫、不留標記
  await enterLv(pg, "3-3");
  await pg.evaluate(() => { state.turns = 1; renderBoard(); renderCards(); }); await sleep(200);
  const f = await pg.evaluate(() => { const hid = [...fogHiddenIds()]; return { fog: document.body.dataset.fog, hidden: hid.length, marks: document.querySelectorAll("#board .fog-mark").length, imgs: hid.filter(id => document.querySelector(`#board [data-wid="${id}"]`)).length,
    cells: hid.map(id => { const w = state.bottles.find(b => b.id === id); const c = document.querySelector(`#board .cell[aria-label="${cellName(w[0], w[1])}"]`); return c ? c.className : ""; }) }; });
  ok(f.fog === "1" && f.hidden > 0 && f.marks === 0 && f.imgs === 0 && f.cells.every(c => !/cluster|entangled/.test(c)), `霧天：${f.hidden} 個隱藏海廢不畫、不留 🌫️ 標記、格子沒有洩漏的 class ${J(f)}`);
  await shot(pg, "rc3-fog.png");
  // 情報圖
  const inf = await pg.evaluate(() => { const r = SeaTutorial.list ? SeaTutorial.list() : null; return null; });
  const srcs = await pg.evaluate(() => [...document.scripts].length);
  void inf; void srcs;
  // 階段標籤：Level 3 預判 RUN 後「① 指令執行後 ② 洋流後 ③ 風後」
  await enterLv(pg, "3-1");
  await pg.evaluate(() => __T.buildProgram(["turnLeft"])); await pg.click("#pred-optin"); await sleep(100);
  await pg.evaluate(() => __T.answerCorrect());
  await pg.click("#btn-run");
  let labels = [];
  for (let k = 0; k < 200; k++) { await sleep(40); const l = await pg.evaluate(() => [...document.querySelectorAll("#board .path-label")].map(t => t.textContent)); if (l.length) { labels = l; break; } }
  await idle(pg);
  ok(labels.some(l => /① 指令執行後/.test(l)) && labels.some(l => /洋流後/.test(l)) && labels.some(l => /風後/.test(l)) && !labels.some(l => /環境前|環境後/.test(l)), `階段標籤依實際階段：${J(labels)}`);
  const res = await pg.evaluate(() => document.getElementById("pred-body").innerText);
  ok(/指令執行後：/.test(res) && /洋流後：/.test(res) && /風後：/.test(res), `預判結果寫出 指令執行後 → 洋流後 → 風後「${res.replace(/\s+/g, " ").slice(0, 80)}」`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("info-img", "D. 海洋情報換成高清新圖（依標題對應、等比例）")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await enterLv(pg, "2-1");
  for (let k = 0; k < 8; k++) { if (!(await pg.evaluate(() => SeaTutorial.snapshot().visible))) break; await pg.click("#coach-x").catch(() => {}); await sleep(80); }
  for (let k = 0; k < 6; k++) {
    await pg.evaluate(n => tutEmit("runEnd", { no: n, turn: n, fatal: false, completed: false, statuses: [], loops: [] }), k + 1); await sleep(400);
    const cur = await pg.evaluate(() => SeaTutorial.snapshot().current || "");
    if (/^info-/.test(cur)) break;
    if (cur) await pg.click("#coach-x").catch(() => {});
  }
  const r = await pg.evaluate(() => { const im = document.querySelector("#coach .info-fig img"); return im ? { src: im.getAttribute("src"), nw: im.naturalWidth, nh: im.naturalHeight, w: im.getBoundingClientRect().width, h: im.getBoundingClientRect().height, title: document.getElementById("coach-title").textContent } : null; });
  ok(r && /rc3\/info\/02_current\.webp/.test(r.src) && /旅行/.test(r.title) && (!r.nw || Math.abs(r.w / r.h - r.nw / r.nh) < 0.03), `「海廢也會旅行！」用新圖、比例不變 ${J(r)}`);
  await shot(pg, "rc3-info.png");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("layout", "D. 五種寬度與短視窗：練習、故事、地圖、結算都可操作、沒有橫向捲動")) {
  for (const [w, hgt] of [[1440, 900], [1366, 768], [1024, 768], [820, 1180], [390, 844], [1366, 620]]) {
    const { ctx, pg, errs } = await open({ vp: { width: w, height: hgt }, cfg: ",story:true" });
    const hs = async () => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await pg.click("#home-start"); await sleep(400);
    const st = await pg.evaluate(() => { const d = document.querySelector("#story-dlg .dlg"); const r = d.getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth + 1, next: (b => b.bottom <= innerHeight + 1 || d.scrollHeight > d.clientHeight)(document.getElementById("story-next").getBoundingClientRect()) }; });
    for (let k = 0; k < 3; k++) await pg.click("#story-next");
    const isl = await pg.evaluate(() => [...document.querySelectorAll(".story-islands img")].map(i => { const r = i.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }));
    ok(st.fits && isl.every(Boolean) && await hs() === 0, `${w}×${hgt} 故事：視窗在畫面內、第四幕三島不裁切、沒有橫向捲動 ${J({ st, isl })}`);
    if (w === 1366 && hgt === 768) await shot(pg, "rc3-story-islands.png");
    await pg.click("#story-next");
    ok(await hs() === 0, `${w}×${hgt} 關卡地圖沒有橫向捲動`);
    for (const kind of ["loop", "current", "weather", "untangle"]) {
      await pg.evaluate(k => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); setMainScreen("game"); SeaPractice.open(k); }, kind); await sleep(250);
      const g = await pg.evaluate(() => { const d = document.querySelector("#practice-dlg .dlg"), b = document.getElementById("pr-board").getBoundingClientRect(), r = d.getBoundingClientRect();
        const btns = [...document.querySelectorAll("#pr-side button:not([disabled])")]; const first = btns[0] && btns[0].getBoundingClientRect();
        return { inX: r.left >= -1 && r.right <= innerWidth + 1, board: b.width > 150, scroll: d.scrollHeight > d.clientHeight ? "scroll" : "fit", btnH: first ? Math.round(first.height) : 0 }; });
      ok(g.inX && g.board && g.btnH >= 40 && await hs() === 0, `${w}×${hgt} ${kind} 練習：在畫面內、棋盤夠大、按鈕可觸及（${g.btnH}px）${J(g)}`);
      if (w === 390 && kind === "weather") await shot(pg, "rc3-practice-weather-390.png");
      await pg.click("#pr-x");
    }
    ok(errs.length === 0, `${w}×${hgt} 沒有頁面錯誤 ${errs.join(" ")}`);
    await ctx.close();
  }
}

console.log(`\n檢查 ${checks} 項`);
console.log(fails.length ? `結果：失敗 ${fails.length} 項` : "結果：全部通過");
await browser.close(); srv.close();
process.exit(fails.length ? 1 : 0);
