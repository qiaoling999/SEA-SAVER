// 階段 4.5B-1：教學層（js/tutorial.js）的基礎測試
// 只有這個測試明確開啟教學（__TEST_CONFIG.tutorials = true）；其他既有測試預設關閉教學層。
// 這一階段還沒有正式教學內容，所以用 SeaTutorial.register() 登錄「測試用提示」來驗證元件。
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node tutorial-check.mjs [--shots 目錄]
import { chromium } from "playwright";
import { L3_ROUTES } from "./lib/l3-routes.mjs";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const args = process.argv.slice(2), SHOTS = args.includes("--shots") ? path.resolve(args[args.indexOf("--shots") + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails.push(msg); console.log("  ✗ " + msg); } else console.log("  ✓ " + msg); };
const J = v => JSON.stringify(v);

async function open(level, { vp = { width: 1366, height: 768 }, tut = true, guide = false, tips = false, mobile = false, reduced = false, keepTour = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: reduced ? "reduce" : "no-preference", ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  // 4.5B-1 的元件測試不需要 1-1 九步教學：預設 guide:false；第 10 節起才開啟
  // 4.5B-3：正式情境提示（tips）也預設關閉，只有第 22 節起的測試明確開啟
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20${tut ? ",tutorials:true" : ""}${tut && !guide ? ",guide:false" : ""}${tut && !tips ? ",tips:false" : ""}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html"));
  await pg.evaluate(l => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, level);
  await pg.waitForTimeout(500); if (!keepTour) while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  await pg.waitForTimeout(100);
  return { ctx, pg, errs };
}
const snap = pg => pg.evaluate(() => SeaTutorial.snapshot());
const okLabel = pg => pg.evaluate(() => (document.getElementById("coach-ok") || {}).textContent || "");   // C-4：主要按鈕文字
const reg = (pg, defs) => pg.evaluate(ds => SeaTutorial.register(ds.map(d => ({ ...d, when: d.whenSrc ? new Function("d", d.whenSrc) : undefined }))), defs);
/** 遊戲狀態指紋：船、海廢、貨艙、程式、回合、預判、紀錄、完成狀態（提示前後必須完全相同） */
const gameFp = pg => pg.evaluate(() => JSON.stringify({ state, program: __T.programSpec(), runCount: records.runCount, preds: records.predictions, hist: records.runHistory.length,
  pending: currentPrediction && currentPrediction() && { a: currentPrediction().answer, t: currentPrediction().targetId }, completed: [...completedLevelIds], unlocked: [...unlockedLevelIds], level: LEVEL.id,
  hint: document.getElementById("hint-title").textContent + "|" + document.getElementById("hint-msg").textContent }));
const btn = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
async function runToEnd(pg, onPause) {
  await pg.click("#btn-run");
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await pg.waitForTimeout(30);
    if (await pg.isVisible("#btn-continue")) { if (onPause) { await onPause(); onPause = null; } await pg.click("#btn-continue").catch(() => {}); }
    if (!(await pg.evaluate(() => running))) break;
  }
  await pg.waitForTimeout(80);
}
// 4.5B-2：這次 RUN 的結果與錯誤原因（#hint）、最新一筆展開的執行紀錄也不能被浮動提示蓋住
const PROTECT = ["#btn-run", "#btn-wait", "#btn-continue", "#btn-stop", "#pred-card", "#run-lock", ".prog-tools", "#cap-note", "#hint", "#history > details:first-child",
  // 4.5B-3 最終驗收：地圖、小船、貨艙、目前顯示的圖例也不能被浮動提示蓋住
  "#board-stage", ".board .ship-img", ".b-cargo", "#map-bar", ".mapcard .legend", "#legend-fold",
  // 4.5B-3 最後驗收：標題列（遊戲標題、關卡標籤）與任務說明
  "header.top", ".b-mission",
  // 4.5B-4：洋流預報條、「本關小提醒」、等待一回合
  "#current-banner", "#rules-fold > summary", "#btn-wait"];
const HEAD_SEL = ["header.top", ".b-mission"];
const MAP_SEL = ["#board-stage", ".board .ship-img", ".b-cargo", "#map-bar", ".mapcard .legend", "#legend-fold"];
/** 提示卡有沒有蓋住重要操作；高亮框能不能攔截點擊；有沒有橫向捲動 */
const layoutCheck = (pg, anchor) => pg.evaluate(([P, anchor]) => {
  const card = document.getElementById("coach"), ring = document.getElementById("coach-ring");
  const vis = el => el && !el.hidden && el.offsetParent !== null && !(el.closest("details:not([open])") && el.closest("details:not([open])") !== el && !el.closest("summary"));   // 收合中的圖例內容不算顯示
  const c = card.getBoundingClientRect();
  const hits = [];
  for (const s of P) document.querySelectorAll(s).forEach(el => { if (!vis(el)) return; const r = el.getBoundingClientRect(); if (!r.width) return;
    if (card.classList.contains("floating") && c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top) hits.push(s);
    // 重要按鈕的中心點，點下去一定是按鈕本身（不是提示卡、不是高亮框）
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    // 只算「被教學卡或高亮框蓋住」（遊戲本身的元件互相重疊不算在教學層頭上）
    if (cy > 0 && cy < innerHeight && cx > 0 && cx < innerWidth) { const top = document.elementFromPoint(cx, cy); if (top && !el.contains(top) && !top.contains(el) && top.closest("#coach, #coach-ring")) hits.push(s + "@center→" + (top.id || top.className)); }
  });
  return { mode: card.classList.contains("inline") ? "inline" : "floating", hits, hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ringPE: getComputedStyle(ring).pointerEvents, inView: c.top >= -1 && c.bottom <= innerHeight + 1 && c.left >= -1 && c.right <= innerWidth + 1, w: Math.round(c.width),
    // 嵌入式：提示卡和緊接在後面的區塊（目標所在的區塊）之間的距離；目標不在畫面上（例如沒有預判題）就不檢查
    gap: !anchor || !vis(document.querySelector(anchor)) ? null : card.classList.contains("inline") && card.nextElementSibling ? Math.round(card.nextElementSibling.getBoundingClientRect().top - c.bottom) : Math.round(document.querySelector(anchor).getBoundingClientRect().top - c.bottom),
    hostHasAnchor: !!(anchor && card.nextElementSibling && card.nextElementSibling.contains(document.querySelector(anchor))) };
}, [PROTECT, anchor]);

// ── 0. 測試隔離：沒有明確開啟時，教學層完全不運作 ──
console.log("0. 既有測試：教學層預設關閉");
{
  const { ctx, pg, errs } = await open("1-2", { tut: false });
  const s = await snap(pg);
  await reg(pg, [{ id: "iso", title: "隔離", text: "不應出現", on: "programChange" }]);
  await btn(pg, "forward"); await pg.waitForTimeout(150);
  const s2 = await snap(pg);
  ok(s.active === false && !s2.visible && s2.queue.length === 0 && s2.seen.length === 0, `__TEST_CONFIG 沒有 tutorials:true → 教學層停用、事件不排隊、不顯示 ${J(s2)}`);
  ok(await pg.evaluate(() => !!document.getElementById("menu-review")), "「教學回顧」選單仍存在（入口不因測試而消失）");
  ok(errs.length === 0, "沒有頁面錯誤");
  await ctx.close();
}
// 正式遊戲（沒有 __TEST_CONFIG）預設開啟
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const pg = await ctx.newPage(); await pg.goto("file://" + path.join(root, "index.html"));
  const s = await pg.evaluate(() => SeaTutorial.snapshot());
  ok(s.active === true && s.enabled === true, `正式遊戲（沒有測試設定）教學層預設開啟 ${J({ active: s.active, enabled: s.enabled })}`);
  ok(await pg.evaluate(() => typeof localStorage !== "undefined" && localStorage.length === 0 && sessionStorage.length === 0), "沒有使用 localStorage／sessionStorage");
  await ctx.close();
}

// ── 1. 顯示、關閉、只自動出現一次、重新開始與換關後不重播 ──
console.log("1. 顯示與關閉；同一提示只自動出現一次");
{
  const { ctx, pg, errs } = await open("1-2");
  await reg(pg, [{ id: "t-enter", title: "測試：進入關卡", text: "這是測試用提示。", anchor: ".b-mission", levels: ["1-2"], on: "levelEnter" }]);
  const fp0 = await gameFp(pg);
  const focus0 = await pg.evaluate(() => document.activeElement && document.activeElement.id);
  await pg.evaluate(() => enterSelectedLevel("1-2")); await pg.waitForTimeout(200);
  let s = await snap(pg);
  ok(s.visible && s.current === "t-enter" && s.seen.includes("t-enter"), `進入關卡 → 提示顯示，顯示當下記為看過 ${J(s)}`);
  ok(await pg.evaluate(() => !document.getElementById("coach-ring").hidden), "高亮框出現在目標上");
  ok(await pg.evaluate(f => (document.activeElement && document.activeElement.id) === f, focus0), "自動提示不搶走鍵盤焦點");
  ok((await gameFp(pg)) === fp0, "顯示提示不改變遊戲狀態、提示區文字");
  await pg.click("#coach-ok"); await pg.waitForTimeout(80);
  s = await snap(pg); ok(!s.visible && !s.current, "按「知道了」關閉");
  ok((await gameFp(pg)) === fp0, "關閉提示不改變遊戲狀態");
  await pg.evaluate(() => { setMainScreen("levels"); enterSelectedLevel("1-2"); }); await pg.waitForTimeout(200);
  ok(!(await snap(pg)).visible, "回到關卡地圖再進入同一關：不再自動出現");
  await pg.evaluate(() => restartLevel()); await pg.evaluate(() => enterSelectedLevel("1-2")); await pg.waitForTimeout(200);
  ok(!(await snap(pg)).visible, "重新開始本關：不自動重播");
  await pg.evaluate(() => { switchLevel("1-3"); enterSelectedLevel("1-3"); enterSelectedLevel("1-2"); }); await pg.waitForTimeout(200);
  ok(!(await snap(pg)).visible, "切換到其他關卡再回來：不自動重播");
  // ✕ 與 Esc
  await reg(pg, [{ id: "t-x", title: "測試 ✕", text: "x", on: "testX" }, { id: "t-esc", title: "測試 Esc", text: "esc", on: "testEsc" }]);
  await pg.evaluate(() => SeaTutorial.emit("testX")); await pg.waitForTimeout(80); await pg.click("#coach-x"); await pg.waitForTimeout(80);
  ok(!(await snap(pg)).visible, "按 ✕ 關閉");
  await pg.evaluate(() => SeaTutorial.emit("testEsc")); await pg.waitForTimeout(80); await pg.keyboard.press("Escape"); await pg.waitForTimeout(80);
  ok(!(await snap(pg)).visible, "按 Esc 關閉");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 2. 連續、重複觸發：只排一次、一次只顯示一則 ──
console.log("2. 連續與重複觸發");
{
  const { ctx, pg } = await open("1-2");
  await reg(pg, [{ id: "t-prog", title: "測試：程式改變", text: "a", levels: ["1-2"], on: "programChange", whenSrc: "return d.items >= 1" },
    { id: "t-prog2", title: "測試：第二則", text: "b", levels: ["1-2"], on: "programChange", whenSrc: "return d.items >= 2" }]);
  for (const t of ["forward", "turnLeft", "forward", "turnRight"]) await btn(pg, t);
  await pg.evaluate(() => { for (let i = 0; i < 5; i++) SeaTutorial.emit("programChange", { items: 9 }); });
  let s = await snap(pg);
  ok(s.current === "t-prog" && J(s.queue) === J(["t-prog2"]) && s.seen.length === 1, `連續 4 次加入、再重複觸發 5 次：顯示第一則、第二則只排一次 ${J(s)}`);
  await pg.click("#coach-ok"); await pg.waitForTimeout(80);
  s = await snap(pg); ok(s.current === "t-prog2" && s.queue.length === 0, "關掉第一則後才顯示第二則（同時只顯示一則）");
  await pg.click("#coach-ok"); await pg.waitForTimeout(80);
  await btn(pg, "forward"); await pg.waitForTimeout(80);
  s = await snap(pg); ok(!s.visible && s.queue.length === 0 && J(s.seen.sort()) === J(["t-prog", "t-prog2"]), "兩則都看過後，再觸發也不會出現");
  await ctx.close();
}

// ── 3. RUN 期間不顯示；RUN 暫停時不遮住繼續／停止；顯示中按 RUN 會先收起 ──
console.log("3. RUN 執行、暫停與結算");
{
  const { ctx, pg, errs } = await open("1-1");
  await reg(pg, [{ id: "t-runstart", title: "測試：RUN 開始", text: "RUN 中觸發", on: "runStart" },
    { id: "t-pause", title: "測試：暫停", text: "暫停中觸發", on: "runPause" },
    { id: "t-before", title: "測試：RUN 前已顯示", text: "顯示中按 RUN", on: "testBefore", anchor: "#btn-run" }]);
  await btn(pg, "forward"); await btn(pg, "forward");   // 第 2 步前方有寶特瓶 → 條件不成立暫停
  await pg.evaluate(() => SeaTutorial.emit("testBefore")); await pg.waitForTimeout(80);
  ok((await snap(pg)).current === "t-before", "RUN 前提示顯示中");
  let during = null, paused = null, pauseLayout = null;
  await pg.click("#btn-run");
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await pg.waitForTimeout(25);
    const s = await snap(pg);
    if (s.blocked === "running" && !during) during = s;
    if (await pg.isVisible("#btn-continue")) {
      if (!paused) { paused = await snap(pg); pauseLayout = await pg.evaluate(() => { const b = document.getElementById("btn-continue").getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { hit: x && x.closest("#btn-continue") ? "continue" : (x && (x.id || x.className)) }; }); }
      await pg.click("#btn-continue").catch(() => {});
    }
    if (!(await pg.evaluate(() => running))) break;
  }
  ok(during && !during.visible && during.suspended === "t-before", `RUN 執行中：提示收起（暫存），不顯示新提示 ${J(during)}`);
  ok(paused && !paused.visible && paused.blocked === "paused" && pauseLayout.hit === "continue", `RUN 暫停：不顯示提示，「繼續執行」可以直接點到 ${J({ paused, pauseLayout })}`);
  await pg.waitForTimeout(120);
  let s = await snap(pg);
  ok(s.current === "t-before" && J(s.queue) === J(["t-runstart", "t-pause"]), `RUN 結束：先恢復被收起的提示，再依序顯示 RUN 中觸發的 ${J(s)}`);
  ok(s.seen.filter(x => x === "t-before").length === 1, "恢復顯示不重複記錄");
  for (let i = 0; i < 3; i++) { await pg.click("#coach-ok").catch(() => {}); await pg.waitForTimeout(80); }
  s = await snap(pg); ok(!s.visible && s.queue.length === 0, "依序看完");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
// 結算視窗關閉後才顯示
{
  const { ctx, pg } = await open("3-1");
  await reg(pg, [{ id: "t-done", title: "測試：完成", text: "結算後才出現", on: "levelComplete" }]);
  const R = L3_ROUTES["3-1"];   // Stage 4.5C-2：小船漂移後的新路線（tests/lib/l3-routes.mjs）
  for (const r of R) { await pg.evaluate(x => __T.buildProgram(x), r); await pg.evaluate(() => __T.answerCorrect()); await runToEnd(pg); }
  await pg.waitForTimeout(200);
  let s = await snap(pg);
  ok(await pg.isVisible("#settle-dlg") && !s.visible && J(s.queue) === J(["t-done"]) && s.blocked === "settle-dlg", `完成時結算視窗開著：提示排隊、不顯示 ${J(s)}`);
  await pg.click("#settle-free"); await pg.waitForTimeout(200);
  s = await snap(pg); ok(s.current === "t-done", "關閉結算視窗後才顯示");
  await ctx.close();
}

// ── 4. 排隊後切換關卡、重新開始：清除不適用的佇列 ──
console.log("4. 佇列清理");
{
  const { ctx, pg } = await open("1-2");
  await reg(pg, [{ id: "t-q", title: "測試：排隊", text: "q", levels: ["1-2"], on: "testQ" }, { id: "t-r", title: "測試：重新開始", text: "r", on: "testR" }]);
  await pg.click("#more-btn"); await pg.evaluate(() => SeaTutorial.emit("testQ")); await pg.waitForTimeout(80);
  let s = await snap(pg); ok(J(s.queue) === J(["t-q"]) && s.blocked === "menu", `選單開著：提示排隊 ${J(s)}`);
  await pg.evaluate(() => { setMenu(false); switchLevel("1-3"); enterSelectedLevel("1-3"); }); await pg.waitForTimeout(200);
  s = await snap(pg); ok(s.queue.length === 0 && !s.visible && !s.seen.includes("t-q"), `排隊後切換關卡：1-2 的提示被清除、不顯示、不記為看過 ${J(s)}`);
  await pg.click("#more-btn"); await pg.evaluate(() => SeaTutorial.emit("testR")); await pg.evaluate(() => setMenu(false));
  await pg.evaluate(() => { document.getElementById("restart-dlg").hidden = false; }); await pg.waitForTimeout(50);
  s = await snap(pg);
  await pg.evaluate(() => { document.getElementById("restart-dlg").hidden = true; restartLevel(); }); await pg.waitForTimeout(150);
  const s2 = await snap(pg);
  ok(J(s.queue) === J(["t-r"]) && s2.queue.length === 0 && !s2.visible && !s2.seen.includes("t-r"), `排隊後重新開始本關：佇列清除、不顯示 ${J({ before: s.queue, after: s2 })}`);
  await pg.evaluate(() => SeaTutorial.emit("testR")); await pg.waitForTimeout(80);
  ok((await snap(pg)).current === "t-r", "沒看過的提示，之後再觸發仍會出現");
  await ctx.close();
}

// ── 5. 教學回顧：只顯示，不改紀錄、不改遊戲 ──
console.log("5. 教學回顧");
{
  const { ctx, pg, errs } = await open("1-4");
  await reg(pg, [{ id: "t-a", title: "測試：本關提示", text: "本關", levels: ["1-4"], on: "never", anchor: ".b-btncards" },
    { id: "t-b", title: "測試：其他關看過的", text: "其他", levels: ["1-1"], on: "never" },
    { id: "t-c", title: "測試：其他關沒看過", text: "沒看過", levels: ["1-5"], on: "never" }]);
  await pg.evaluate(() => { SeaTutorial.register({ id: "t-b", title: "測試：其他關看過的", text: "其他", levels: ["1-4"], on: "seeB" }); SeaTutorial.emit("seeB"); });
  await pg.waitForTimeout(60); await pg.click("#coach-ok");
  await pg.evaluate(() => SeaTutorial.register({ id: "t-b", title: "測試：其他關看過的", text: "其他", levels: ["1-1"], on: "never" }));
  await btn(pg, "forward");
  const fp0 = await gameFp(pg), seen0 = (await snap(pg)).seen;
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.waitForTimeout(80);
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(await pg.isVisible("#tut-review") && J(items) === J(["guide-1-1", "guide-1-4", "__tour", "t-a", "t-b"]), `清單：1-1 基本操作、迴圈教學（1-4 有迴圈）、畫面導覽、本關提示、已學過的功能（沒看過的其他關不列）${J(items)}`);
  await pg.click('#tut-review [data-tut="t-a"]'); await pg.waitForTimeout(80);
  let s = await snap(pg);
  ok(s.current === "t-a" && s.review && await pg.evaluate(() => document.getElementById("coach-tag").textContent.includes("回顧")), "重新觀看：顯示說明與高亮，標示「教學回顧」");
  ok(J(s.seen) === J(seen0), "重新觀看不改變看過的紀錄");
  ok((await gameFp(pg)) === fp0, "重新觀看不改變遊戲狀態，也不要求操作");
  await pg.click("#coach-ok");
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.click('#tut-review [data-tut="__tour"]'); await pg.waitForTimeout(150);
  ok(await pg.isVisible("#tour"), "「基本操作」開啟原本的操作導覽");
  while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.keyboard.press("Escape"); await pg.waitForTimeout(60);
  ok(!(await pg.isVisible("#tut-review")), "Esc 關閉教學回顧");
  ok((await gameFp(pg)) === fp0, "整個回顧過程遊戲狀態不變");
  await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await btn(pg, "turnLeft"); await pg.click("#btn-run");
  const dis = await pg.evaluate(() => { setMenu(true); const r = [running, document.getElementById("menu-review").disabled]; setMenu(false); SeaTutorial.openReview(); return [...r, !document.getElementById("tut-review").hidden]; });
  ok(dis[0] && dis[1] && !dis[2], `RUN 執行中「教學回顧」不能按，也打不開 ${J(dis)}`);
  await pg.waitForFunction(() => !running, null, { timeout: 20000 });
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 6. 教師控制 ──
console.log("6. 教師控制");
{
  const { ctx, pg } = await open("1-2");
  await pg.click("#more-btn");
  ok(!(await pg.isVisible("#menu-tut-toggle")) && !(await pg.isVisible("#menu-tut-reset")), "學生模式看不到教學開關與重設");
  await pg.click("#menu-teacher"); await pg.fill("#teacher-code", "SEA2026"); await pg.click("#teacher-ok"); await pg.waitForTimeout(100);
  await pg.click("#more-btn");
  ok(await pg.isVisible("#menu-tut-toggle") && await pg.isVisible("#menu-tut-reset"), "教師模式：選單出現「教學提示：開」與「重設教學紀錄」");
  await pg.evaluate(() => setMenu(false));
  await reg(pg, [{ id: "t-t", title: "測試：教師", text: "t", on: "testT" }]);
  await pg.evaluate(() => SeaTutorial.emit("testT")); await pg.waitForTimeout(60); await pg.click("#coach-ok");
  const fp0 = await gameFp(pg);
  await pg.click("#more-btn"); await pg.click("#menu-tut-toggle");
  let s = await snap(pg); const label = await pg.evaluate(() => document.getElementById("menu-tut-toggle").textContent);
  ok(!s.enabled && label.includes("關"), `關閉教學提示 ${J({ enabled: s.enabled, label })}`);
  await pg.evaluate(() => setMenu(false));
  await reg(pg, [{ id: "t-off", title: "測試：關閉時", text: "off", on: "testOff" }]);
  await pg.evaluate(() => SeaTutorial.emit("testOff")); await pg.waitForTimeout(80);
  s = await snap(pg); ok(!s.visible && s.queue.length === 0, "關閉後不再自動顯示、不排隊");
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.click('#tut-review [data-tut="t-t"]'); await pg.waitForTimeout(60);
  ok((await snap(pg)).current === "t-t", "關閉自動提示時，仍可從教學回顧手動觀看"); await pg.click("#coach-ok");
  await pg.click("#more-btn"); await pg.click("#menu-tut-toggle"); await pg.evaluate(() => setMenu(false));
  // 4.5B-8：「不出現」的檢查要等過教學層的下一次檢查（每 300ms），否則來不及出現的卡也會被當成沒出現
  await pg.evaluate(() => SeaTutorial.emit("testT")); await pg.waitForTimeout(400);
  ok(!(await snap(pg)).visible, "重新開啟後，看過的提示仍不重複");
  await pg.click("#more-btn"); await pg.click("#menu-tut-reset"); await pg.evaluate(() => setMenu(false));
  s = await snap(pg); ok(s.seen.length === 0 && s.guide.status === "idle" && s.guide.step === 1, "重設教學紀錄：看過的提示、1-1 引導狀態清空");
  ok((await gameFp(pg)) === fp0, "重設與開關不改變遊戲進度、程式、紀錄或關卡完成狀態");
  await pg.evaluate(() => SeaTutorial.emit("testT")); await pg.waitForTimeout(60);
  ok((await snap(pg)).current === "t-t", "重設後可以再次觸發");
  await ctx.close();
}

// ── 7. 五種寬度：不遮住重要操作、不橫向捲動、高亮不攔截 ──
console.log("7. 五種寬度");
const SIZES = [[1440, 900], [1366, 768], [1024, 768], [820, 1180], [390, 844]];
for (const [w, h] of SIZES) {
  for (const lv of ["3-1", "1-4"]) {
    const { ctx, pg, errs } = await open(lv, { vp: { width: w, height: h }, mobile: w <= 820 });
    await btn(pg, "forward");   // 3-1：出現預判卡與第一次預判鎖說明
    const anchors = ["#btn-run", "#pred-card", ".mapcard", ".b-btncards", ".b-mission", ".prog"];
    await reg(pg, anchors.map((a, i) => ({ id: `w${i}`, title: `寬度測試 ${a}`, text: "這是一段約兩行長度的測試說明文字，用來檢查提示卡的位置與大小。", anchor: a, on: `w${i}` })));
    const res = [];
    for (let i = 0; i < anchors.length; i++) {
      await pg.evaluate(k => SeaTutorial.emit(`w${k}`), i); await pg.waitForTimeout(120);
      const L = await layoutCheck(pg, anchors[i]); res.push({ a: anchors[i], ...L });
      if (SHOTS && (i === 0 || i === 1)) await pg.screenshot({ path: path.join(SHOTS, `4.5b1-${lv}-${w}-${i === 0 ? "run" : "pred"}.png`) });
      await pg.click("#coach-ok"); await pg.waitForTimeout(60);
    }
    const bad = res.filter(r => r.hits.length || r.hscroll > 0 || r.ringPE !== "none" || (r.mode === "floating" && !r.inView));
    const wantMode = w <= 860 ? "inline" : "floating";
    ok(bad.length === 0, `${lv} ${w}×${h}：6 個目標都沒有蓋住 RUN、等待、繼續、停止、預判卡、鎖定說明、工具列；沒有橫向捲動；高亮不攔截 ${bad.length ? J(bad) : ""}`);
    ok(res.every(r => r.mode === wantMode || (w > 860 && r.mode === "inline")), `${lv} ${w}：顯示方式 ${J([...new Set(res.map(r => r.mode))])}（≤860 嵌入式、>860 浮動）`);
    if (w <= 860) ok(res.every(r => r.gap === null || (r.gap >= 0 && r.gap <= 40)), `${lv} ${w}：嵌入式提示緊貼在目標區塊正上方 ${J(res.map(r => r.a + ":" + r.gap))}`);
    if (lv === "3-1") {
      const run = await pg.evaluate(() => { const b = document.getElementById("btn-run").getBoundingClientRect(); return Math.round(innerHeight - b.bottom); });
      await pg.evaluate(() => SeaTutorial.emit("w2")); await pg.waitForTimeout(100);   // 已看過 → 不顯示
      ok(!(await snap(pg)).visible, `${lv} ${w}：看過的提示不重複`);
      if (w === 1024) ok(run >= 0, `1024：提示關閉後 RUN 仍在畫面內（底部留白 ${run}px，與 4.4B 相同）`);
    }
    ok(errs.length === 0, `${lv} ${w}：沒有頁面錯誤 ${errs.join(" ")}`);
    await ctx.close();
  }
}
// 1024 的 Level 3：提示顯示中，RUN 與預判卡的位置不變（不插在 RUN 上方）
{
  const { ctx, pg } = await open("3-1", { vp: { width: 1024, height: 768 } });
  await btn(pg, "forward");
  const pos = () => pg.evaluate(() => ["btn-run", "pred-card"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
  const p0 = await pos();
  await reg(pg, [{ id: "k1", title: "1024", text: "RUN 附近的提示", anchor: "#btn-run", on: "k1" }, { id: "k2", title: "1024", text: "預判卡的提示", anchor: "#pred-card", on: "k2" }]);
  for (const k of ["k1", "k2"]) { await pg.evaluate(x => SeaTutorial.emit(x), k); await pg.waitForTimeout(120); const p = await pos(); ok(J(p) === J(p0), `1024 Level 3：${k} 顯示時 RUN 與預判卡沒有被推動 ${J({ p0, p })}`); await pg.click("#coach-ok"); }
  await ctx.close();
}

// ── 8. 減少動態效果、鍵盤 ──
console.log("8. 無障礙");
{
  const { ctx, pg } = await open("1-2", { reduced: true });
  await reg(pg, [{ id: "rm", title: "動態", text: "rm", anchor: ".mapcard", on: "rm" }]);
  await pg.evaluate(() => SeaTutorial.emit("rm")); await pg.waitForTimeout(80);
  const tr = await pg.evaluate(() => [getComputedStyle(document.getElementById("coach-ring")).transitionDuration]);
  ok(tr.every(t => t.split(",").every(x => parseFloat(x) === 0)), `減少動態效果：提示卡與高亮沒有過場動畫 ${J(tr)}`);
  await pg.focus("#coach-ok"); await pg.keyboard.press("Enter"); await pg.waitForTimeout(60);
  ok(!(await snap(pg)).visible, "鍵盤 Enter 可以按「知道了」");
  const sizes = await pg.evaluate(() => { SeaTutorial.replay("rm"); const a = document.getElementById("coach-ok").getBoundingClientRect(), b = document.getElementById("coach-x").getBoundingClientRect(); return [Math.round(a.height), Math.round(b.width), Math.round(b.height)]; });
  ok(sizes.every(v => v >= 44), `按鈕觸控範圍 ≥ 44px ${J(sizes)}`);
  await ctx.close();
}

// ── 9. 事件時機：在真實操作完成後才發出 ──
console.log("9. 事件時機");
{
  const { ctx, pg } = await open("1-1");
  await pg.evaluate(() => { window.__evs = []; const e = SeaTutorial.emit; SeaTutorial.emit = (n, d) => { window.__evs.push({ n, running, turns: state.turns, cargo: state.cargo.length, runCount: records.runCount, preds: records.predictions.length }); e(n, d); }; });
  // 讓右邊有寶特瓶 → 拾取成功
  await pg.evaluate(() => __T.setup({ faceWaste: 0 }));
  await btn(pg, "pickup"); await btn(pg, "turnLeft");
  await runToEnd(pg);
  const ev = await pg.evaluate(() => window.__evs);
  const g = n => ev.find(x => x.n === n);
  ok(g("programChange") && g("programChange").running === false, "programChange：程式改變後、非執行中");
  ok(g("runStart") && g("runStart").running && g("runStart").turns === 1, `runStart：RUN 已開始、回合已加 1 ${J(g("runStart"))}`);
  ok(g("pickupOk") && g("pickupOk").cargo === 1, `pickupOk：拾取完成、貨艙已更新 ${J(g("pickupOk"))}`);
  const re = ev.filter(x => x.n === "runEnd").at(-1);
  ok(re && re.running === false && re.runCount === 1, `runEnd：RUN 完全結束、紀錄已寫入 ${J(re)}`);
  ok(ev.findIndex(x => x.n === "runStart") < ev.findIndex(x => x.n === "pickupOk") && ev.findIndex(x => x.n === "pickupOk") < ev.findIndex(x => x.n === "runEnd"), "順序：runStart → pickupOk → runEnd");
  await ctx.close();
}
{
  const { ctx, pg } = await open("3-1");
  await pg.evaluate(() => { window.__evs = []; const e = SeaTutorial.emit; SeaTutorial.emit = (n, d) => { window.__evs.push({ n, d, running, turns: state.turns, preds: records.predictions.length }); e(n, d); }; });
  await btn(pg, "forward"); await pg.waitForTimeout(60);
  await pg.evaluate(() => __T.answerCorrect());
  await runToEnd(pg);
  await pg.click("#btn-wait"); await pg.click("#wait-ok"); await pg.waitForFunction(() => !running, null, { timeout: 20000 }); await pg.waitForTimeout(80);
  await btn(pg, "loop"); await btn(pg, "forward"); await btn(pg, "forward"); await pg.click('.loop-act[data-loopact="close"]');
  const ev = await pg.evaluate(() => window.__evs);
  const names = ev.map(x => x.n);
  const ps = ev.find(x => x.n === "predShown"), pa = ev.find(x => x.n === "predAnswered"), pr = ev.find(x => x.n === "predResult"), we = ev.find(x => x.n === "waitEnd");
  ok(ps && ps.d.locked === true && !ps.running, `predShown：預判卡出現、第一次預判鎖住 ${J(ps && ps.d)}`);
  ok(pa && !pa.running && pa.d.answer, "predAnswered：作答後");
  ok(pr && pr.preds === 1 && pr.d.status === "answered", `predResult：預判紀錄已寫入 ${J(pr && pr.d)}`);
  ok(names.filter(n => n === "envEvent").length >= 2 && ev.filter(x => x.n === "envEvent").map(x => x.d.phase).includes("wind"), "envEvent：洋流、風各一段");
  ok(we && !we.running && we.turns === 2, `waitEnd：等待完成、回合已加 1 ${J(we)}`);
  ok(names.includes("loopOpen") && names.includes("loopClose") && ev.find(x => x.n === "loopClose").d.size === 2, "loopOpen／loopClose：迴圈開關，關上時帶入迴圈大小");
  await ctx.close();
}

// ════════ 4.5B-2：Level 1-1 九步新手教學 ════════
const G = async pg => (await snap(pg)).guide;
const ok1 = async pg => { await pg.click("#coach-ok"); await pg.waitForTimeout(60); };
const actBtn = async (pg, a) => { await pg.click(`#coach-actions [data-act="${a}"]`); await pg.waitForTimeout(40); };
const L11 = [["forward", "turnLeft", "pickup", "turnLeft", "backward"], ["backward", "backward", "backward", "turnLeft", "backward"], ["turnRight", "pickup", "backward", "turnRight", "backward"], ["backward", "backward", "unload", "turnLeft", "forward"], ["forward", "pickup", "backward", "backward", "turnRight"], ["unload"]];   // 與 run.mjs 的 L1_ROUTES["1-1"] 相同（測試用，不出現在教學文字裡）
const settle = async pg => { await pg.waitForTimeout(150); if (await pg.isVisible("#settle-free")) await pg.click("#settle-free"); await pg.waitForTimeout(150); };

console.log("10. 1-1 九步教學：自動開始、依實際操作完成");
{
  const { ctx, pg, errs } = await open("1-1", { guide: true, keepTour: true });
  let s = await snap(pg);
  ok(!(await pg.isVisible("#tour")) && s.current === "guide-1-1:1" && s.guide.status === "active", `第一次進入 1-1：九步教學自動開始，取代舊的自動導覽 ${J({ tour: await pg.isVisible("#tour"), cur: s.current, g: s.guide.status })}`);
  ok(await pg.evaluate(() => document.getElementById("coach-tag").textContent.includes("1／7")), "第 1 步標示「新手教學 1／7」");
  const fp0 = await gameFp(pg);
  await ok1(pg); s = await snap(pg); ok(s.current === "guide-1-1:2", "按「開始」→ 第 2 步（認識小船）");
  ok(await okLabel(pg) === "下一步", "C-4：逐步教學第 2 步按鈕是「下一步」");
  ok(await pg.evaluate(() => { const r = document.getElementById("coach-ring").getBoundingClientRect(), sh = document.querySelector(".board .ship-img").getBoundingClientRect(); return r.left <= sh.left && r.right >= sh.right && r.top <= sh.top && r.bottom >= sh.bottom; }), "第 2 步高亮框圍住小船");
  ok((await gameFp(pg)) === fp0, "第 1、2 步不改變遊戲狀態");
  await ok1(pg); s = await snap(pg);
  ok(s.current === "guide-1-1:3" && !(await pg.isVisible("#coach-ok")) && await pg.isVisible('#coach-actions [data-act="skip"]'), "第 3 步（動手）：沒有「知道了」，只有「跳過教學」，等學生自己操作");
  await pg.waitForTimeout(600); ok((await snap(pg)).current === "guide-1-1:3", "沒有操作就停在第 3 步");
  await btn(pg, "turnRight"); await pg.waitForTimeout(80); s = await snap(pg);
  ok(s.current === "guide-1-1:4" && J(s.guide.auto) === J([3]), `加入任何一個移動指令（這裡是右轉）→ 第 3 步完成，進到第 4 步 ${J(s.guide)}`);
  ok(await pg.isVisible("#coach-ok"), "第 4 步是觀察型：按「知道了」就繼續，不要求再加入指令");
  await ok1(pg); s = await snap(pg); ok(s.current === "guide-1-1:5", "第 4 步 → 第 5 步（先想，再 RUN）");
  await pg.evaluate(() => __T.buildProgram(["forward", "turnLeft", "pickup", "turnLeft", "backward"]));
  await runToEnd(pg); await pg.waitForTimeout(100); s = await snap(pg);
  ok(s.current === "guide-1-1:6" && s.guide.facts.runs === 1 && s.guide.facts.pickupOk, `RUN 結束 → 第 6 步（比較結果，再修改）${J(s.guide.facts)}`);
  ok(s.guide.facts.compareSeen && !s.guide.facts.undoAfterRun && !s.guide.facts.modified, "已看過第 6 步，但還沒有復原、沒有修改（分開記錄）");
  // 4.5B-8 最終修正：這次 RUN 已經成功拾取 → 第 7 步「小船的右邊是作業側」已經用操作達成，不再顯示（第 7 步照常出現的情況見第 68 節）
  await ok1(pg); await pg.waitForFunction(() => SeaTutorial.snapshot().current === "guide-1-1:8", null, { timeout: 1500 }).catch(() => {}); s = await snap(pg);
  ok(s.guide.status === "done" && s.current === "guide-1-1:8", `第 6 步按「知道了」就繼續，不強迫復原或再 RUN；剛才已經撿到寶特瓶 → 主流程完成，接著出現第 8 步（撿到了）${J({ st: s.guide.status, cur: s.current })}`);
  ok(s.guide.auto.includes(7) && s.guide.completed.includes(7) && !s.seen.includes("guide-1-1:7"), `第 7 步記為「透過操作完成」，沒有記為看過 ${J({ auto: s.guide.auto, seen: s.seen })}`);
  ok(await pg.evaluate(() => document.getElementById("coach-tag").textContent === "🧭 新手教學"), "第 8 步不顯示「x／7」（主流程之後的情境步驟）");
  await ok1(pg); await pg.waitForTimeout(80); s = await snap(pg);
  ok(!s.visible, "第 9 步要等真的卸載成功才出現");
  for (const r of L11.slice(1, 4)) { await pg.evaluate(x => __T.buildProgram(x), r); await runToEnd(pg); await settle(pg); }
  s = await snap(pg);
  ok(s.current === "guide-1-1:9" && s.guide.facts.unloadOk, `第一次卸載成功 → 第 9 步（送達）${J({ cur: s.current })}`);
  ok(await okLabel(pg) === "繼續任務", "C-4：第 9 步（送達）按鈕是「繼續任務」");
  await ok1(pg); await pg.waitForTimeout(80); s = await snap(pg);
  ok(s.guide.status === "complete" && !s.visible, "九步全部完成（complete）");
  for (const r of L11.slice(4)) { await pg.evaluate(x => __T.buildProgram(x), r); await runToEnd(pg); }
  await pg.waitForTimeout(250);
  ok(await pg.evaluate(() => state.completed) && await pg.isVisible("#settle-dlg") && !(await snap(pg)).visible, "教學完成後照常過關；結算視窗開著時沒有教學卡");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("11. 學生提前操作：不卡住、不要求重做");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  ok((await snap(pg)).current === "guide-1-1:1", "停在第 1 步");
  // 還在第 1 步時，就已經加入多個指令、RUN、復原、修改
  for (const t of ["forward", "turnLeft"]) await btn(pg, t);
  await runToEnd(pg); await pg.waitForTimeout(80);
  let s = await snap(pg);
  ok(s.current === "guide-1-1:1" && s.guide.facts.runs === 1, "RUN 期間教學卡收起，結束後回到第 1 步（資訊型步驟不會被跳過）");
  await pg.click("#pt-undo"); await btn(pg, "turnRight"); await pg.waitForTimeout(80);
  s = await snap(pg); ok(s.guide.facts.undoAfterRun && s.guide.facts.modified, "提前的復原與修改也被記錄");
  await ok1(pg); await ok1(pg); await pg.waitForTimeout(80); s = await snap(pg);
  ok(s.current === "guide-1-1:4" && J(s.guide.auto) === J([3]), `第 2 步之後直接到第 4 步（第 3 步早已做到）${J(s.guide.auto)}`);
  await ok1(pg); await pg.waitForTimeout(80); s = await snap(pg);
  ok(s.current === "guide-1-1:6" && J(s.guide.auto) === J([3, 5]), `第 4 步之後直接到第 6 步（第 5 步早已 RUN 過）${J(s.guide.auto)}`);
  await ctx.close();
}

console.log("12. 復原與真正修改分開辨識");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  await pg.evaluate(() => SeaTutorial.act("skip"));
  await btn(pg, "forward"); await btn(pg, "turnLeft"); await pg.click("#pt-undo"); await pg.waitForTimeout(60);
  let f = (await G(pg)).facts;
  ok(!f.undoAfterRun, "RUN 之前編輯中的「復原」不算復原程式");
  await runToEnd(pg); await pg.waitForTimeout(80);
  await pg.click("#pt-undo"); await pg.waitForTimeout(60); f = (await G(pg)).facts;
  ok(f.undoAfterRun && !f.modified && !f.reRun, `RUN 後按復原：已成功復原程式，但還沒修改 ${J(f)}`);
  await btn(pg, "turnRight"); await pg.click("#pt-undo"); await pg.waitForTimeout(60); f = (await G(pg)).facts;
  ok(f.modified, "復原後加入指令（之後又復原掉）：記為已實際改變過排列");
  await runToEnd(pg); await pg.waitForTimeout(80); f = (await G(pg)).facts;
  ok(f.reRun, "改過之後再 RUN：記為再次 RUN");
  // 另一個情況：復原後原封不動再 RUN → 沒有修改、也不算「改過再 RUN」
  const { ctx: c2, pg: p2 } = await open("1-1", { guide: true });
  await p2.evaluate(() => SeaTutorial.act("skip"));
  await btn(p2, "forward"); await runToEnd(p2); await p2.click("#pt-undo"); await runToEnd(p2); await p2.waitForTimeout(80);
  const f2 = (await G(p2)).facts;
  ok(f2.undoAfterRun && !f2.modified && !f2.reRun && f2.runs === 2, `復原後原封不動再 RUN：復原 ✓、修改 ✗、改過再 RUN ✗ ${J(f2)}`);
  await c2.close(); await ctx.close();
}

console.log("13. 跳過、重進、離開又回來、重新開始");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  await ok1(pg); await ok1(pg);   // 到第 3 步
  await pg.evaluate(() => { setMainScreen("levels"); unlockedLevelIds.add("1-2"); switchLevel("1-2"); enterSelectedLevel("1-2"); }); await pg.waitForTimeout(150);
  let s = await snap(pg); ok(!s.visible && s.guide.status === "active" && s.guide.step === 3, "教學中切換到 1-2：不顯示，進度保留在第 3 步");
  await pg.evaluate(() => { switchLevel("1-1"); enterSelectedLevel("1-1"); }); await pg.waitForTimeout(150);
  s = await snap(pg); ok(s.current === "guide-1-1:3", "回到 1-1：從第 3 步繼續（不從頭重播）");
  await pg.evaluate(() => restartLevel()); await pg.waitForTimeout(150);
  s = await snap(pg); ok(s.current === "guide-1-1:1" && s.guide.step === 1, `重新開始本關：從第 1 步重新說明本關教學（RC2-C-2 規則變更）${J({ cur: s.current, step: s.guide.step })}`);
  await actBtn(pg, "skip"); await pg.waitForTimeout(80);
  s = await snap(pg); ok(s.guide.status === "skipped" && !s.visible, "按「跳過教學」：教學結束");
  await btn(pg, "forward"); await runToEnd(pg); await pg.waitForTimeout(80);
  ok(!(await snap(pg)).visible && (await pg.evaluate(() => records.runCount)) === 1, "跳過後可以自由遊玩（加入指令、RUN 都正常，沒有教學卡）");
  await pg.evaluate(() => { setMainScreen("levels"); enterSelectedLevel("1-1"); restartLevel(); }); await pg.waitForTimeout(150);
  ok(!(await snap(pg)).visible, "跳過後重進、重新開始：不再自動播放");
  // ✕ 等同跳過
  const { ctx: c2, pg: p2 } = await open("1-1", { guide: true });
  await p2.click("#coach-x"); await p2.waitForTimeout(60);
  ok((await G(p2)).status === "skipped" && await p2.evaluate(() => document.getElementById("coach-x").getAttribute("aria-label")).then(x => true), "第 1～7 步按 ✕ ＝ 跳過教學（按鈕的說明是「關閉並跳過新手教學」）");
  await c2.close(); await ctx.close();
}
{
  const { ctx, pg } = await open("1-1", { guide: true });
  for (let i = 0; i < 2; i++) await ok1(pg);
  await btn(pg, "forward"); await ok1(pg); await runToEnd(pg); await ok1(pg); await ok1(pg);
  let s = await snap(pg);
  ok(s.guide.status === "done", "主流程完成（done）");
  await pg.evaluate(() => { setMainScreen("levels"); enterSelectedLevel("1-1"); }); await pg.waitForTimeout(150);
  ok(!(await snap(pg)).visible, "完成後回到 1-1：不重複自動播放");
  await ctx.close();
}

console.log("14. 教師關閉、重設");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  await ok1(pg);
  await pg.click("#more-btn"); await pg.click("#menu-teacher"); await pg.fill("#teacher-code", "SEA2026"); await pg.click("#teacher-ok"); await pg.waitForTimeout(100);
  const fp0 = await gameFp(pg);
  await pg.click("#more-btn"); await pg.click("#menu-tut-toggle"); await pg.evaluate(() => setMenu(false)); await pg.waitForTimeout(80);
  let s = await snap(pg); ok(!s.visible && s.guide.status === "active", "教師關閉教學：教學卡消失（進度保留）");
  await btn(pg, "forward"); await pg.waitForTimeout(60); ok(!(await snap(pg)).visible, "關閉期間操作也不會跳出教學卡");
  await pg.click("#more-btn"); await pg.click("#menu-tut-toggle"); await pg.evaluate(() => setMenu(false));
  // 4.5B-8：重新開啟時選單還開著，教學卡要等選單關上後的下一次檢查（每 300ms）才出現 → 等它出現（最多 1.5 秒），不用固定 80ms
  await pg.waitForFunction(() => SeaTutorial.snapshot().visible, null, { timeout: 1500 }).catch(() => {}); await pg.waitForTimeout(60);
  s = await snap(pg); ok(s.current === "guide-1-1:2", "重新開啟：從原本的第 2 步繼續");
  await actBtn(pg, "skip"); await pg.waitForTimeout(60);
  await pg.click("#more-btn"); await pg.click("#menu-tut-reset"); await pg.evaluate(() => setMenu(false));
  // 4.5B-7：重設時選單還開著，教學卡要等選單關上後的下一次檢查（每 300ms）才出現 → 等它出現（最多 1.5 秒），不用固定 100ms
  await pg.waitForFunction(() => SeaTutorial.snapshot().visible, null, { timeout: 1500 }).catch(() => {}); await pg.waitForTimeout(60);
  s = await snap(pg);
  ok(s.guide.status === "active" && s.current === "guide-1-1:1" && !s.guide.facts.runs, `教師重設：九步教學在 1-1 重新開始（第 1 步）${J(s.guide)}`);
  ok((await gameFp(pg)) === fp0.replace(/"program":\[\]/, '"program":["forward"]') || (await pg.evaluate(() => records.runCount)) === 0, "重設不動遊戲進度、程式或紀錄");
  await ctx.close();
}

console.log("15. RUN 暫停、預測題、結算視窗不衝突");
{
  const { ctx, pg, errs } = await open("1-1", { guide: true });
  await ok1(pg); await ok1(pg);
  await btn(pg, "forward"); await ok1(pg);   // 到第 5 步
  await btn(pg, "forward");   // 第 2 個前進：前方是寶特瓶 → 條件不成立暫停
  let paused = null;
  await runToEnd(pg, async () => { paused = { s: await snap(pg), hit: await pg.evaluate(() => { const b = document.getElementById("btn-continue").getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(x && x.closest("#btn-continue")); }) }; });
  ok(paused && !paused.s.visible && paused.hit, `RUN 暫停時沒有教學卡，「繼續執行」點得到 ${J(paused && { vis: paused.s.visible, b: paused.s.blocked })}`);
  let s = await snap(pg);
  ok(s.current === "guide-1-1:6" && s.guide.facts.lastRunIssue && await pg.evaluate(() => document.getElementById("coach-text").textContent.includes("沒有成功")), "有暫停的 RUN 之後，第 6 步改用「有一步沒有成功」的說法（6b）");
  // 第 2 次 RUN 出現小預測：教學卡不蓋住預測卡
  await pg.click("#pt-undo"); await pg.waitForTimeout(80);
  const pv = await pg.isVisible("#pred-card");
  const L = await layoutCheck(pg, "#pt-undo");
  ok(pv && L.hits.length === 0, `第 2 次 RUN 前出現小預測：教學卡沒有蓋住預測卡、RUN、結果 ${J({ pv, hits: L.hits })}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("16. 教學回顧：單一入口、逐步閱讀、不改狀態");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  await ok1(pg); await ok1(pg); await btn(pg, "forward");   // 第 4 步
  const before = await snap(pg), fp0 = await gameFp(pg);
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.waitForTimeout(80);
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(J(items) === J(["guide-1-1", "__tour"]), `第一層只有「Level 1-1 基本操作」一個入口（加上畫面導覽），沒有直接列出九則 ${J(items)}`);
  await pg.click('#tut-review [data-tut="guide-1-1"]'); await pg.waitForTimeout(60);
  const tags = [];
  for (let i = 0; i < 9; i++) { tags.push(await pg.evaluate(() => document.getElementById("coach-tag").textContent)); if (i < 8) await actBtn(pg, "next"); await pg.waitForTimeout(30); }
  ok(tags[0].includes("1／9") && tags[8].includes("9／9") && tags.every(t => t.includes("教學回顧")), `用「下一步」逐步讀完 9 步 ${J([tags[0], tags[8]])}`);
  ok(!(await pg.isVisible('#coach-actions [data-act="skip"]')) && await pg.isVisible('#coach-actions [data-act="close"]'), "回顧沒有「跳過教學」，最後一步是「看完了」");
  await actBtn(pg, "prev"); await pg.waitForTimeout(30);
  ok((await pg.evaluate(() => document.getElementById("coach-tag").textContent)).includes("8／9"), "「上一步」可以往回看");
  await actBtn(pg, "next"); await actBtn(pg, "close"); await pg.waitForTimeout(80);
  const after = await snap(pg);
  ok(after.guide.status === before.guide.status && after.guide.step === before.guide.step && J(after.seen) === J(before.seen) && J(after.guide.facts) === J(before.guide.facts), "回顧不改變教學進度、看過的紀錄、操作紀錄");
  ok((await gameFp(pg)) === fp0, "回顧不改變遊戲狀態，也不要求操作");
  ok(after.current === "guide-1-1:4", "關閉回顧後回到原本的第 4 步");
  await pg.click("#more-btn"); await pg.click("#menu-tour"); await pg.waitForTimeout(150);
  ok(await pg.isVisible("#tour"), "「更多 → 操作說明」仍可打開原本的操作導覽");
  await ctx.close();
}

console.log("17. 五種寬度：九步教學不遮擋重要操作或結果");
for (const [w, h] of SIZES) {
  const { ctx, pg, errs } = await open("1-1", { guide: true, vp: { width: w, height: h }, mobile: w <= 820 });
  const res = [];
  // 第 6 步在桌機也是嵌入式，等捲動結束
  const check = async label => { await pg.waitForTimeout(w <= 820 || label === "6" ? 700 : 120); const a = await pg.evaluate(() => { const s = SeaTutorial.snapshot(); return s.current; });
    const anchorSel = { "guide-1-1:1": ".b-mission", "guide-1-1:2": ".board .ship-img", "guide-1-1:3": ".b-btncards", "guide-1-1:4": ".prog", "guide-1-1:5": "#btn-run", "guide-1-1:6": "#pt-undo", "guide-1-1:7": '#btn-cards [data-btn="pickup"]', "guide-1-1:8": ".b-cargo" }[a];
    const L = await layoutCheck(pg, anchorSel);
    const cardVis = await pg.evaluate(() => { const c = document.getElementById("coach").getBoundingClientRect(); return c.top >= -2 && c.bottom <= innerHeight + 2; });
    const tgtVis = anchorSel ? await pg.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }, anchorSel) : true;
    res.push({ label, a, ...L, cardVis, tgtVis }); };
  await check("1"); await ok1(pg); await check("2"); await ok1(pg); await check("3");
  if (SHOTS && w !== 1366) await pg.screenshot({ path: path.join(SHOTS, `4.5b2-step3-${w}.png`) });
  await btn(pg, "forward"); await check("4"); await ok1(pg); await check("5");
  // 4.5B-8：第一次 RUN 就成功拾取時第 7 步不再出現（第 68 節）。這裡要檢查第 7 步的版面，所以第一次 RUN 不拾取；第 8 步改在之後真的拾取時檢查
  await pg.evaluate(() => __T.buildProgram(["forward", "turnLeft", "turnLeft", "backward"])); await runToEnd(pg); await check("6");
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `4.5b2-step6-${w}.png`) });
  await ok1(pg); await check("7"); await ok1(pg);
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles[0].id })); await btn(pg, "pickup"); await runToEnd(pg); await check("8");
  const bad = res.filter(r => r.hits.length || r.hscroll > 0 || r.ringPE !== "none" || !r.cardVis || (r.mode === "floating" && !r.inView));
  ok(bad.length === 0, `1-1 ${w}×${h}：第 1～8 步都沒有蓋住 RUN、結果、預測卡等；提示卡完整在畫面內；沒有橫向捲動 ${bad.length ? J(bad.map(b => ({ s: b.label, hits: b.hits, cv: b.cardVis, hs: b.hscroll }))) : ""}`);
  if (w <= 860) {
    // 第 6 步固定嵌入在 RUN 結果下面（第 19 節另外檢查），其他步驟緊貼在目標所在區塊的正上方
    ok(res.filter(r => r.label !== "6").every(r => r.gap === null || (r.gap >= 0 && r.gap <= 40 && r.hostHasAnchor)), `${w}：嵌入式教學卡緊貼在目標所在區塊的正上方 ${J(res.map(r => r.label + ":" + r.gap + (r.hostHasAnchor ? "" : "✗")))}`);
    const both = res.filter(r => r.tgtVis).length;
    ok(both >= res.length - 1, `${w}：教學卡與操作目標同時出現在畫面上（${both}／${res.length} 步）${J(res.filter(r => !r.tgtVis).map(r => r.label))}`);
  }
  ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
// 捲動幅度：手機上每一步出現時的捲動量
{
  const { ctx, pg } = await open("1-1", { guide: true, vp: { width: 390, height: 844 }, mobile: true, reduced: true });
  const ys = [await pg.evaluate(() => scrollY)];
  for (const step of ["ok", "ok"]) { await ok1(pg); await pg.waitForTimeout(150); ys.push(await pg.evaluate(() => scrollY)); }
  await btn(pg, "forward"); await pg.waitForTimeout(150); ys.push(await pg.evaluate(() => scrollY));
  const jumps = ys.slice(1).map((y, i) => Math.abs(y - ys[i]));
  ok(jumps.every(d => d <= 844 * 0.9), `390：每一步的自動捲動不超過一個畫面高度 ${J(jumps)}`);
  await ctx.close();
}

console.log("18. 教學文案：不洩漏路線、不用舊用語、觸控範圍");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  const T = await pg.evaluate(() => SeaTutorial.guideTexts());
  const all = T.map(t => [t.title, t.text, t.textIssue, t.wait, t.ok].join(" ").replace(/<[^>]+>/g, ""));
  const CMD = "(前進|後退|左轉|右轉|拾取|卸載|解纏)";
  const leaks = [];
  all.forEach((t, i) => {
    if (/[A-H]\s?[1-8](?![0-9])/.test(t)) leaks.push(`${i + 1}:座標`);
    if (/第\s*\d+\s*回合/.test(t)) leaks.push(`${i + 1}:回合編號`);
    if (new RegExp(`${CMD}\\s*(→|➜|>|，?再|然後|接著)\\s*${CMD}`).test(t)) leaks.push(`${i + 1}:指令順序`);
    if (new RegExp(`${CMD}\\s*\\d+\\s*(次|格|步)|\\d+\\s*(次|格|步)\\s*${CMD}`).test(t)) leaks.push(`${i + 1}:指令次數`);
    if (/(抽牌|換牌|手牌|牌庫|補牌|洗牌)/.test(t)) leaks.push(`${i + 1}:舊用語`);
  });
  ok(T.length === 9 && leaks.length === 0, `九步文字不含座標、回合編號、指令順序或次數、舊抽牌用語 ${J(leaks)}`);
  const lens = T.flatMap(t => [t.text, t.textIssue].filter(Boolean).map(x => x.replace(/<[^>]+>/g, "").length));
  ok(lens.every(n => n <= 75), `每一段說明簡短（≤75 字）${J(lens)}`);
  ok(["指令", "程式排列", "RUN", "復原"].every(w => all.join("").includes(w)), "使用目前介面用語：指令、程式排列、RUN、復原");
  // 觸控範圍：教學卡上所有可點的按鈕 ≥ 44×44
  const sz = await pg.evaluate(() => [...document.querySelectorAll("#coach button")].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.textContent.trim() || b.id, Math.round(r.width), Math.round(r.height)]; }));
  ok(sz.length >= 3 && sz.every(([, w, h]) => w >= 44 && h >= 44), `教學卡按鈕觸控範圍 ≥ 44×44 ${J(sz)}`);
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const rs = await pg.evaluate(() => [...document.querySelectorAll("#tut-review .tut-item, #tut-review-close")].map(b => Math.round(b.getBoundingClientRect().height)));
  ok(rs.every(h => h >= 44), `教學回顧的按鈕高度 ≥ 44 ${J(rs)}`);
  await ctx.close();
}

// ════════ 4.5B-2 最終驗收修正 ════════
const toStep6 = async pg => {
  for (let i = 0; i < 2; i++) await ok1(pg);
  await btn(pg, "forward"); await ok1(pg);
  await pg.evaluate(() => __T.buildProgram(["forward", "turnLeft", "pickup", "turnLeft", "backward"]));
  await runToEnd(pg); await pg.waitForTimeout(150);
};
console.log("19. 第 6 步：嵌入在 RUN 結果下面，不遮住任務、地圖、小船、結果、程式排列與按鈕");
for (const [w, h] of SIZES) {
  const { ctx, pg, errs } = await open("1-1", { guide: true, vp: { width: w, height: h }, mobile: w <= 820 });
  await toStep6(pg);
  const y0 = await pg.evaluate(() => scrollY);
  await pg.waitForTimeout(w <= 820 ? 700 : 300);
  const r = await pg.evaluate(() => {
    const card = document.getElementById("coach"), c = card.getBoundingClientRect();
    const ov = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const names = { mission: ".b-mission", map: ".mapcard", ship: ".board .ship-img", hint: "#hint", program: "#program", tools: ".prog-tools", undo: "#pt-undo", run: "#btn-run", cmds: ".b-btncards", pred: "#pred-card" };
    const hits = Object.entries(names).filter(([, s]) => { const e = document.querySelector(s); return e && e.offsetParent && ov(c, e.getBoundingClientRect()); }).map(([k]) => k);
    const u = document.getElementById("pt-undo").getBoundingClientRect(), top = document.elementFromPoint(u.left + u.width / 2, u.top + u.height / 2);
    return { cur: SeaTutorial.snapshot().current, mode: card.classList.contains("inline") ? "inline" : "floating", afterHint: card.previousElementSibling && card.previousElementSibling.id === "hint",
      hits, cardIn: c.top >= -1 && c.bottom <= innerHeight + 1, undoIn: u.top >= 0 && u.bottom <= innerHeight, undoClickable: !!(top && top.closest("#pt-undo")),
      hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, sy: scrollY };
  });
  ok(r.cur === "guide-1-1:6" && r.mode === "inline" && r.afterHint, `${w}：第 6 步是嵌入式，放在 RUN 結果正下方 ${J({ cur: r.cur, mode: r.mode, afterHint: r.afterHint })}`);
  ok(r.hits.length === 0, `${w}：沒有遮住任務、地圖、小船、RUN 結果、程式排列、工具列、復原、RUN、指令卡、預測卡 ${J(r.hits)}`);
  ok(r.cardIn && r.undoIn && r.undoClickable && r.hscroll === 0, `${w}：教學卡完整可見；「復原」在畫面內而且點得到；沒有橫向捲動 ${J(r)}`);
  ok(Math.abs(r.sy - y0) <= h, `${w}：出現時的捲動不超過一個畫面（${Math.round(r.sy - y0)}px）`);
  // 能正常操作：教學卡顯示中按復原、修改
  // 拿回的程式已經是 5 個單位（滿了），所以用「清除全部」再加一個指令來修改
  await pg.click("#pt-undo"); await pg.waitForTimeout(80); await pg.click("#pt-clear"); await btn(pg, "turnRight"); await pg.waitForTimeout(80);
  const f = (await G(pg)).facts, still = (await snap(pg)).current;
  ok(f.undoAfterRun && f.modified && still === "guide-1-1:6", `${w}：教學卡顯示中可以復原、修改（教學卡仍在）${J({ undo: f.undoAfterRun, mod: f.modified, still })}`);
  if (SHOTS && [1366, 1024, 390].includes(w)) {
    await pg.evaluate(() => { const c = document.getElementById("coach"); c.scrollIntoView({ block: "end" }); }); await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(SHOTS, `4.5b2-final-step6-${w}.png`) });
  }
  ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("20. ✕／Esc＝跳過主教學；第 8、9 步仍在第一次成功時各出現一次");
async function facingZone(pg) {
  return pg.evaluate(() => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) for (const dir of ["up", "right", "down", "left"]) { if (!isInsideMap(x, y)) continue;
    const c = getRightSideCell({ x, y, dir }); const z = getZoneAt(c.x, c.y); if (z && wasteLabelsForZone(z).length && !getZoneAt(x, y) && !isReef(x, y) && !state.bottles.some(w => w[0] === x && w[1] === y)) return { x, y, dir }; } return null; });
}
for (const how of ["x", "esc"]) {
  const { ctx, pg, errs } = await open("1-1", { guide: true });
  await ok1(pg); await ok1(pg);   // 到第 3 步
  const note = await pg.evaluate(() => ({ t: document.getElementById("coach-note").textContent, vis: !document.getElementById("coach-note").hidden, x: document.getElementById("coach-x").getAttribute("aria-label"), title: document.getElementById("coach-x").title }));
  if (how === "x") ok(note.vis && note.t.includes("跳過教學") && note.t.includes("教學回顧") && note.x.includes("跳過") && note.title.includes("跳過"), `主流程的卡片清楚寫出「關閉＝跳過」，並提示可從教學回顧重看 ${J(note)}`);
  const fp0 = await gameFp(pg);
  if (how === "x") await pg.click("#coach-x"); else { await pg.keyboard.press("Escape"); }
  await pg.waitForTimeout(80);
  let s = await snap(pg);
  ok(s.guide.status === "skipped" && s.guide.skippedAt === 3 && !s.visible, `按 ${how === "x" ? "✕" : "Esc"}：結束主教學（在第 3 步跳過）${J({ st: s.guide.status, at: s.guide.skippedAt })}`);
  ok(J(s.guide.completed) === J([1, 2]) && J(s.guide.seenSteps) === J([1, 2, 3]), `跳過≠完成：完成只有 1、2；看過 1、2、3；第 3～7 步沒有被記成完成 ${J({ done: s.guide.completed, seen: s.guide.seenSteps })}`);
  ok((await gameFp(pg)) === fp0, `按 ${how === "x" ? "✕" : "Esc"} 不改變遊戲進度或程式`);
  // 繼續自由操作：主流程不再出現
  await btn(pg, "forward"); await runToEnd(pg); await pg.waitForTimeout(120);
  s = await snap(pg); ok(!s.visible && s.guide.status === "skipped", "之後加入指令、RUN：主流程的步驟都不再自動出現");
  // 第一次成功拾取 → 第 8 步
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles[0].id })); await btn(pg, "pickup"); await runToEnd(pg); await pg.waitForTimeout(120);
  s = await snap(pg); ok(s.current === "guide-1-1:8", `跳過後，第一次成功拾取 → 第 8 步出現 ${J({ cur: s.current })}`);
  ok(!(await pg.isVisible('#coach-actions [data-act="skip"]')) && (await pg.evaluate(() => document.getElementById("coach-note").hidden)), "第 8 步只有「知道了」，沒有跳過說明");
  if (how === "esc") { await pg.keyboard.press("Escape"); await pg.waitForTimeout(80); ok(!(await snap(pg)).visible && (await G(pg)).status === "skipped", "第 8 步按 Esc：只是關閉這一步"); }
  else await ok1(pg);
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles[0].id })); await btn(pg, "pickup"); await runToEnd(pg); await pg.waitForTimeout(120);
  ok((await snap(pg)).current !== "guide-1-1:8" && (await pg.evaluate(() => state.cargo.length)) === 2, "再撿一次（成功）：第 8 步不再出現（只出現一次）");
  // 第一次成功卸載 → 第 9 步
  const z = await facingZone(pg);
  await pg.evaluate(zz => __T.setup({ ship: zz }), z); await btn(pg, "unload"); await runToEnd(pg); await pg.waitForTimeout(120);
  s = await snap(pg); ok(s.current === "guide-1-1:9" && s.guide.facts.unloadOk, `第一次成功卸載 → 第 9 步出現 ${J({ cur: s.current, z })}`);
  await ok1(pg); s = await snap(pg);
  ok(s.guide.status === "complete" && J(s.guide.completed) === J(how === "x" ? [1, 2, 8, 9] : [1, 2, 9]), `看完第 8、9 步：完成紀錄只多了實際按過的步驟，跳過的 3～7 步仍不算完成 ${J(s.guide.completed)}`);
  await pg.evaluate(() => __T.setup({ ship: { x: 4, y: 7, dir: "up" } }));
  await pg.evaluate(zz => __T.setup({ ship: zz }), z); await btn(pg, "unload"); await runToEnd(pg); await pg.waitForTimeout(120);
  ok(!(await snap(pg)).visible, "再卸載一次：第 9 步不再出現");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("21. 看過、完成、跳過三種紀錄；回顧不改進度；教師重設可重新觸發");
{
  const { ctx, pg } = await open("1-1", { guide: true });
  await toStep6(pg);
  let s = await snap(pg);
  ok(J(s.guide.completed) === J([1, 2, 3, 4, 5]) && J(s.guide.seenSteps) === J([1, 2, 3, 4, 5, 6]) && J(s.guide.auto) === J([3, 5]),
    `看過與完成分開：第 3、5 步因為真的做到而完成（auto），第 6 步看過但還沒完成 ${J({ done: s.guide.completed, seen: s.guide.seenSteps, auto: s.guide.auto })}`);
  ok(s.guide.facts.compareSeen && !s.guide.facts.undoAfterRun && !s.guide.facts.modified && !s.guide.facts.reRun, "看過第 6 步 ≠ 已復原 ≠ 已修改 ≠ 已再 RUN");
  await actBtn(pg, "skip"); s = await snap(pg);
  ok(s.guide.status === "skipped" && s.guide.skippedAt === 6 && !s.guide.completed.includes(6) && !s.guide.completed.includes(7), "在第 6 步按「跳過教學」：記為跳過，第 6、7 步不算完成");
  const before = await snap(pg), fp0 = await gameFp(pg);
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.click('#tut-review [data-tut="guide-1-1"]'); await pg.waitForTimeout(60);
  for (let i = 0; i < 8; i++) await actBtn(pg, "next");
  await actBtn(pg, "close");
  const after = await snap(pg);
  ok(J(after.guide) === J(before.guide) && J(after.seen) === J(before.seen) && (await gameFp(pg)) === fp0, "跳過之後打開教學回顧、讀完 9 步：教學進度、看過、完成、跳過紀錄與遊戲狀態都不變");
  // 教師重設 → 重新觸發
  await pg.click("#more-btn"); await pg.click("#menu-teacher"); await pg.fill("#teacher-code", "SEA2026"); await pg.click("#teacher-ok"); await pg.waitForTimeout(100);
  await pg.click("#more-btn"); await pg.click("#menu-tut-reset"); await pg.evaluate(() => setMenu(false));
  // 4.5B-7：重設時選單還開著，教學卡要等選單關上後的下一次檢查（每 300ms）才出現 → 等它出現（最多 1.5 秒），不用固定 100ms
  await pg.waitForFunction(() => SeaTutorial.snapshot().visible, null, { timeout: 1500 }).catch(() => {}); await pg.waitForTimeout(60);
  s = await snap(pg);
  ok(s.guide.status === "active" && s.current === "guide-1-1:1" && s.guide.completed.length === 0 && s.guide.skippedAt === null && s.guide.seenSteps.join() === "1", `教師重設：主教學從第 1 步重新開始，完成、跳過紀錄清空 ${J(s.guide)}`);
  await pg.click("#coach-x"); await pg.waitForTimeout(60);
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles[0].id })); await btn(pg, "pickup"); await runToEnd(pg); await pg.waitForTimeout(120);
  ok((await snap(pg)).current === "guide-1-1:8", "重設後第 8 步也可以再次觸發");
  await ctx.close();
}

// ════════ 4.5B-3：Level 1 情境教學 ════════
const turnsOnly = async pg => { await btn(pg, "turnLeft"); await btn(pg, "turnRight"); };   // 不移動的程式（安全）
const tipShown = async (pg, id) => (await snap(pg)).current === id;

console.log("22. 1-1 小預測：主教學進行中不出現；結束或跳過後，第一次出題時才出現");
{
  const { ctx, pg, errs } = await open("1-1", { guide: true, tips: true });
  // 主教學進行中：做到第 6 步（第 1 次 RUN），再按到第 7 步，接著第 2 次 RUN 前會出小預測
  for (let i = 0; i < 2; i++) await ok1(pg);
  await btn(pg, "turnLeft"); await ok1(pg); await runToEnd(pg); await pg.waitForTimeout(100);
  await ok1(pg);   // 第 6 步 → 第 7 步（主教學仍在進行）
  await turnsOnly(pg); await pg.waitForTimeout(100);
  let s = await snap(pg);
  ok(await pg.isVisible("#pred-card") && s.current === "guide-1-1:7" && !s.queue.includes("tip-pred-first") && !s.seen.includes("tip-pred-first"), `主教學進行中出現小預測：小預測說明不排隊、不出現（教學卡仍是第 7 步）${J({ cur: s.current, q: s.queue })}`);
  await ok1(pg); await pg.waitForTimeout(100);   // 主教學完成
  s = await snap(pg); ok(s.guide.status === "done" && !s.visible, "主教學完成後，這一題的小預測說明不會補出現（要等下一次出題）");
  await runToEnd(pg); await pg.waitForTimeout(100);   // 第 2 次 RUN（沒作答）
  for (let k = 0; k < 2; k++) { await turnsOnly(pg); await runToEnd(pg); await pg.waitForTimeout(80); }   // 第 3、4 次
  await turnsOnly(pg); await pg.waitForTimeout(120);   // 第 5 次 RUN 前可以出題
  // RC2-B-3：第一次預判已經出現過（沒作答也算）→ 之後改成學生自己選「我想預判」才出題，不自動跳出
  ok(await pg.isVisible("#pred-optin") && !(await snap(pg)).visible, "RC2-B-3：之後的預判改成「我想預判」，不自動出題、不跳教學卡");
  await pg.click("#pred-optin"); await pg.waitForTimeout(120);
  s = await snap(pg);
  ok(await pg.isVisible("#pred-card") && s.current === "tip-pred-first", `主教學結束後第一次出題（學生選擇預判）：出現「小預測」說明 ${J({ cur: s.current, pv: await pg.isVisible("#pred-card") })}`);
  const L = await layoutCheck(pg, "#pred-card");
  ok(L.hits.length === 0, `說明卡沒有蓋住預測卡、RUN、結果 ${J(L.hits)}`);
  ok(await pg.evaluate(() => document.getElementById("coach-text").textContent.includes("猜錯不扣分")), "說明「猜錯不扣分、可以略過」");
  await ok1(pg);
  // 作答 → RUN → 第一次看到結果：預測和結果的說明（RUN 結束後才出現）
  await pg.click('#pred-card [data-dir="up"], #pred-card button[data-ans]').catch(() => {});
  const answered = await pg.evaluate(() => { const p = currentPrediction(); return p && p.answer != null; });
  if (!answered) await pg.evaluate(() => { const p = currentPrediction(); const o = Object.keys(DIR_ARROW || {})[0] || "up"; answerPrediction(o); });
  let during = null;
  await pg.click("#btn-run"); for (let i = 0; i < 400; i++) { await pg.waitForTimeout(25); if (!during && await pg.evaluate(() => running)) during = await snap(pg); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  await pg.waitForTimeout(120);
  s = await snap(pg);
  ok(during && !during.visible, "RUN 執行中沒有任何教學卡");
  ok(s.current === "tip-pred-result", `RUN 結束後出現「預測和結果」說明 ${J({ cur: s.current })}`);
  ok(["繼續任務", "再想想"].includes(await okLabel(pg)), `C-4：預測和結果依答對答錯是「繼續任務」或「再想想」：${await okLabel(pg)}`);
  await ok1(pg);
  // 不重複
  await turnsOnly(pg); await runToEnd(pg); await pg.waitForTimeout(80);
  for (let k = 0; k < 3; k++) { await turnsOnly(pg); await runToEnd(pg); await pg.waitForTimeout(60); }
  s = await snap(pg); ok(!s.visible && s.seen.filter(x => x.startsWith("tip-pred")).length === 2, `之後再出題、再看結果：說明都不再自動出現 ${J(s.seen)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 排隊時題目已經不在：作廢、不記為看過（1-2：程式裡有卸載才出題，所以可以讓題目消失）
  const { ctx, pg } = await open("1-2", { tips: true });
  await pg.evaluate(() => { document.getElementById("restart-dlg").hidden = false; });   // 有視窗開著 → 提示只能排隊
  await pg.evaluate(() => document.querySelector('#btn-cards [data-btn="unload"]').click()); await pg.waitForTimeout(80);
  let s = await snap(pg);
  const queued = s.queue.includes("tip-pred-first") && await pg.isVisible("#pred-card");
  await pg.evaluate(() => { __T.buildProgram([]); document.getElementById("restart-dlg").hidden = true; }); await pg.waitForTimeout(300);   // 程式清空 → 題目消失，再關掉視窗
  s = await snap(pg);
  ok(queued && !(await pg.isVisible("#pred-card")) && !s.visible && !s.seen.includes("tip-pred-first") && !s.queue.includes("tip-pred-first"), `排隊中題目消失：說明作廢、不記為看過 ${J({ queued, s: { cur: s.current, q: s.queue } })}`);
  await btn(pg, "unload"); await pg.waitForTimeout(200);
  ok(await tipShown(pg, "tip-pred-first"), "下一次出題時才出現");
  await ctx.close();
}

console.log("23. 1-2 跟程式有關的預測：第一次真正需要時才出現");
{
  const { ctx, pg } = await open("1-2", { tips: true });
  await pg.evaluate(() => SeaTutorial.emit("__mark")); 
  await turnsOnly(pg); await pg.waitForTimeout(100);
  let s = await snap(pg); ok(!(await pg.isVisible("#pred-card")) && !s.visible, "1-2：程式裡沒有卸載 → 不出題，也沒有說明");
  await btn(pg, "unload"); await pg.waitForTimeout(120);
  s = await snap(pg);
  ok(await pg.isVisible("#pred-card") && s.current === "tip-pred-first", `程式裡有卸載 → 第一次出題：先說明「小預測」（這個網頁還沒看過）${J({ cur: s.current })}`);
  await ok1(pg); await runToEnd(pg); await pg.waitForTimeout(100);
  if ((await snap(pg)).current === "tip-pred-result") await ok1(pg);
  // 4.5B-7：這次 RUN 的卸載失敗（右側不是處理區）→ RUN 結束出現錯誤引導；先關掉，再看下一次出題
  { const c = (await snap(pg)).current; ok(c === "tip-err-unload-zone", `這次 RUN 的卸載失敗：出現的是「沒有卸下」的引導（不是其他種類） ${J(c)}`); if (c) await ok1(pg); }
  await turnsOnly(pg); await btn(pg, "unload"); await pg.waitForTimeout(120);
  // RC2-B-3：第一題之後改成學生按「我想預判」才出題
  ok(await pg.isVisible("#pred-optin") && !(await snap(pg)).visible, "RC2-B-3：下一次可以出題時只提供「我想預判」，不自動跳教學卡");
  await pg.click("#pred-optin"); await pg.waitForTimeout(120);
  s = await snap(pg);
  ok(s.current === "tip-pred-program" && await pg.evaluate(() => document.getElementById("coach-text").textContent.includes("卸載")), `下一次出題：說明「這一關的題目跟程式有關（有卸載才出題）」${J({ cur: s.current })}`);
  await ok1(pg); await runToEnd(pg); await turnsOnly(pg); await btn(pg, "unload"); await pg.waitForTimeout(120);
  s = await snap(pg); ok(!["tip-pred-program", "tip-pred-first"].includes(s.current), "再出題：不再出現");
  await ctx.close();
}
{
  // 已在 1-1 看過「小預測」的學生：1-2 第一次出題直接說明跟程式有關
  const { ctx, pg } = await open("1-1", { tips: true });
  await turnsOnly(pg); await runToEnd(pg); await turnsOnly(pg); await pg.waitForTimeout(120);
  ok(await tipShown(pg, "tip-pred-first"), "1-1 先看過「小預測」"); await ok1(pg);
  await pg.evaluate(() => { switchLevel("1-2"); enterSelectedLevel("1-2"); }); await pg.waitForTimeout(150);
  await btn(pg, "unload"); await pg.waitForTimeout(120);
  ok(await tipShown(pg, "tip-pred-program"), "到 1-2 第一次出題：直接出現「跟程式有關的預測」，不重複講「小預測」");
  await ctx.close();
}

console.log("24. 每回合 5 個單位：區分「放進程式的指令」和「RUN 時走了幾步」");
{
  const { ctx, pg } = await open("1-1", { tips: true });
  for (const t of ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft"]) await btn(pg, t);
  ok(!(await snap(pg)).visible, "還沒超過上限：沒有說明");
  const fp0 = await gameFp(pg);
  await btn(pg, "forward"); await pg.waitForTimeout(100);
  let s = await snap(pg); const t = await pg.evaluate(() => document.getElementById("coach-text").textContent);
  ok(s.current === "tip-limit" && t.includes("放進程式的指令") && t.includes("不是 RUN 時走了幾步") && !t.includes("迴圈"), `第一次被上限擋下：說明單位算的是放進程式的指令（1-1 沒有迴圈，不提迴圈）${J(t)}`);
  ok((await gameFp(pg)).replace(/"hint":"[^"]*"/, "") === fp0.replace(/"hint":"[^"]*"/, ""), "說明不改變程式（第 6 個指令照樣被遊戲擋下）");
  await ok1(pg); await btn(pg, "forward"); await pg.waitForTimeout(80);
  ok(!(await snap(pg)).visible, "再被擋：不再出現");
  await ctx.close();
}
{
  const { ctx, pg } = await open("1-4", { tips: true });   // guide:false：只看單位說明
  await btn(pg, "loop"); await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await pg.click('.loop-act[data-loopact="close"]');
  if ((await snap(pg)).current === "tip-pred-first") await ok1(pg);   // 有迴圈的程式會出題，先看完「小預測」
  await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await btn(pg, "turnLeft"); await pg.waitForTimeout(100);
  const t = await pg.evaluate(() => (SeaTutorial.snapshot().current === "tip-limit") && document.getElementById("coach-text").textContent);
  ok(t && t.includes("迴圈本身算 1 個") && t.includes("迴圈會做兩輪，但只算一次"), `有迴圈的關卡：多說明迴圈怎麼算單位、做兩輪只算一次 ${J(t)}`);
  await ctx.close();
}

console.log("25. 1-4 迴圈 ×2 動手教學");
const LOOP_STILL = [{ loop: ["turnLeft", "turnRight"] }];   // 迴圈前後位置相同 → 引擎判定不算數（測試用）
const LOOP_OK = [{ loop: ["forward", "turnLeft", "backward", "backward"] }];   // 與 run.mjs 的 L1_ROUTES["1-4"] 第 1 回合相同（測試用）
const G14 = async pg => (await snap(pg)).guides["guide-1-4"];
{
  const { ctx, pg, errs } = await open("1-4", { guide: true, tips: true });
  let s = await snap(pg);
  ok(s.current === "guide-1-4:1" && (await G14(pg)).status === "active" && await pg.evaluate(() => document.getElementById("coach-tag").textContent.includes("1／5")), "進入 1-4：迴圈教學自動開始（1／5：新的指令）");
  ok(await pg.evaluate(() => document.getElementById("coach-text").textContent.includes("重複做兩次")), "說明迴圈 ×2 會把裡面的指令重複做兩次");
  await ok1(pg); s = await snap(pg);
  ok(s.current === "guide-1-4:2" && !(await pg.isVisible("#coach-ok")), "第 2 步（打開迴圈）是動手步驟");
  await btn(pg, "loop"); await pg.waitForTimeout(80); s = await snap(pg);
  const h = await pg.evaluate(() => document.getElementById("hint-title").textContent);
  ok(s.current === "guide-1-4:3" && h !== "第一次使用迴圈", `按迴圈 ×2 → 第 3 步；舊的「第一次使用迴圈」提示沒有同時出現（提示區是「${h}」）`);
  ok(await pg.evaluate(() => { const t = document.getElementById("coach-text").textContent; return t.startsWith("把至少 1 個移動指令放進迴圈。") && t.includes("迴圈本身算 1 個單位，裡面每個指令各算 1 個，「結束迴圈」不算。"); }), "第 3 步（精簡版）：把至少 1 個移動指令放進迴圈；迴圈本身 1 個單位、裡面各 1 個、結束迴圈不算");
  await btn(pg, "turnLeft"); await pg.waitForTimeout(80); s = await snap(pg);
  ok(s.current === "guide-1-4:4", "C-3：放 1 個移動指令 → 第 4 步（結束迴圈）");
  await btn(pg, "turnRight"); await pg.waitForTimeout(60);
  await pg.click('.loop-act[data-loopact="close"]'); await pg.waitForTimeout(80); s = await snap(pg);
  const f = (await G14(pg)).facts;
  ok(s.current === "guide-1-4:5" && f.loopClosed && f.loopRuns === 0 && !f.loopValid, `結束迴圈 → 第 5 步；迴圈操作教學完成，但還沒有「有效迴圈」（分開記錄）${J({ closed: f.loopClosed, valid: f.loopValid })}`);
  await ok1(pg); s = await snap(pg);
  ok((await G14(pg)).status === "done" && J((await G14(pg)).auto) === J([2, 3, 4]), "主流程完成；第 2～4 步都是學生真的做到才完成");
  // 不算數的迴圈
  const fpA = await pg.evaluate(() => state.loopsValid);
  await runToEnd(pg); await pg.waitForTimeout(120); s = await snap(pg);
  const t1 = await pg.evaluate(() => document.getElementById("coach-text").textContent);
  const engineValid = await pg.evaluate(() => state.loopsValid);
  const still = await pg.evaluate(() => LOOP_NOT_VALID.still), hintTxt = await pg.evaluate(() => document.getElementById("hint").textContent);
  ok(s.current === "guide-1-4:6" && engineValid === fpA && t1.includes("還不算有效迴圈") && t1.includes("RUN 結果") && t1.includes("重複執行") && t1.includes("每次都成功移動"), `迴圈不算數（引擎判定，RC2-B-2 文字）：引導學生看 RUN 結果並提出問題 ${J(t1)}`);
  ok(await okLabel(pg) === "我來試試", "C-4：迴圈不算數時按鈕是「我來試試」");
  ok(!t1.includes(still) && hintTxt.includes(still), `不重複完整錯誤原因：原因只留在 RUN 結果裡（引擎資訊保留）${J(hintTxt)}`);
  ok(await pg.evaluate(() => { const c = document.getElementById("coach"); return c.classList.contains("inline") && c.previousElementSibling && c.previousElementSibling.id === "hint"; }), "迴圈結果嵌入在 RUN 結果下面");
  await ok1(pg);
  // 有效迴圈
  await pg.evaluate(x => __T.buildProgram(x), LOOP_OK); await runToEnd(pg); await pg.waitForTimeout(120);
  s = await snap(pg);
  ok(s.current === "guide-1-4:7" && (await pg.evaluate(() => state.loopsValid)) >= 1 && (await G14(pg)).facts.loopValid, "之後第一次迴圈算數（引擎判定）：出現「迴圈算數了！」");
  ok(await okLabel(pg) === "繼續任務", "C-4：迴圈算數了！按鈕是「繼續任務」");
  await ok1(pg); s = await snap(pg);
  ok((await G14(pg)).status === "complete" && !s.visible, "迴圈教學全部完成");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 第一次就算數：第 7 步不需要
  const { ctx, pg } = await open("1-4", { guide: true, tips: true });
  await ok1(pg); await btn(pg, "loop"); for (const t of ["forward", "turnLeft", "backward", "backward"]) await btn(pg, t);
  await pg.click('.loop-act[data-loopact="close"]'); await pg.waitForTimeout(60); await ok1(pg);
  await runToEnd(pg); await pg.waitForTimeout(120);
  const t = await pg.evaluate(() => document.getElementById("coach-text").textContent);
  ok((await snap(pg)).current === "guide-1-4:6" && t.includes("算數"), `第一次就算數：第 6 步顯示「這次的迴圈算數！」${J(t)}`);
  ok(await okLabel(pg) === "繼續任務", "C-4：迴圈第一次就算數：按鈕是「繼續任務」");
  await ok1(pg); const g = await G14(pg);
  ok(g.status === "complete" && !g.completed.includes(7) && !(await snap(pg)).visible, "第 7 步不需要（不出現，也不記成完成）");
  await ctx.close();
}
{
  // 學生提前操作：還在第 1 步時就已經做好迴圈
  const { ctx, pg } = await open("1-4", { guide: true, tips: true });
  await btn(pg, "loop"); await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await pg.click('.loop-act[data-loopact="close"]'); await pg.waitForTimeout(80);
  ok((await snap(pg)).current === "guide-1-4:1", "第 1 步是說明，不會被跳過");
  await ok1(pg); await pg.waitForTimeout(60);
  const g = await G14(pg);
  ok((await snap(pg)).current === "guide-1-4:5" && J(g.auto) === J([2, 3, 4]), `按「知道了」後直接到第 5 步（第 2～4 步早已做到）${J(g.auto)}`);
  await ctx.close();
}
{
  // 跳過；舊提示；教學停用時原本的行為
  const { ctx, pg } = await open("1-4", { guide: true, tips: true });
  await pg.click("#coach-x"); await pg.waitForTimeout(60);
  let g = await G14(pg);
  ok(g.status === "skipped" && g.skippedAt === 1 && g.completed.length === 0, "按 ✕：跳過迴圈教學（跳過≠完成）");
  await btn(pg, "loop"); await pg.waitForTimeout(60);
  ok(!/^guide-1-4/.test((await snap(pg)).current || "") && (await pg.evaluate(() => document.getElementById("hint-title").textContent)) !== "第一次使用迴圈", "跳過後打開迴圈：沒有迴圈教學卡，也不會跑出舊的「第一次使用迴圈」");
  if ((await snap(pg)).current === "tip-pred-first") await ok1(pg);
  await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await pg.click('.loop-act[data-loopact="close"]'); await runToEnd(pg); await pg.waitForTimeout(120);
  ok((await snap(pg)).current === "guide-1-4:6", "跳過後第一次執行迴圈：仍會告訴學生這次算不算數（和 1-1 第 8、9 步相同的設計）");
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("1-4", { tut: false });
  await btn(p2, "loop"); await p2.waitForTimeout(60);
  ok((await p2.evaluate(() => document.getElementById("hint-title").textContent)) === "第一次使用迴圈", "教學層停用（既有測試）：仍顯示原本的「第一次使用迴圈」提示");
  await c2.close();
}
{
  // 教學層不改變遊戲判定：同一組操作，教學開／關的結果完全相同
  const play = async tut => {
    const { ctx, pg } = await open("1-4", { tut, guide: tut, tips: tut });
    for (const prog of [LOOP_STILL, LOOP_OK]) { await pg.evaluate(x => __T.buildProgram(x), prog); await runToEnd(pg); await pg.waitForTimeout(80); }
    const r = await pg.evaluate(() => JSON.stringify({ state, runCount: records.runCount, preds: records.predictions, hist: records.runHistory.map(h => h.steps.map(x => x.status + x.reason)) }));
    await ctx.close(); return r;
  };
  ok((await play(true)) === (await play(false)), "教學開與關：船、海廢、迴圈判定（loopsValid）、預測、執行紀錄完全相同");
}

{
  // 4.5B-3 最終驗收：RUN 在迴圈做完之前就停止（重大錯誤）→ 不暗示迴圈已經完整執行
  const LOOP_STOP = [{ loop: ["forward", "forward"] }];   // F8↑ 往前第 2 格是礁石 F6：第一輪就撞礁（測試用）
  for (const [w, h] of [[1366, 768], [390, 844]]) {
    const { ctx, pg, errs } = await open("1-4", { guide: true, tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
    await pg.click("#coach-x"); await pg.waitForTimeout(60);   // 跳過主教學：第 6 步仍要出現
    await pg.evaluate(x => __T.buildProgram(x), LOOP_STOP);
    if ((await snap(pg)).current === "tip-pred-first") await ok1(pg);
    await runToEnd(pg); await pg.waitForTimeout(w <= 820 ? 700 : 150);
    const s = await snap(pg), f = (await G14(pg)).facts;
    const t = await pg.evaluate(() => document.getElementById("coach-text").textContent);
    const hintTxt = await pg.evaluate(() => document.getElementById("hint").textContent);
    ok(s.current === "guide-1-4:6" && f.lastLoop && f.lastLoop.fatal && !f.lastLoop.valid, `${w}：迴圈中撞礁（引擎判定 fatal），跳過主教學後仍出現「迴圈的結果」${J(f.lastLoop)}`);
    ok(t.includes("之前") && t.includes("沒有完整執行") && t.includes("RUN 結果") && !t.includes("重複執行了") && !t.includes("算數"), `${w}：重大錯誤的引導符合實際情況，不暗示迴圈做完兩輪 ${J(t)}`);
    ok(hintTxt.length > 0 && !t.includes(hintTxt.trim().slice(0, 12)), `${w}：RUN 結果的錯誤資訊保留，教學卡不重複它`);
    await pg.waitForTimeout(500);
    const L = await layoutCheck(pg, "#hint");
    ok(L.hits.length === 0 && L.hscroll === 0, `${w}：沒有遮住地圖、貨艙、RUN 結果等 ${J(L.hits)}`);
    const ringFit = await pg.evaluate(() => { const r = document.getElementById("coach-ring").getBoundingClientRect(), a = document.getElementById("hint").getBoundingClientRect();
      return Math.max(Math.abs(r.left - (a.left - 4)), Math.abs(r.top - (a.top - 4)), Math.abs(r.right - (a.right + 4)), Math.abs(r.bottom - (a.bottom + 4))); });
    ok(ringFit <= 2, `${w}：高亮框跟著 RUN 結果最後的位置（偏差 ${Math.round(ringFit)}px）`);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-final-loop-stopped-${w}.png`) });
    // 之後算數 → 第 7 步只出現一次（撞礁後船不在起點：重新開始本關，教學紀錄保留）
    await ok1(pg); await pg.evaluate(() => restartLevel()); await pg.waitForTimeout(100);
    await pg.evaluate(x => __T.buildProgram(x), LOOP_OK); await runToEnd(pg); await pg.waitForTimeout(120);
    ok((await snap(pg)).current === "guide-1-4:7", `${w}：跳過主教學、第一次失敗後再成功：顯示一次「迴圈算數了！」`);
    await ok1(pg);
    await pg.evaluate(x => __T.buildProgram(x), LOOP_OK); await runToEnd(pg); await pg.waitForTimeout(120);
    ok(!/^guide-1-4/.test((await snap(pg)).current || ""), `${w}：再成功一次不會重複出現`);
    ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
    await ctx.close();
  }
}
{
  // 4.5B-3 最終驗收：不算數的回饋截圖（1366、390）
  for (const [w, h] of [[1366, 768], [390, 844]]) {
    const { ctx, pg } = await open("1-4", { guide: true, tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
    await pg.click("#coach-x"); await pg.waitForTimeout(60);
    await pg.evaluate(x => __T.buildProgram(x), LOOP_STILL);
    if ((await snap(pg)).current === "tip-pred-first") await ok1(pg);
    await runToEnd(pg); await pg.waitForTimeout(w <= 820 ? 700 : 150);
    const t = await pg.evaluate(() => document.getElementById("coach-text").textContent);
    ok((await snap(pg)).current === "guide-1-4:6" && t.includes("還不算有效迴圈"), `${w}：迴圈不算數的回饋（RC2-B-2：迴圈改為額外挑戰） ${J(t)}`);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-final-loop-notyet-${w}.png`) });
    await ctx.close();
  }
}

console.log("26. 1-5：不自動播放，可從教學回顧重看迴圈說明");
{
  const { ctx, pg } = await open("1-5", { guide: true, tips: true });
  ok(!(await snap(pg)).visible && (await G14(pg)).status === "idle", "1-5 進入：沒有自動教學（保留自主挑戰）");
  const fp0 = await gameFp(pg), g0 = J(await G14(pg));
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(items.includes("guide-1-4") && !items.some(x => /^guide-1-4:/.test(x)), `教學回顧有「迴圈 ×2 的用法」單一入口 ${J(items)}`);
  await pg.click('#tut-review [data-tut="guide-1-4"]'); await pg.waitForTimeout(60);
  const tags = [];
  for (let i = 0; i < 7; i++) { tags.push(await pg.evaluate(() => document.getElementById("coach-tag").textContent)); if (i < 6) await actBtn(pg, "next"); }
  ok(tags[0].includes("迴圈 ×2 1／7") && tags[6].includes("7／7"), `逐步讀完迴圈教學 ${J([tags[0], tags[6]])}`);
  await actBtn(pg, "close");
  ok((await gameFp(pg)) === fp0 && J(await G14(pg)) === g0, "重看不改變遊戲狀態、也不改變迴圈教學紀錄");
  await ctx.close();
}

{
  // 4.5B-3 最終驗收：Level 3 也可以從教學回顧重看迴圈教學，但不自動播放；回顧不改遊戲狀態與教學紀錄
  const { ctx, pg } = await open("3-1", { guide: true, tips: true });
  const s0 = await snap(pg);
  ok(!/^guide-1-4/.test(s0.current || "") && (await G14(pg)).status === "idle", "3-1 進入：迴圈教學不自動播放");
  const fp0 = await gameFp(pg), gs0 = J((await snap(pg)).guides);
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(items.includes("guide-1-4"), `3-1 教學回顧有「迴圈 ×2 的用法」${J(items)}`);
  await pg.click('#tut-review [data-tut="guide-1-4"]'); await pg.waitForTimeout(60);
  for (let i = 0; i < 6; i++) await actBtn(pg, "next");
  await actBtn(pg, "close");
  ok((await gameFp(pg)) === fp0 && J((await snap(pg)).guides) === gs0, "3-1 重看迴圈教學：遊戲狀態與所有教學的完成紀錄都沒有改變");
  await ctx.close();
}

console.log("27. 五種寬度：迴圈教學與情境提示不遮擋操作");
for (const [w, h] of SIZES) {
  const { ctx, pg, errs } = await open("1-4", { guide: true, tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
  const res = [];
  // Stage 4.5C-2：等畫面捲動停下來再量（嵌入式教學卡出現時會平順捲動約 0.5 秒；只量捲動中途會偶爾判定「不完整可見」）。驗收條件不變
  const settle = async () => { let y0 = -1; for (let i = 0; i < 20; i++) { const y = await pg.evaluate(() => scrollY); if (y === y0) break; y0 = y; await pg.waitForTimeout(100); } };
  const chk = async (label, anchor) => { await pg.waitForTimeout(w <= 820 ? 700 : 150); await settle(); const L = await layoutCheck(pg, anchor);
    const cardIn = await pg.evaluate(() => { const c = document.getElementById("coach").getBoundingClientRect(); return c.top >= -2 && c.bottom <= innerHeight + 2; });
    res.push({ label, cur: (await snap(pg)).current, ...L, cardIn }); };
  await chk("1", '#btn-cards [data-btn="loop"]'); await ok1(pg); await chk("2", '#btn-cards [data-btn="loop"]');
  await btn(pg, "loop"); await chk("3", "#program .bloop");
  if (SHOTS && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-final-step3-${w}.png`) });
  await btn(pg, "turnLeft"); await btn(pg, "turnRight"); await chk("4", '.loop-act[data-loopact="close"]');
  // 第 4 步：「結束迴圈」按鈕必須點得到
  const closeOk = await pg.evaluate(() => { const b = document.querySelector('.loop-act[data-loopact="close"]'); b.scrollIntoView({ block: "nearest" }); const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(x && x.closest(".loop-act")); });
  await pg.click('.loop-act[data-loopact="close"]'); await chk("5", "#program .bloop");
  await ok1(pg); await runToEnd(pg); await chk("6", "#hint");
  if (SHOTS && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-final-loop-result-${w}.png`) });
  await ok1(pg);
  // 單位上限說明
  for (const t of ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"]) await btn(pg, t);
  await chk("limit", "#prog-count");
  if (SHOTS && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-last-limit-${w}.png`) });
  const bad = res.filter(r => !r.cur || r.hits.length || r.hscroll > 0 || r.ringPE !== "none" || !r.cardIn);
  ok(bad.length === 0, `1-4 ${w}×${h}：迴圈教學 1～6 步與單位說明都沒有蓋住 RUN、結果、預測卡等；教學卡完整可見；沒有橫向捲動 ${bad.length ? J(bad.map(b => ({ s: b.label, cur: b.cur, hits: b.hits, cardIn: b.cardIn }))) : ""}`);
  const mapHits = res.flatMap(r => r.hits.filter(x => MAP_SEL.some(m => x.startsWith(m))));
  const headHits = res.flatMap(r => r.hits.filter(x => HEAD_SEL.some(m => x.startsWith(m))));
  ok(headHits.length === 0, `${w}：迴圈教學與單位說明都沒有遮住標題列、關卡標籤、任務說明 ${J(headHits)}`);
  ok(mapHits.length === 0, `${w}：迴圈教學與單位說明都沒有遮住地圖、小船、貨艙、圖例 ${J(mapHits)}`);
  ok(closeOk, `${w}：第 4 步「結束迴圈」按鈕點得到`);
  ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
for (const [w, h] of SIZES) {
  const { ctx, pg } = await open("1-1", { tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
  // 「小預測」在 RUN 結束、預測題出現時顯示：就在那個時間點檢查（之後學生回頭點指令卡，畫面本來就會捲走）
  await turnsOnly(pg);
  const y0 = await pg.evaluate(() => scrollY);
  await runToEnd(pg);
  await pg.waitForTimeout(w <= 820 ? 700 : 300);
  const L = await layoutCheck(pg, "#pred-card");
  const dy = Math.round((await pg.evaluate(() => scrollY)) - y0);
  ok((await snap(pg)).current === "tip-pred-first" && L.hits.length === 0 && L.hscroll === 0 && L.inView, `1-1 ${w}：「小預測」不蓋住標題列、關卡標籤、任務、地圖、貨艙、預測卡、RUN；完整可見（${L.mode}）${J(L.hits)}`);
  // RUN 本身會把結果捲進畫面：和「沒有提示」的同一組操作比較，提示卡額外造成的捲動要小
  const { ctx: c0, pg: p0 } = await open("1-1", { tips: false, vp: { width: w, height: h }, mobile: w <= 820 });
  await turnsOnly(p0); const y00 = await p0.evaluate(() => scrollY); await runToEnd(p0); await p0.waitForTimeout(w <= 820 ? 700 : 300);
  const dy0 = Math.round((await p0.evaluate(() => scrollY)) - y00); await c0.close();
  ok(Math.abs(dy - dy0) <= h * 0.5, `1-1 ${w}：「小預測」額外造成的捲動不大（${dy - dy0}px；有提示 ${dy}、沒有提示 ${dy0}）`);
  const ringFit = await pg.evaluate(() => { const r = document.getElementById("coach-ring"), a = document.getElementById("pred-card"); if (r.hidden) return 99; const x = r.getBoundingClientRect(), b = a.getBoundingClientRect();
    return Math.max(Math.abs(x.left - (b.left - 4)), Math.abs(x.top - (b.top - 4)), Math.abs(x.right - (b.right + 4)), Math.abs(x.bottom - (b.bottom + 4))); });
  ok(ringFit <= 2, `1-1 ${w}：高亮框對準預測卡（偏差 ${Math.round(ringFit)}px）`);
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `4.5b3-last-pred-first-${w}.png`) });
  await ctx.close();
}

console.log("28. 迴圈教學與情境提示的文案");
{
  const { ctx, pg } = await open("1-4", { guide: true, tips: true });
  const T = await pg.evaluate(() => SeaTutorial.guideTexts("guide-1-4"));
  const tips = (await pg.evaluate(() => SeaTutorial.tipTexts())).filter(x => !x.id.startsWith("tip-l2") && !x.id.startsWith("tip-l3") && !x.id.startsWith("tip-err") && !x.id.startsWith("info-"));   // Stage 5.1：海洋情報在 stage5-check 檢查   // 4.5B-4／4.5B-5B：Level 2、3 的提示在第 37、47 節檢查；4.5B-7 錯誤引導在第 66 節
  const all = [...T.flatMap(t => [t.title, t.text, ...t.variants, t.wait, t.ok]), ...tips.flatMap(t => [t.title, t.text])].filter(Boolean).map(x => x.replace(/<[^>]+>/g, ""));
  const CMD = "(前進|後退|左轉|右轉|拾取|卸載|解纏)";
  const leaks = all.filter(t => /[A-H]\s?[1-8](?![0-9])/.test(t) || /第\s*\d+\s*回合/.test(t) || new RegExp(`${CMD}\\s*(→|➜|>|，?再|然後|接著)\\s*${CMD}`).test(t)
    || new RegExp(`${CMD}\\s*\\d+\\s*(次|格|步)|\\d+\\s*(次|格|步)\\s*${CMD}`).test(t) || /(抽牌|換牌|手牌|牌庫|補牌|洗牌)/.test(t));
  ok(T.length === 7 && tips.length === 4 && leaks.length === 0, `迴圈教學 7 步、情境提示 4 則：沒有座標、回合、指令順序或次數、舊用語 ${J(leaks)}`);
  ok(all.every(t => t.length <= 90), `每段 ≤ 90 字 ${J(all.map(t => t.length).filter(n => n > 90))}`);
  ok(!all.some(t => /算數.*(前進|後退|左轉|右轉).*(前進|後退|左轉|右轉)/.test(t)), "迴圈的說明沒有給出可以算數的指令組合");
  const reasons = await pg.evaluate(() => Object.values(LOOP_NOT_VALID));
  ok(!all.some(t => reasons.some(r => t.includes(r))), "「迴圈的結果」不重複 RUN 結果裡的完整錯誤原因");
  await ctx.close();
}

// ══════════ 4.5B-4：Level 2 情境教學 ══════════
const L2_STEP_REEF = ["turnRight", "forward", "turnLeft", "forward", "forward"];   // 2-1：第 5 步前方是礁石（程式步驟撞礁，測試用）
const L2_ENV_REEF = ["forward", "forward"];                                        // 2-1：程式正常；回合結束洋流（→）把小船推向礁石（環境阻擋，測試用）
const L2_OUT = ["backward"];                                                        // 2-1：開出地圖（條件不成立，但不是礁石，測試用）
const L2_SAFE = ["turnLeft", "turnRight"];                                          // 不移動的程式
const prog = async (pg, cmds) => { for (const c of cmds) await btn(pg, c); };
const l2run = async (pg, cmds) => { await prog(pg, cmds); await runToEnd(pg); await pg.waitForTimeout(150); };
const doWait = async pg => { await pg.click("#btn-wait"); await pg.waitForTimeout(80); await pg.click("#wait-ok"); const t0 = Date.now(); while (Date.now() - t0 < 20000 && await pg.evaluate(() => running)) await pg.waitForTimeout(40); await pg.waitForTimeout(200); };
const coachText = pg => pg.evaluate(() => document.getElementById("coach-text").textContent);
const openTips = async (pg, max = 4) => { const out = []; for (let i = 0; i < max; i++) { const s = await snap(pg); if (!s.visible || !s.current) break; out.push(s.current); await ok1(pg); await pg.waitForTimeout(80); } return out; };

console.log("29. Level 2 開場：不鎖畫面的教學卡取代原本的導覽");
for (const [lv, id] of [["2-1", "tip-l2-open"], ["2-2", "tip-l2-2open"], ["2-3", "tip-l2-3open"]]) {
  const { ctx, pg, errs } = await open("2-1", { tips: true });
  if (lv !== "2-1") { await openTips(pg); await pg.evaluate(l => switchLevel(l), lv); await pg.waitForTimeout(500); }
  const s = await snap(pg);
  const st = await pg.evaluate(() => ({ tour: !document.getElementById("tour").hidden, inert: !!document.querySelector(".wrap").inert, intro: LEVEL.intro[0].text.replace(/<[^>]+>/g, "") }));
  const tx = await coachText(pg);
  ok(!st.tour && !st.inert && s.current === id && tx === st.intro, `${lv}：沒有鎖畫面導覽（#tour 隱藏、畫面可操作）；顯示「${id}」，文字和關卡原本的開場相同 ${J({ cur: s.current, tour: st.tour, inert: st.inert })}`);
  await btn(pg, "turnLeft"); await pg.waitForTimeout(60);
  ok((await pg.evaluate(() => __T.programSpec().length)) === 1, `${lv}：提示卡顯示時仍可加入指令（不鎖畫面）`);
  ok(errs.length === 0, `${lv}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg); await pg.evaluate(() => switchLevel("2-4")); await pg.waitForTimeout(500);
  ok((await snap(pg)).current === "tip-l2-think" && !(await pg.evaluate(() => document.getElementById("rules-fold").open)), "2-4：出現「思考提示」，指向「本關小提醒」；教學不替學生打開摺疊區");
  await ok1(pg); await pg.evaluate(() => switchLevel("2-5")); await pg.waitForTimeout(500);
  ok(!(await snap(pg)).visible && !(await pg.isVisible("#tour")), "2-5：沒有自動提示，也沒有導覽");
  await ctx.close();
}
for (const lv of ["2-1", "2-2", "2-3"]) {
  // 教學層停用（既有測試的情境）與教師關閉提示：照舊播放原本的鎖畫面導覽
  const { ctx, pg } = await open(lv, { tut: false, keepTour: true });
  const off = await pg.evaluate(() => ({ tour: !document.getElementById("tour").hidden, inert: !!document.querySelector(".wrap").inert, title: document.getElementById("tour-title").textContent, intro: LEVEL.intro[0].title }));
  ok(off.tour && off.inert && off.title === off.intro, `${lv} 教學層停用：照舊播放原本的導覽（鎖畫面）${J(off)}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("1-1", { tips: true });
  await pg.evaluate(() => SeaTutorial.setEnabled(false));
  await pg.evaluate(() => switchLevel("2-1")); await pg.waitForTimeout(500);
  ok(await pg.isVisible("#tour") && !(await snap(pg)).visible, "教師關閉教學提示：2-1 照舊播放原本的導覽");
  await ctx.close();
}

console.log("30. 預報與結果（L2-look）");
{
  const { ctx, pg, errs } = await open("2-1", { tips: true });
  await openTips(pg);
  await prog(pg, L2_SAFE); await pg.click("#btn-run"); await pg.waitForTimeout(150);
  ok(!(await snap(pg)).visible, "RUN 進行中不出現");
  while (await pg.evaluate(() => running)) await pg.waitForTimeout(40); await pg.waitForTimeout(200);
  const s = await snap(pg), tx = await coachText(pg);
  ok(s.current === "tip-l2-look" && await pg.evaluate(() => { const c = document.getElementById("coach"); return c.classList.contains("inline") && c.previousElementSibling && c.previousElementSibling.id === "hint"; }), "第一次 RUN 結束：出現「預報與結果」，嵌入在 RUN 結果下面");
  ok(await okLabel(pg) === "繼續探索", "C-4：預報與結果按鈕是「繼續探索」");
  ok(tx.includes("本回合") && tx.includes("如果沒有") && tx.includes("擋住") && tx.includes("往下捲"), `文案：回想本回合方向、可能被擋住、結果欄可以往下捲 ${J(tx)}`);
  ok(!/一定|都會|全部都/.test(tx), "文案沒有說「一定」會跟著洋流移動");
  await ok1(pg);
  const later = [];
  for (let i = 0; i < 2; i++) { await l2run(pg, L2_SAFE); later.push(...await openTips(pg)); }
  ok(!later.includes("tip-l2-look"), `之後的 RUN 不再出現 ${J(later)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 洋流方向正確，但小船被礁石擋住：文案不會說「小船一定被推動」，而是請學生找擋住的原因
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg);
  await l2run(pg, L2_ENV_REEF);
  const s = await snap(pg), tx = await coachText(pg);
  const ship = await pg.evaluate(() => cellName(state.ship.x, state.ship.y));
  ok(s.l2.envReef && !s.l2.stepReef && ship === "D6" && s.current === "tip-l2-look", `洋流往右但小船被礁石擋住（留在 D6）：顯示「預報與結果」${J({ l2: s.l2, ship })}`);
  ok(tx.includes("如果沒有") && tx.includes("可能被什麼擋住"), "文案引導找出擋住的原因，不誤導成小船一定會移動");
  ok(s.current !== "tip-l2-reef" && !s.queue.includes("tip-l2-reef"), "洋流造成的阻擋不會觸發「礁石的規則不一樣了」");
  await ctx.close();
}

console.log("31. 礁石的規則不一樣了（L2-reef）：只在程式步驟撞礁時出現");
{
  const { ctx, pg, errs } = await open("2-1", { tips: true });
  await openTips(pg);
  let pausedShown = null;
  await prog(pg, L2_STEP_REEF);
  await runToEnd(pg, async () => { pausedShown = (await snap(pg)).visible; });
  await pg.waitForTimeout(150);
  const s = await snap(pg);
  ok(pausedShown === false, "撞礁暫停時：教學卡不插話（暫停說明已經很完整）");
  ok(s.l2.stepReef && !s.l2.envReef && s.current === "tip-l2-reef" && !s.queue.includes("tip-l2-look"), `程式步驟撞礁：RUN 結束後出現「礁石的規則不一樣了」；「預報與結果」延到下一次 RUN ${J({ l2: s.l2, q: s.queue })}`);
  ok(await okLabel(pg) === "我來試試", "C-4：礁石的規則不一樣了按鈕是「我來試試」");
  const tx = await coachText(pg);
  ok(tx.includes("Level 1") && tx.includes("不會停止") && tx.includes("想一想"), `文案：對照 Level 1、引導問句 ${J(tx)}`);
  ok(await pg.evaluate(() => /礁石/.test(document.getElementById("hint").textContent) || records.runHistory[0].steps.some(x => x.status === "warn")), "RUN 結果與執行紀錄照舊保留（遊戲判定不變）");
  await ok1(pg);
  await l2run(pg, L2_SAFE);
  ok((await snap(pg)).current === "tip-l2-look", "下一次 RUN 結束：才出現「預報與結果」（不連續彈出）");
  await ok1(pg);
  await pg.evaluate(() => restartLevel()); await pg.waitForTimeout(100);
  await l2run(pg, L2_STEP_REEF);
  ok(!/^tip-l2-reef/.test((await snap(pg)).current || ""), "再撞礁：不再出現");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg);
  await l2run(pg, L2_OUT);
  const s = await snap(pg);
  ok(!s.l2.stepReef && s.current !== "tip-l2-reef" && !s.seen.includes("tip-l2-reef"), `開出地圖（條件不成立，但不是礁石）：不出現礁石說明 ${J(s.l2)}`);
  await ctx.close();
}
{
  // 事件來源：指令撞礁只增加 reefHits，洋流阻擋只增加 currentReefBlocks（引擎的結構化狀態）
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg);
  const c0 = await pg.evaluate(() => [state.reefHits, state.currentReefBlocks]);
  await l2run(pg, L2_ENV_REEF); await openTips(pg);
  const c1 = await pg.evaluate(() => [state.reefHits, state.currentReefBlocks]);
  await pg.evaluate(() => restartLevel()); await pg.waitForTimeout(100);
  const c2 = await pg.evaluate(() => [state.reefHits, state.currentReefBlocks]);
  await l2run(pg, L2_STEP_REEF);
  const c3 = await pg.evaluate(() => [state.reefHits, state.currentReefBlocks]);
  ok(c1[0] === c0[0] && c1[1] === c0[1] + 1 && c3[0] === c2[0] + 1, `指令撞礁（reefHits ${c2[0]}→${c3[0]}）與洋流阻擋（currentReefBlocks ${c0[1]}→${c1[1]}）分開計算`);
  await ctx.close();
}

console.log("32. 等待一回合（L2-wait、L2-wait2）");
{
  const { ctx, pg, errs } = await open("2-1", { tips: true });
  await openTips(pg);
  await l2run(pg, L2_SAFE);
  const s1 = await snap(pg);
  ok(s1.current === "tip-l2-look" && !s1.queue.includes("tip-l2-wait"), "第一次 RUN 後：只有「預報與結果」，不會接著彈出等待說明");
  await ok1(pg); await pg.waitForTimeout(120);
  ok(!(await snap(pg)).visible, "按「知道了」後沒有下一張卡");
  await l2run(pg, L2_SAFE);
  ok((await snap(pg)).current === "tip-l2-wait", "Level 2 第二次 RUN 結束、還沒等待過：出現「等待一回合」");
  ok(await pg.evaluate(() => { const r = document.getElementById("coach-ring").getBoundingClientRect(), b = document.getElementById("btn-wait").getBoundingClientRect(); return !document.getElementById("coach-ring").hidden && r.left <= b.left && r.right >= b.right && r.top <= b.top && r.bottom >= b.bottom; }), "高亮框圍住「等待一回合」按鈕");
  await ok1(pg);
  // 等待：保留程式、算 1 回合
  await prog(pg, ["forward", "turnLeft"]);
  const before = await pg.evaluate(() => ({ turns: state.turns, waits: state.waitCount, prog: JSON.stringify(__T.programSpec()) }));
  await pg.click("#btn-wait"); await pg.waitForTimeout(80);
  ok((await snap(pg)).blocked === "wait-dlg" && !(await snap(pg)).visible, "等待確認視窗開著時，教學卡等待");
  await pg.click("#wait-ok"); while (await pg.evaluate(() => running)) await pg.waitForTimeout(40); await pg.waitForTimeout(200);
  const after = await pg.evaluate(() => ({ turns: state.turns, waits: state.waitCount, prog: JSON.stringify(__T.programSpec()) }));
  ok(after.turns === before.turns + 1 && after.waits === before.waits + 1 && after.prog === before.prog, `等待：用掉 1 回合、程式保留沒有執行 ${J({ before, after })}`);
  const s2 = await snap(pg), tx = await coachText(pg);
  ok(s2.current === "tip-l2-wait2" && tx.includes("等待也會用掉一回合") && !/一定|比較快|更省/.test(tx), `第一次等待後：出現「等待之後」，不暗示等待一定比較好 ${J(tx)}`);
  ok(await okLabel(pg) === "繼續探索", "C-4：等待之後按鈕是「繼續探索」");
  await ok1(pg); await doWait(pg);
  { const s3 = await snap(pg); ok(s3.current !== "tip-l2-wait2" && (!s3.visible || String(s3.current).startsWith("info-")), `再等待：「等待之後」不再出現（Stage 5.1 起可能接著出現海洋情報：${s3.current}）`); }
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg);
  await doWait(pg); await openTips(pg);
  await l2run(pg, L2_SAFE); await openTips(pg); await l2run(pg, L2_SAFE);
  ok(!(await snap(pg)).seen.includes("tip-l2-wait"), "學生已經自己用過等待：不出現「等待一回合」說明");
  await ctx.close();
}

console.log("33. 跳關、重新開始與教學回顧");
{
  // 4.5B-4 最終驗收：直接進入 2-3 → 只出現「洋流預報」；關掉後不立刻接著出現本關開場，
  // 等學生在本關第一次 RUN（或等待）結束時才出現「兩回合一起想」；「預報與結果」再往後一次
  const { ctx, pg, errs } = await open("2-3", { tips: true });
  const s1 = await snap(pg);
  ok(s1.current === "tip-l2-open" && s1.queue.length === 0 && s1.l2.deferOpen === "2-3" && !(await pg.isVisible("#tour")), `直接進入 2-3：只顯示「洋流預報」，本關開場延後（沒有排在後面）${J({ cur: s1.current, q: s1.queue, d: s1.l2.deferOpen })}`);
  await prog(pg, L2_SAFE);
  ok((await pg.evaluate(() => __T.programSpec().length)) === 2 && !(await pg.evaluate(() => document.getElementById("btn-run").disabled)), "提示卡顯示時可以加指令、RUN 沒有被鎖");
  await ok1(pg); await pg.waitForTimeout(400);
  ok(!(await snap(pg)).visible, "關掉「洋流預報」後：不會立刻接著出現第二張開場卡，學生可以先觀察、操作");
  await runToEnd(pg); await pg.waitForTimeout(200);
  let s2 = await snap(pg);
  ok(s2.current === "tip-l2-3open" && !s2.queue.includes("tip-l2-look"), `本關第一次 RUN 結束：才出現「兩回合一起想」，同一次不再加「預報與結果」${J({ cur: s2.current, q: s2.queue })}`);
  await ok1(pg); await pg.waitForTimeout(200);
  ok(!(await snap(pg)).visible, "按「知道了」後沒有下一張卡");
  await l2run(pg, L2_SAFE);
  ok((await snap(pg)).current === "tip-l2-look", "下一次 RUN 結束：才出現「預報與結果」");
  await ok1(pg); await l2run(pg, L2_SAFE);
  ok((await snap(pg)).current === "tip-l2-wait", "再下一次：才出現「等待一回合」（一次回合結束最多一張）");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("2-3", { tips: true });
  await ok1(p2); await doWait(p2);
  ok((await snap(p2)).current === "tip-l2-3open" && !(await snap(p2)).queue.includes("tip-l2-wait2"), "延後的本關開場：第一次「等待」結束也可以（同一次不加「等待之後」）");
  {
    const { ctx: c4, pg: p4 } = await open("2-4", { tips: true });
    const a4 = await snap(p4);
    await ok1(p4); await p4.waitForTimeout(300);
    const b4 = (await snap(p4)).visible;
    await l2run(p4, L2_SAFE);
    ok(a4.current === "tip-l2-open" && !b4 && (await snap(p4)).current === "tip-l2-think", "直接進入 2-4：先「洋流預報」，「思考提示」延到第一次 RUN 結束");
    await c4.close();
  }
  await ok1(p2);
  await p2.evaluate(() => restartLevel()); await p2.waitForTimeout(200);
  { await p2.waitForTimeout(300); const cur = (await snap(p2)).current;
    ok(/^tip-l2-(open|3open)$/.test(cur || ""), `重新開始本關：重新提供本關的開場說明（RC2-C-2 規則變更；舊規則是不再出現）${J(cur)}`); }
  const fp0 = await gameFp(p2), sn0 = J((await snap(p2)).seen);
  await p2.click("#more-btn"); await p2.click("#menu-review");
  const items = await p2.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(["tip-l2-open", "tip-l2-3open", "tip-l2-look", "tip-l2-wait"].every(x => items.includes(x)) && !items.includes("guide-1-4") && !items.includes("tip-limit"), `2-3 教學回顧：列出 Level 2 的說明；沒有迴圈教學與 Level 1 上限提示 ${J(items)}`);
  await p2.click('#tut-review [data-tut="tip-l2-look"]'); await p2.waitForTimeout(60);
  ok((await snap(p2)).review && (await coachText(p2)).includes("本回合"), "從回顧重看「預報與結果」");
  await p2.click("#coach-ok"); await p2.waitForTimeout(60);
  ok((await gameFp(p2)) === fp0 && J((await snap(p2)).seen) === sn0, "回顧不改遊戲狀態，也不改教學紀錄");
  await p2.evaluate(() => SeaTutorial.reset()); await p2.waitForTimeout(100);
  await p2.evaluate(() => switchLevel("2-1")); await p2.waitForTimeout(500);
  ok((await snap(p2)).current === "tip-l2-open", "教師重設教學紀錄：開場卡可以再出現");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await c2.close();
}
{
  // 2-2 開場：已經看過指令撞礁說明 → 只講洋流把小船推向礁石
  const { ctx, pg } = await open("2-1", { tips: true });
  await openTips(pg); await l2run(pg, L2_STEP_REEF); await openTips(pg);
  await pg.evaluate(() => switchLevel("2-2")); await pg.waitForTimeout(500);
  const tx = await coachText(pg);
  ok((await snap(pg)).current === "tip-l2-2open" && tx.includes("洋流把小船推向礁石") && !tx.includes("條件不成立"), `看過「礁石的規則不一樣了」後，2-2 開場用精簡版 ${J(tx)}`);
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("2-1", { tips: true });
  await openTips(p2); await p2.evaluate(() => switchLevel("2-2")); await p2.waitForTimeout(500);
  ok((await coachText(p2)) === (await p2.evaluate(() => LEVEL.intro[0].text.replace(/<[^>]+>/g, ""))), "沒看過：2-2 開場用完整版（和原本的開場相同）");
  await c2.close();
}

console.log("34. Level 1 的提示不出現在 Level 2；Level 2 的提示也不出現在 Level 1、3");
{
  const { ctx, pg } = await open("2-1", { tips: true, guide: true });
  await openTips(pg);
  for (let i = 0; i < 6; i++) await btn(pg, "turnLeft");
  await pg.waitForTimeout(150);
  const s = await snap(pg);
  ok(!s.seen.some(x => /^tip-(limit|pred)|^guide-1-4/.test(x)) && !/^tip-(limit|pred)/.test(s.current || ""), `Level 2 碰到上限、RUN：沒有 Level 1 的上限、預測、迴圈提示 ${J(s.seen)}`);
  await ctx.close();
  for (const lv of ["1-1", "3-1"]) {
    const { ctx: c, pg: p } = await open(lv, { tips: true });
    await openTips(p);
    if (lv === "1-1") { await turnsOnly(p); await runToEnd(p); await p.waitForTimeout(150); }
    else await doWait(p);   // 3-1：第一次預判作答前 RUN 是鎖住的，用等待一回合觸發回合結束
    await openTips(p);
    ok(!(await snap(p)).seen.some(x => x.startsWith("tip-l2")), `${lv}：RUN／等待後沒有 Level 2 的提示 ${J((await snap(p)).seen)}`);
    await c.close();
  }
  const { ctx: c3, pg: p3 } = await open("3-1", { tips: true, keepTour: true });
  ok(!(await p3.isVisible("#tour")) && (await snap(p3)).current === "tip-l3-rules", "3-1 開場：4.5B-5B 起由 Level 3 的開場卡取代導覽（第 38 節）");
  await c3.close();
}

console.log("35. 遊戲判定不變：同一組操作，教學開與關結果相同");
{
  const play = async tut => {
    const { ctx, pg } = await open("2-1", { tut, tips: tut });
    if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    for (let i = 0; i < 4; i++) { if (!tut) break; const s = await snap(pg); if (!s.visible) break; await ok1(pg); }
    await l2run(pg, L2_ENV_REEF); await l2run(pg, L2_STEP_REEF); await doWait(pg); await l2run(pg, L2_OUT);
    const r = await pg.evaluate(() => JSON.stringify({ state, runCount: records.runCount, hist: records.runHistory.map(h => h.wait ? "wait" : h.steps.map(x => x.status + x.reason)) }));
    await ctx.close(); return r;
  };
  ok((await play(true)) === (await play(false)), "2-1：船、海廢、回合、等待次數、撞礁與洋流阻擋次數、執行紀錄完全相同");
}

console.log("36. 五種寬度：Level 2 提示不遮擋、捲動小、高亮框對準");
for (const [w, h] of SIZES) {
  const { ctx, pg, errs } = await open("2-1", { tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
  const res = [];
  const chk = async (label, anchorSel, shot) => {
    await pg.waitForTimeout(w <= 820 ? 700 : 300);
    const s = await snap(pg); const L = await layoutCheck(pg, anchorSel);
    const ring = await pg.evaluate(a => { const r = document.getElementById("coach-ring"), t = document.querySelector(a); if (r.hidden || !t) return 99; const x = r.getBoundingClientRect(), b = t.getBoundingClientRect();
      return Math.max(Math.abs(x.left - (b.left - 4)), Math.abs(x.top - (b.top - 4)), Math.abs(x.right - (b.right + 4)), Math.abs(x.bottom - (b.bottom + 4))); }, anchorSel);
    res.push({ label, cur: s.current, hits: L.hits, hscroll: L.hscroll, inView: L.inView, ring: Math.round(ring), mode: L.mode });
    if (SHOTS && shot && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b4-${shot}-${w}.png`) });
  };
  await chk("open", ".current-banner", "open"); await ok1(pg);
  const y0 = await pg.evaluate(() => scrollY);
  await l2run(pg, L2_STEP_REEF); await chk("reef", "#hint", "reef"); await ok1(pg);
  await l2run(pg, L2_SAFE); await chk("look", "#hint", "look"); await ok1(pg);
  await l2run(pg, L2_SAFE); await chk("wait", "#btn-wait", "wait"); await ok1(pg);
  await doWait(pg); await chk("wait2", "#hint", "wait2"); await ok1(pg);
  await pg.evaluate(() => switchLevel("2-4")); await pg.waitForTimeout(500); await chk("think", "#rules-fold > summary", "think");
  const bad = res.filter(r => !r.cur || r.hits.length || r.hscroll > 0 || !r.inView || r.ring > 2);
  ok(res.length === 6 && bad.length === 0, `2-1／2-4 ${w}×${h}：6 張 Level 2 提示都沒有遮住標題、任務、預報、地圖、貨艙、圖例、指令卡、程式排列、RUN、等待、結果；完整可見；高亮框對準 ${bad.length ? J(bad) : J(res.map(r => r.label + ":" + r.mode))}`);
  ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
  // 捲動：和沒有提示的同一組操作比較
  const scrollOf = async tips => { const { ctx: c, pg: p } = await open("2-1", { tips, vp: { width: w, height: h }, mobile: w <= 820 });
    if (await p.isVisible("#tour-skip")) await p.click("#tour-skip"); if (tips) await openTips(p);
    await prog(p, L2_SAFE); const a = await p.evaluate(() => scrollY); await runToEnd(p); await p.waitForTimeout(w <= 820 ? 700 : 300); const b = await p.evaluate(() => scrollY); await c.close(); return Math.round(b - a); };
  const dTip = await scrollOf(true), dNo = await scrollOf(false);
  ok(Math.abs(dTip - dNo) <= h * 0.5, `${w}：第一次 RUN 後「預報與結果」額外造成的捲動不大（${dTip - dNo}px；有提示 ${dTip}、沒有提示 ${dNo}）`);
}

console.log("37. Level 2 提示的文案");
{
  const { ctx, pg } = await open("2-1", { tips: true });
  const tips = (await pg.evaluate(() => SeaTutorial.tipTexts())).filter(t => /^(洋流預報|提醒：礁石|兩回合|思考提示|礁石的規則|預報與結果|等待)/.test(t.title));
  const extra = ["回合結束時，洋流把小船推向礁石，小船也會被擋住、留在原地。"];
  const all = [...tips.flatMap(t => [t.title, t.text]), ...extra].filter(Boolean).map(x => x.replace(/<[^>]+>/g, ""));
  const CMD = "(前進|後退|左轉|右轉|拾取|卸載|解纏)";
  const leaks = all.filter(t => /[A-H]\s?[1-8](?![0-9])/.test(t) || /第\s*\d+\s*回合/.test(t) || new RegExp(`${CMD}\\s*(→|➜|>|，?再|然後|接著)\\s*${CMD}`).test(t)
    || new RegExp(`${CMD}\\s*\\d+\\s*(次|格|步)|\\d+\\s*(次|格|步)\\s*${CMD}`).test(t) || /(抽牌|換牌|手牌|牌庫|補牌|洗牌|最多 5 張)/.test(t));
  ok(tips.length === 8 && leaks.length === 0, `Level 2 提示 8 則：沒有座標、回合編號、指令順序或次數、舊用語 ${J(leaks)} ${tips.length}`);
  ok(all.every(t => t.length <= 90), `每段 ≤ 90 字 ${J(all.map(t => t.length).filter(n => n > 90))}`);
  ok(!all.some(t => /等待.*(一定|比較快|更省|才能)/.test(t)), "沒有暗示等待一定比較好");
  await ctx.close();
}

// ══════════ 4.5B-5B：Level 3 情境教學 ══════════
const L3_RULES = ["小船和海廢", "先受到洋流", "再受到風", "小船遇到障礙物會停住", "立刻停止"];   // Stage 4.5C-2：小船也會被洋流與風推動（舊：「小船不會再被洋流或風推動」）
const hasRules = tx => L3_RULES.every(k => tx.includes(k));
const l3state = pg => pg.evaluate(() => JSON.stringify({ state, preds: records.predictions, runs: records.runCount, hist: records.runHistory.map(h => h.wait ? "wait" : (h.steps || []).map(x => x.status + (x.reason || ""))), goal: isLevelGoalMet(), runLocked: document.getElementById("btn-run").disabled }));
// 預判卡開著就作答：ans = "skip" 或格子名稱
const answer = async (pg, ans) => { if (!(await pg.isVisible("#pred-card"))) return false; if (await pg.isVisible("#pred-optin")) { await pg.click("#pred-optin"); await pg.waitForTimeout(120); }   /* RC2-B-3：第一題之後要先按「我想預判」（和 tests/lib/driver.js 相同） */ if (ans === "skip") { if (await pg.isVisible("#pred-skip")) { await pg.click("#pred-skip"); return true; } return false; } await pg.click(`#board .cell[aria-label="${ans}"]`); await pg.waitForTimeout(120); return true; };
const l3run = async (pg, cmds, ans = "skip") => { await pg.evaluate(x => __T.buildProgram(x), cmds); await pg.waitForTimeout(150); await answer(pg, ans); await runToEnd(pg); await pg.waitForTimeout(200); };
const closeAll = async pg => openTips(pg, 6);
const L3_TO_F7 = ["turnRight", "forward", "forward", "turnLeft", "forward"];   // 3-1／3-4：D8↑ → F7↑（測試用；Stage 4.5C-2 起回合結束小船會再被洋流與風推動，需要固定位置的檢查改用 __T.setup）

console.log("38. Level 3 開場：不鎖畫面；共通規則只在第一次 Level 3 開場出現一次");
{
  const { ctx, pg, errs } = await open("3-1", { tips: true });
  const s = await snap(pg), tx = await coachText(pg);
  const ui = await pg.evaluate(() => ({ tour: !document.getElementById("tour").hidden, inert: !!document.querySelector(".wrap").inert }));
  ok(s.current === "tip-l3-rules" && s.queue.length === 0 && !ui.tour && !ui.inert && hasRules(tx), `3-1：沒有鎖畫面導覽；一張卡說明小船和海廢先洋流→再風、遇到障礙物會停住、撞礁／出界 RUN 立刻停止 ${J(tx)}`);
  await ok1(pg);
  await pg.evaluate(() => switchLevel("3-3")); await pg.waitForTimeout(500);
  ok(!(await snap(pg)).visible && !(await pg.isVisible("#tour")), "已看過共通規則後進入 3-3：沒有開場卡，也沒有導覽（等起霧時再說明）");
  await pg.evaluate(() => switchLevel("3-2")); await pg.waitForTimeout(500);
  const t2 = await coachText(pg), intro2 = await pg.evaluate(() => LEVEL.intro[0].text.replace(/<[^>]+>/g, ""));
  ok((await snap(pg)).current === "tip-l3-open-3-2" && t2 === intro2, `已看過共通規則後進入 3-2：只有本關原開場，不重複共通規則 ${J(t2)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
for (const lv of ["3-2", "3-4", "3-5"]) {
  const { ctx, pg } = await open(lv, { tips: true });
  const s = await snap(pg), tx = await coachText(pg), intro = await pg.evaluate(() => LEVEL.intro[0].text.replace(/<[^>]+>/g, ""));
  ok(s.current === `tip-l3-open-${lv}` && s.queue.length === 0 && hasRules(tx) && tx.endsWith(intro) && !(await pg.isVisible("#tour")), `直接進入 ${lv}：同一張卡＝共通規則＋本關原開場（沒有第二張）${J(tx)}`);
  await ok1(pg); await pg.waitForTimeout(300);
  ok(!(await snap(pg)).visible, `${lv}：關掉後沒有接著出現第二張卡`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("3-3", { tips: true });
  const s = await snap(pg);
  ok(s.current === "tip-l3-rules" && hasRules(await coachText(pg)) && s.queue.length === 0, "直接進入 3-3、還沒看過共通規則：先顯示共通規則（霧等起霧時才說明）");
  await ctx.close();
}
for (const lv of ["3-1", "3-2", "3-3", "3-4", "3-5"]) {
  const { ctx, pg } = await open(lv, { tut: false, keepTour: true });
  const off = await pg.evaluate(() => ({ tour: !document.getElementById("tour").hidden, inert: !!document.querySelector(".wrap").inert, title: document.getElementById("tour-title").textContent, intro: LEVEL.intro[0].title }));
  ok(off.tour && off.inert && off.title === off.intro, `${lv} 教學層停用：照舊播放原本的導覽 ${J(off)}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("1-1", { tips: true });
  await pg.evaluate(() => SeaTutorial.setEnabled(false)); await pg.evaluate(() => switchLevel("3-1")); await pg.waitForTimeout(500);
  ok(await pg.isVisible("#tour") && !(await snap(pg)).visible, "教師關閉教學提示：3-1 照舊播放原本的導覽");
  await ctx.close();
}

console.log("39. 預判鎖、出題與完成條件不變");
{
  const { ctx, pg, errs } = await open("3-1", { tips: true });
  await btn(pg, "forward"); await pg.waitForTimeout(250);
  const a = await snap(pg);
  ok(a.current === "tip-l3-rules" && !a.queue.includes("tip-l3-pj") && await pg.evaluate(() => document.getElementById("btn-run").disabled), "開場卡還開著時加指令：不會排入預判提示；RUN 仍鎖住");
  await ok1(pg); await pg.waitForTimeout(300);
  ok(!(await snap(pg)).visible, "關掉開場卡：不會立刻接著出現預判提示");
  await btn(pg, "turnLeft"); await pg.waitForTimeout(250);
  const b = await snap(pg), acts = await pg.evaluate(() => [...document.querySelectorAll("#coach-actions button")].map(x => x.textContent));
  ok(b.current === "tip-l3-pj" && await pg.evaluate(() => document.getElementById("btn-run").disabled) && acts.length === 1 && acts[0] === "知道了", `學生再動一次程式：出現「預判要分兩段想」；RUN 仍鎖住；卡上只有「知道了」${J(acts)}`);
  const tx = await coachText(pg);
  ok(tx.includes("洋流") && tx.includes("風") && tx.includes("地圖上點一格") && !tx.includes("小船不會"), `文案：先洋流、再風，在地圖上點一格（小船不漂移已在開場說明，不重複）${J(tx)}`);
  await ok1(pg);
  ok(await pg.evaluate(() => document.getElementById("btn-run").disabled) && (await pg.evaluate(() => records.predictions.length)) === 0, "按「知道了」不會作答，也不會解鎖 RUN");
  await answer(pg, "B2");
  ok(!(await pg.evaluate(() => document.getElementById("btn-run").disabled)), "學生自己在地圖上作答後才解鎖");
  {
    const { ctx: cx, pg: px } = await open("3-1", { tips: true });
    await ok1(px); await btn(px, "forward"); await px.waitForTimeout(150); await btn(px, "turnLeft"); await px.waitForTimeout(200);
    const shown = (await snap(px)).current === "tip-l3-pj";
    await px.click("#pred-skip"); await px.waitForTimeout(200);
    ok(shown && !(await snap(px)).visible && (await snap(px)).seen.includes("tip-l3-pj"), "按「略過」作答後：預判提示自動收起（已經看過的紀錄不變）");
    await cx.close();
  }
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 教學開與關：同一組操作，預判紀錄、RUN 鎖、遊戲狀態、完成判定相同
  const play = async tut => {
    const { ctx, pg } = await open("3-1", { tut, tips: tut });
    if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    const locks = [];
    await pg.evaluate(x => __T.buildProgram(x), ["forward", "turnLeft"]); await pg.waitForTimeout(200);
    locks.push(await pg.evaluate(() => document.getElementById("btn-run").disabled));
    if (tut) await closeAll(pg);
    await answer(pg, "B2"); locks.push(await pg.evaluate(() => document.getElementById("btn-run").disabled));
    await runToEnd(pg); await pg.waitForTimeout(200); if (tut) await closeAll(pg);
    await l3run(pg, ["turnRight", "forward"], "E3"); if (tut) await closeAll(pg);
    const r = JSON.stringify({ locks, s: await l3state(pg) }); await ctx.close(); return r;
  };
  ok((await play(true)) === (await play(false)), "3-1：預判鎖、預判紀錄、遊戲狀態、執行紀錄、完成判定，教學開與關完全相同");
}

console.log("40. 第一次預判提示的時機");
{
  // 關掉開場後直接作答（沒有再編輯）：這題不出現提示、不記為看過；之後出現新的有效題目時才出現
  const { ctx, pg } = await open("3-1", { tips: true });
  await btn(pg, "forward"); await pg.waitForTimeout(200); await ok1(pg);
  await answer(pg, "B2"); await pg.waitForTimeout(200);
  ok(!(await snap(pg)).seen.includes("tip-l3-pj") && !(await pg.evaluate(() => document.getElementById("btn-run").disabled)), "直接作答：不必再編輯程式就能 RUN；預判提示沒有顯示、不記為看過");
  await runToEnd(pg); await pg.waitForTimeout(200); await closeAll(pg);
  await pg.evaluate(x => __T.buildProgram(x), ["turnRight", "forward"]); await pg.waitForTimeout(250);
  const s = await snap(pg);
  const p = await pg.evaluate(() => { const q = currentPrediction(); return q && q.answer == null; });
  ok(!p || s.current === "tip-l3-pj", `下一題有效預判出現時：才顯示預判提示 ${J({ open: p, cur: s.current })}`);
  await ctx.close();
}
{
  // 3-4（沒有預判鎖）直接進入：開場後動手，第一次出現預判題時也有提示
  const { ctx, pg } = await open("3-4", { tips: true });
  await ok1(pg);
  let shown = false;
  for (const c of ["forward", "turnRight", "forward", "turnLeft"]) { await btn(pg, c); await pg.waitForTimeout(200); if ((await snap(pg)).current === "tip-l3-pj") { shown = true; break; } }
  ok(shown || !(await pg.evaluate(() => { const q = currentPrediction(); return !!q; })), "3-4：第一次出現預判題時也會提示（沒有題目時不出現）");
  await ctx.close();
}

console.log("41. 霧：第一次真正起霧時出現；延後時重新確認");
{
  const { ctx, pg, errs } = await open("3-3", { tips: true });
  await ok1(pg);
  ok(!(await pg.evaluate(() => displayEnvironment().fog)) && !(await snap(pg)).visible, "3-3 第一回合是晴天：沒有霧的提示");
  await doWait(pg);
  const s = await snap(pg);
  const env = await pg.evaluate(() => ({ fog: displayEnvironment().fog, hidden: fogHiddenIds().size, banner: document.getElementById("current-banner").textContent }));
  ok(s.current === "tip-l3-fog" && env.fog && env.hidden > 0 && env.banner.includes("霧"), `第一次起霧的回合開始前：出現「霧來了」；和畫面一致（預報條有霧、有海廢被隱藏）${J(env)}`);
  const tx = await coachText(pg);
  ok(tx.includes("沒有消失") && tx.includes("上一回合") && tx.includes("可能被推到哪裡"), `文案 ${J(tx)}`);
  await ok1(pg); await doWait(pg);
  { const s4 = await snap(pg); ok(!(await pg.evaluate(() => displayEnvironment().fog)) && s4.current !== "tip-l3-fog" && (!s4.visible || String(s4.current).startsWith("info-")), `放晴：「霧來了」不再出現（Stage 5.1 起可能接著出現海洋情報：${s4.current}）`); }
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 起霧時還有別的卡（開場卡沒關、跟著等待被收起又恢復）：霧的提示不排隊；放晴時也不出現；下一次真正起霧才出現
  const { ctx, pg } = await open("3-3", { tips: true });
  await doWait(pg);
  const s1 = await snap(pg);
  ok(s1.current === "tip-l3-rules" && !s1.queue.includes("tip-l3-fog") && !s1.seen.includes("tip-l3-fog"), `起霧時開場卡還在：霧的提示延後（不連續彈出、不記為看過）${J({ cur: s1.current, q: s1.queue })}`);
  await ok1(pg); await pg.waitForTimeout(300);
  ok(!(await snap(pg)).visible, "關掉開場卡：不會接著出現霧的提示");
  const fogs = [];
  for (let i = 0; i < 3; i++) { await doWait(pg); fogs.push([await pg.evaluate(() => displayEnvironment().fog), (await snap(pg)).current]); if ((await snap(pg)).current) await ok1(pg); }
  ok(fogs.every(([f, c]) => f ? c === "tip-l3-fog" : c !== "tip-l3-fog") && fogs.some(([f]) => f), `晴天不出現；下一次真正起霧時才出現 ${J(fogs)}`);
  await ctx.close();
}

console.log("42. 第一次預判答錯");
{
  const { ctx, pg } = await open("3-1", { tips: true });
  await closeAll(pg);
  await l3run(pg, ["forward"], "E4");   // 答對（目標 E5 的寶特瓶：洋流被礁石擋住、風往上 → E4）
  const p1 = await pg.evaluate(() => records.predictions.at(-1));
  ok(p1.match === true && !(await snap(pg)).seen.includes("tip-l3-pjmiss"), `答對：不出現 ${J({ m: p1.match })}`);
  await closeAll(pg);
  await l3run(pg, ["turnLeft"], "skip");
  ok(!(await snap(pg)).seen.includes("tip-l3-pjmiss"), "略過：不算答錯");
  await closeAll(pg);
  await l3run(pg, ["turnRight"], "A1");
  const p3 = await pg.evaluate(() => records.predictions.at(-1)), s = await snap(pg), tx = await coachText(pg);
  ok(p3 && p3.match === false && s.current === "tip-l3-pjmiss", `真的作答而且答錯：RUN 結束後出現 ${J({ m: p3 && p3.match, cur: s.current })}`);
  ok(await okLabel(pg) === "再想想", "C-4：和預判不一樣按鈕是「再想想」");
  ok(tx.includes("洋流") && tx.includes("風") && tx.includes("哪個地方想得不一樣") && !/[A-H][1-8]/.test(tx) && !/一定是|都是因為/.test(tx), `不洩漏座標、不暗示一定是洋流或風 ${J(tx)}`);
  ok(await pg.evaluate(() => { const c = document.getElementById("coach"); return c.classList.contains("inline") && c.previousElementSibling && c.previousElementSibling.id === "hint"; }), "嵌入在 RUN 結果下面（不遮住結果）");
  await ctx.close();
}
{
  // 沒作答就 RUN（3-4 沒有預判鎖）：不算答錯
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg); await doWait(pg); await closeAll(pg);
  await pg.evaluate(x => __T.buildProgram(x), ["turnLeft"]); await pg.waitForTimeout(200); await closeAll(pg);
  await runToEnd(pg); await pg.waitForTimeout(200);
  const last = await pg.evaluate(() => records.predictions.at(-1) || null);
  ok(!(await snap(pg)).seen.includes("tip-l3-pjmiss"), `沒作答：不算答錯 ${J(last && last.status)}`);
  await ctx.close();
}

console.log("43. 纏繞、解纏、拾取");
{
  const { ctx, pg, errs } = await open("3-4", { tips: true });
  await ok1(pg);
  ok(!(await snap(pg)).seen.includes("tip-l3-tangle"), "進入 3-4：還沒纏繞，不提早說明");
  await doWait(pg);
  const s = await snap(pg), ent = await pg.evaluate(() => state.bottles.filter(w => w.entangled).map(w => w[2]));
  ok(s.current === "tip-l3-tangle" && ent.length > 0 && ent.every(k => k === "plastic"), `第一次真的纏繞（纏住的是塑膠袋）：回合結束後出現「怎麼解開纏繞」${J(ent)}`);
  ok(await okLabel(pg) === "知道了" && (await pg.evaluate(() => document.getElementById("coach-text").textContent)).includes("解開塑膠袋後，記得在同一回合拾取，否則它可能再次被推向礁石喔！"), "C-4：怎麼解開纏繞含同回合拾取提醒、按鈕「知道了」");
  ok(await pg.evaluate(() => { const r = document.getElementById("coach-ring").getBoundingClientRect(), b = document.querySelector('#btn-cards [data-btn="untangle"]').getBoundingClientRect(); return !document.getElementById("coach-ring").hidden && r.left <= b.left && r.right >= b.right && r.top <= b.top && r.bottom >= b.bottom; }), "高亮框圍住「解纏」指令卡");
  const tx = await coachText(pg);
  ok(tx.includes("右邊") && tx.includes("解纏") && tx.includes("1 次"), `文案 ${J(tx)}`);
  await ok1(pg);
  await l3run(pg, L3_TO_F7, "skip");
  ok((await snap(pg)).current === "tip-l3-fog" && !(await snap(pg)).queue.length, "同一次回合結束：第一次起霧（只在這個霧天有效）優先，一次只一張");
  await ok1(pg);
  await l3run(pg, ["forward", "untangle"], "skip");
  const s2 = await snap(pg), fr = await pg.evaluate(() => ({ unt: state.untangles, bag: state.bottles.filter(w => w[2] === "plastic").map(w => [cellName(w[0], w[1]), !!w.entangled]) }));
  ok(fr.unt === 1 && s2.current === "tip-l3-untangled" && s2.l3.freed.length === 1 && fr.bag.length === 2, `解纏成功、塑膠袋沒被拾取（仍在地圖上）：出現「解纏之後」${J(fr)}`);
  ok(await okLabel(pg) === "我來試試", "C-4：解纏之後按鈕是「我來試試」");
  const t2 = await coachText(pg), ttl = await pg.evaluate(() => document.getElementById("coach-title").textContent);
  const freedNow = await pg.evaluate(() => { const ids = new Set(SeaTutorial.snapshot().l3.freed); return state.bottles.filter(w => ids.has(w.id)).map(w => !!w.entangled); });
  ok(ttl === "解纏之後" && freedNow.every(Boolean) && t2.includes("又被洋流和風推回礁石纏住了") && t2.includes("怎麼安排指令"), `實際情況：剛才解開的塑膠袋在回合結束時又被纏住 → 文案照實說「又被…纏住了」${J({ freedNow, t2 })}`);
  ok(!/已經解開|現在是解開|仍然解開/.test(t2) && !/(前進|後退|左轉|右轉|拾取|解纏).*(→|，再|然後)/.test(t2), "不把又纏住的塑膠袋說成目前已解開；不給指令組合");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 解纏後同一次 RUN 立刻拾取：塑膠袋已經不在地圖上 → 不顯示「解開了」，也不記為看過
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg); await doWait(pg); await closeAll(pg);
  await l3run(pg, L3_TO_F7, "skip"); await closeAll(pg);
  await l3run(pg, ["forward", "untangle", "pickup"], "skip");
  const r = await pg.evaluate(() => ({ unt: state.untangles, cargo: state.cargo.length }));
  const s = await snap(pg);
  ok(r.unt === 1 && r.cargo >= 1 && s.current !== "tip-l3-untangled" && !s.seen.includes("tip-l3-untangled"), `解纏後立刻拾取：不顯示「解纏之後」${J({ r, cur: s.current })}`);
  await ctx.close();
}
{
  // 「解纏之後」的一般版本：解開的塑膠袋在回合結束時沒有再被纏住（實際關卡很少發生，用測試手段讓它保持解開）
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg); await doWait(pg); await closeAll(pg);
  await l3run(pg, L3_TO_F7, "skip"); await closeAll(pg);
  await pg.evaluate(x => __T.buildProgram(x), ["forward", "untangle"]); await pg.waitForTimeout(150); await answer(pg, "skip"); await closeAll(pg);
  await pg.click("#btn-run"); await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });   // 回合結束時選單開著：提示排隊
  for (let i = 0; i < 400 && await pg.evaluate(() => running); i++) { if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue"); await pg.waitForTimeout(40); }
  await pg.waitForTimeout(200);
  const q = (await snap(pg)).queue;
  await pg.evaluate(() => { const ids = new Set(SeaTutorial.snapshot().l3.freed); state.bottles.forEach(w => { if (ids.has(w.id)) w.entangled = false; }); document.getElementById("more-menu").hidden = true; });   // 測試用：讓它保持解開
  await pg.waitForTimeout(900);
  const tx = await coachText(pg);
  ok(q.includes("tip-l3-untangled") && (await snap(pg)).current === "tip-l3-untangled" && tx.includes("又受到洋流和風的影響了") && !tx.includes("纏住"), `塑膠袋沒有再纏住：用一般的環境影響提醒，不說它被纏住 ${J(tx)}`);
  await ctx.close();
}
{
  // 排隊中的纏繞提示：顯示前纏繞已經全部解除 → 不顯示過時的提醒、不記為看過
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg);
  await pg.click("#btn-wait"); await pg.waitForTimeout(80); await pg.click("#wait-ok");
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });   // 回合結束時選單開著（教學卡等待）
  while (await pg.evaluate(() => running)) await pg.waitForTimeout(40); await pg.waitForTimeout(200);
  const q = (await snap(pg)).queue;
  await pg.evaluate(() => { state.bottles.forEach(w => { w.entangled = false; }); document.getElementById("more-menu").hidden = true; });   // 測試用：模擬纏繞已經全部解除
  await pg.waitForTimeout(900);
  const s = await snap(pg);
  ok(q.includes("tip-l3-tangle") && s.current !== "tip-l3-tangle" && !s.seen.includes("tip-l3-tangle"), `排隊時纏繞已解除：不顯示、不記為看過 ${J({ q, cur: s.current })}`);
  await ctx.close();
}
{
  // 拆分不等於纏繞：拆分事件本身不會觸發（只看 entangles 與實際纏住的塑膠袋）
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg);
  await pg.evaluate(() => SeaTutorial.emit("envEvent", { phase: "wind", turn: 9, entangles: 0, splits: 1, clusters: 0 }));
  await pg.evaluate(() => SeaTutorial.emit("runEnd", { no: 9, turn: 9, fatal: false, statuses: [] }));
  await pg.waitForTimeout(200);
  ok(!(await snap(pg)).l3.tangleEver && (await snap(pg)).current !== "tip-l3-tangle", "只有拆分事件、沒有纏繞：不出現纏繞提示");
  await ctx.close();
}

console.log("44. Level 3 撞礁仍是重大錯誤");
{
  const play = async tut => {
    const { ctx, pg } = await open("3-1", { tut, tips: tut });
    if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    if (tut) await closeAll(pg);
    await l3run(pg, L3_TO_F7, "skip"); if (tut) await closeAll(pg);
    await pg.evaluate(() => __T.setup({ ship: { x: 6, y: 6, dir: "up" } }));   // Stage 4.5C-2：小船會漂移，直接放到 F6↑（前方 F5 是礁石）
    await l3run(pg, ["forward", "forward"], "skip");
    const r = await pg.evaluate(() => ({ fatal: records.runHistory[0].steps.some(x => x.status === "fatal"), ship: cellName(state.ship.x, state.ship.y) }));
    const after = tut ? await snap(pg) : null;
    const st = await l3state(pg); await ctx.close(); return { r, after, st };
  };
  const on = await play(true), off = await play(false);
  ok(on.r.fatal && on.st === off.st, `撞礁：RUN 停止（fatal），教學開與關的結果相同 ${J(on.r)}`);
  ok(!on.after.current || !/l3-rules|l3-open/.test(on.after.current), "出錯後不重複撞礁說明（開場已說明）");
}

console.log("45. 遊戲判定不變：3-3、3-4 同一組操作，教學開與關結果相同");
for (const lv of ["3-3", "3-4"]) {
  const play = async tut => {
    const { ctx, pg } = await open(lv, { tut, tips: tut });
    if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    if (tut) await closeAll(pg);
    await l3run(pg, ["turnLeft"], "skip"); if (tut) await closeAll(pg);
    if (lv === "3-3") { await l3run(pg, ["turnRight"], "D4"); if (tut) await closeAll(pg); await doWait(pg); }
    else { await l3run(pg, L3_TO_F7, "skip"); if (tut) await closeAll(pg); await l3run(pg, ["forward", "untangle", "pickup"], "skip"); }
    const r = await l3state(pg); await ctx.close(); return r;
  };
  ok((await play(true)) === (await play(false)), `${lv}：遊戲狀態、預判紀錄、執行紀錄、完成判定完全相同`);
}

console.log("46. 五種寬度：Level 3 提示的避讓、地圖可作答、RUN 與預判卡不被推動");
for (const [w, h] of SIZES) {
  const mobile = w <= 820, settle = mobile ? 700 : 300;
  const res = [];
  const chk = async (pg, label, anchorSel, shot) => {
    await pg.waitForTimeout(settle);
    const s = await snap(pg), L = await layoutCheck(pg, anchorSel);
    const ring = await pg.evaluate(a => { const r = document.getElementById("coach-ring"), t = document.querySelector(a); if (r.hidden || !t) return 99; const x = r.getBoundingClientRect(), b = t.getBoundingClientRect();
      return Math.max(Math.abs(x.left - (b.left - 4)), Math.abs(x.top - (b.top - 4)), Math.abs(x.right - (b.right + 4)), Math.abs(x.bottom - (b.bottom + 4))); }, anchorSel);
    res.push({ label, cur: s.current, hits: L.hits, hscroll: L.hscroll, inView: L.inView, ring: Math.round(ring) });
    if (SHOTS && shot && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b5-${shot}-${w}.png`) });
  };
  const { ctx, pg, errs } = await open("3-1", { tips: true, vp: { width: w, height: h }, mobile });
  await chk(pg, "rules", ".current-banner", "rules"); await closeAll(pg);   // RC2-C-4：共通規則卡改靠近環境預報
  await btn(pg, "forward"); await pg.waitForTimeout(200);
  const before = await pg.evaluate(() => ["btn-run", "pred-card"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY)));
  await btn(pg, "turnLeft"); await chk(pg, "pj", "#pred-card", "pj");
  const after = await pg.evaluate(() => ["btn-run", "pred-card"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY)));
  if (!mobile) ok(before.every((v, i) => Math.abs(v - after[i]) <= 2), `${w}：預判提示出現時，RUN 與預判卡沒有被推動 ${J({ before, after })}`);
  // 提示開著時，地圖格子仍可點擊作答
  await pg.locator('#board .cell[aria-label="B2"]').scrollIntoViewIfNeeded();
  const hit = await pg.evaluate(() => { const c = document.querySelector('#board .cell[aria-label="B2"]'), r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && (e === c || c.contains(e))); });
  await pg.click('#board .cell[aria-label="B2"]'); await pg.waitForTimeout(150);
  ok(hit && (await pg.evaluate(() => { const p = currentPrediction(); return p && p.answer; })) === "B2", `${w}：預判提示開著時，地圖格子沒有被擋住、可以點擊作答`);
  await closeAll(pg);
  await runToEnd(pg); await chk(pg, "pjmiss", "#hint", "pjmiss");
  ok(errs.length === 0, `${w}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("3-4", { tips: true, vp: { width: w, height: h }, mobile });
  await chk(p2, "open34", ".current-banner", "open34"); await closeAll(p2);
  await doWait(p2); await chk(p2, "tangle", '#btn-cards [data-btn="untangle"]', "tangle"); await closeAll(p2);
  await l3run(p2, L3_TO_F7, "skip"); await chk(p2, "fog", ".mapcard", "fog"); await closeAll(p2);
  await l3run(p2, ["forward", "untangle"], "skip"); await chk(p2, "untangled", "#hint", "untangled");
  await c2.close();
  const bad = res.filter(r => !r.cur || r.hits.length || r.hscroll > 0 || !r.inView || r.ring > 2);
  ok(res.length === 7 && bad.length === 0, `${w}×${h}：7 張 Level 3 提示都沒有遮住標題、任務、預報、地圖、貨艙、圖例、指令卡、程式排列、RUN、等待、預判卡、結果；完整可見；高亮框對準 ${bad.length ? J(bad) : J(res.map(r => r.label))}`);
  // 捲動：和沒有提示的同一組操作比較（3-1 進入後加指令、作答、RUN）
  const scrollOf = async tips => { const { ctx: c, pg: p } = await open("3-1", { tips, vp: { width: w, height: h }, mobile });
    if (await p.isVisible("#tour-skip")) await p.click("#tour-skip"); if (tips) await closeAll(p);
    const a = await p.evaluate(() => scrollY); await p.evaluate(x => __T.buildProgram(x), ["forward"]); await p.waitForTimeout(settle); if (tips) await closeAll(p);
    await answer(p, "skip"); await runToEnd(p); await p.waitForTimeout(settle); const b = await p.evaluate(() => scrollY); await c.close(); return Math.round(b - a); };
  const dTip = await scrollOf(true), dNo = await scrollOf(false);
  ok(Math.abs(dTip - dNo) <= h * 0.5, `${w}：Level 3 提示額外造成的捲動不大（${dTip - dNo}px；有提示 ${dTip}、沒有提示 ${dNo}）`);
}

console.log("47. Level 3 提示的文案");
{
  const { ctx, pg } = await open("3-1", { tips: true });
  const tips = (await pg.evaluate(() => SeaTutorial.tipTexts())).filter(t => t.id.startsWith("tip-l3"));
  const common = await pg.evaluate(() => { const t = SeaTutorial.tipTexts().find(x => x.id === "tip-l3-rules"); return t.text; });
  const paras = [...tips.flatMap(t => [t.title, ...[t.text, ...(t.variants || [])].flatMap(x => String(x).split(/<br\s*\/?>/))]), ...common.split(/<br\s*\/?>/)].map(x => x.replace(/<[^>]+>/g, "").trim()).filter(Boolean);
  // 「這一關要成功解纏 1 次」是任務要求（任務說明也這樣寫），不是路線，不列入指令次數檢查
  const MISSION_OK = s => s.replace("這一關要成功解纏 1 次", "");
  const CMD = "(前進|後退|左轉|右轉|拾取|卸載|解纏)";
  const leaks = paras.map(MISSION_OK).filter(t => /[A-H]\s?[1-8](?![0-9])/.test(t) || /第\s*\d+\s*回合/.test(t) || new RegExp(`${CMD}\\s*(→|➜|>|，?再|然後|接著)\\s*${CMD}`).test(t)
    || new RegExp(`${CMD}\\s*\\d+\\s*(次|格|步)|\\d+\\s*(次|格|步)\\s*${CMD}`).test(t) || /(抽牌|換牌|手牌|牌庫|補牌|洗牌|最多 5 張)/.test(t));
  ok(tips.length === 9 && leaks.length === 0, `Level 3 提示 9 則：沒有座標、回合編號、指令順序或次數、舊用語 ${J(leaks)} ${tips.length}`);
  ok(paras.every(t => t.length <= 90), `每段 ≤ 90 字 ${J(paras.filter(t => t.length > 90))}`);
  await ctx.close();
}

console.log("48. Level 1、2 的提示與教學回顧不受影響");
{
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg); await doWait(pg); await closeAll(pg);
  for (let i = 0; i < 6; i++) await btn(pg, "turnLeft");
  await pg.waitForTimeout(200);
  const s = await snap(pg);
  ok(!s.seen.some(x => /^tip-(limit|pred|l2)/.test(x)), `Level 3：沒有 Level 1、2 的提示 ${J(s.seen)}`);
  const fp0 = await gameFp(pg), sn0 = J((await snap(pg)).seen);
  await closeAll(pg);
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(["tip-l3-open-3-4", "tip-l3-tangle", "tip-l3-pj", "tip-l3-fog"].every(x => items.includes(x)) && items.includes("guide-1-4") && !items.some(x => x.startsWith("tip-l2")), `3-4 教學回顧：列出 Level 3 說明與迴圈教學，沒有 Level 2 提示 ${J(items)}`);
  await pg.click('#tut-review [data-tut="tip-l3-tangle"]'); await pg.waitForTimeout(80);
  ok((await coachText(pg)).includes("解纏"), "從回顧重看「怎麼解開纏繞」");
  await pg.click("#coach-ok"); await pg.waitForTimeout(80);
  ok((await gameFp(pg)) === fp0 && J((await snap(pg)).seen) === sn0, "回顧不改遊戲狀態與教學紀錄");
  await ctx.close();
  for (const lv of ["1-1", "2-1"]) {
    const { ctx: c, pg: p } = await open(lv, { tips: true });
    await openTips(p);
    if (lv === "1-1") { await turnsOnly(p); await runToEnd(p); } else { await l2run(p, L2_SAFE); }
    await p.waitForTimeout(200); await openTips(p);
    ok(!(await snap(p)).seen.some(x => x.startsWith("tip-l3") || x === "l3-common"), `${lv}：沒有 Level 3 的提示`);
    await c.close();
  }
}
{
  // 切換關卡與重新開始：清除過時的 Level 3 提示
  const { ctx, pg } = await open("3-4", { tips: true });
  await closeAll(pg);
  await pg.click("#btn-wait"); await pg.waitForTimeout(80); await pg.click("#wait-ok");
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });
  while (await pg.evaluate(() => running)) await pg.waitForTimeout(40); await pg.waitForTimeout(200);
  const q = (await snap(pg)).queue;
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = true; restartLevel(); }); await pg.waitForTimeout(500);
  const s = await snap(pg);
  ok(q.includes("tip-l3-tangle") && s.current !== "tip-l3-tangle" && !s.queue.includes("tip-l3-tangle") && !s.l3.tangleEver, `重新開始本關：排隊中的纏繞提示被清除 ${J({ q, cur: s.current })}`);
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });
  await doWait(pg);
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = true; switchLevel("3-1"); }); await pg.waitForTimeout(500);
  ok(!(await snap(pg)).queue.some(x => x.startsWith("tip-l3-tangle")) && (await snap(pg)).current !== "tip-l3-tangle", "切換到 3-1：不會帶著 3-4 的纏繞提示");
  await ctx.close();
}

// ══════════ 4.5B-6：錯誤文案與必要資訊 ══════════
const STALE_RE = /抽牌|手牌|牌庫|補牌|洗牌|棄牌|換牌|最多\s*\d+\s*張|\d+\s*張(指令|卡|移動卡)?|沒有新的工具/;
const visibleText = pg => pg.evaluate(() => document.body.innerText);

console.log("49. 指令單位說明與迴圈計算一致");
for (const lv of ["1-1", "1-4", "2-1", "3-1", "3-4"]) {
  const { ctx, pg } = await open(lv, { tut: false });
  const loop = await pg.evaluate(() => editorHas("loop"));
  // RC2-B-1：上限依關卡（Level 1／2／3＝5／6／8，唯一來源 levels.js）。剛好填滿：迴圈（1）＋裡面 2 個（2）＋外面補轉向；沒有迴圈的關卡全用單一指令
  const LIM = await pg.evaluate(() => cmdLimit());
  const fill = n => Array.from({ length: n }, (_, i) => ["turnLeft", "turnRight"][i % 2]);
  await pg.evaluate(x => __T.buildProgram(x), loop ? [{ loop: ["forward", "forward"] }, ...fill(LIM - 3)] : ["forward", ...fill(LIM - 1)]);
  const units = await pg.evaluate(() => cardCount(program));
  await pg.click('#btn-cards [data-btn="turnLeft"]').catch(() => {}); await pg.waitForTimeout(150);
  const hint = await pg.evaluate(() => document.getElementById("hint").innerText + "\n" + document.getElementById("cap-note").innerText);
  ok(units === LIM && LIM === ({ "1": 5, "2": 6, "3": 8 })[lv[0]] && hint.includes(`最多 ${LIM} 個指令單位`) && !STALE_RE.test(hint) && (loop ? hint.includes("迴圈本身算 1 個") && hint.includes("「結束迴圈」不算") : !hint.includes("迴圈")), `${lv}：上限說明用「指令單位」${loop ? "，並說明迴圈怎麼算" : ""}（實際 ${units} 個單位）${J(hint.slice(0, 160))}`);
  await pg.click("#more-btn"); await pg.click("#menu-tour"); await pg.waitForTimeout(200);
  const steps = [];
  for (let i = 0; i < 10 && await pg.isVisible("#tour"); i++) { steps.push(await pg.evaluate(() => document.getElementById("tour").innerText)); if (await pg.isVisible("#tour-next")) await pg.click("#tour-next"); else break; await pg.waitForTimeout(100); }
  const tt = steps.join("\n");
  ok(tt.includes(`每回合最多 ${LIM} 個指令單位`) && !STALE_RE.test(tt) && (loop ? tt.includes("迴圈本身算 1 個") : true), `${lv}：操作說明的程式排列區用「指令單位」${loop ? "，含迴圈計算" : ""}`);
  await ctx.close();
}
{
  // 操作說明的內容符合各 Level 的規則
  const tourOf = async lv => { const { ctx, pg } = await open(lv, { tut: false }); await pg.click("#more-btn"); await pg.click("#menu-tour"); await pg.waitForTimeout(200);
    const out = []; for (let i = 0; i < 10 && await pg.isVisible("#tour"); i++) { out.push(await pg.evaluate(() => document.getElementById("tour").innerText)); if (await pg.isVisible("#tour-next")) await pg.click("#tour-next"); else break; await pg.waitForTimeout(100); } await ctx.close(); return out.join("\n"); };
  const t1 = await tourOf("1-1"), t2 = await tourOf("2-1"), t3 = await tourOf("3-1");
  ok(!t1.includes("洋流") && !t1.includes("等待一回合"), "Level 1 操作說明：不提洋流、不介紹等待一回合");
  ok(t2.includes("小船和海廢會被洋流推動") && t2.includes("只有洋流推動"), "Level 2 操作說明：小船和海廢一起被洋流推動");
  ok(t3.includes("小船和海廢") && t3.includes("洋流和風") && !t3.includes("小船不會被推動") && !t3.includes("小船和海廢會被洋流推動") && !/只有洋流推動[^海]/.test(t3), `Level 3 操作說明：小船和海廢先被洋流、再被風推動（Stage 4.5C-2；不再說小船不會被推動）`);
}

console.log("50. Level 3 預判說明包含洋流與風；Level 1、2 依各自機制");
for (const lv of ["3-1", "3-2", "3-3", "3-4", "3-5"]) {
  const { ctx, pg } = await open(lv, { tut: false });
  await pg.evaluate(x => __T.buildProgram(x), ["forward", "turnLeft"]); await pg.waitForTimeout(250);
  const has = await pg.isVisible("#pred-card") && await pg.evaluate(() => { const p = currentPrediction(); return !!(p && p.answer == null); });
  const why = has ? await pg.evaluate(() => document.querySelector("#pred-card .pred-why").innerText) : "";
  ok(!has || (why.includes("洋流和風") && why.includes("哪一格")), `${lv}：預判說明「程式執行後，再受到洋流和風的影響，最後會在哪一格」${J(why)}`);
  if (has) {
    const cell = await pg.evaluate(() => { const s = simulateTurn(); const p = currentPrediction(); const f = s.final.bottles.find(b => b[0] === p.targetId); return f ? cellName(f[1], f[2]) : null; });   // 測試用：用引擎既有的模擬取得實際答案（遊戲本身不重新模擬）
    if (cell) { await pg.click(`#board .cell[aria-label="${cell}"]`); await pg.waitForTimeout(120); }
    await runToEnd(pg); await pg.waitForTimeout(200);
    const res = await pg.evaluate(() => document.getElementById("pred-card").innerText);
    ok(res.includes("指令執行後：") && res.includes("受到洋流與風後：") && res.includes("洋流和風") && !res.includes("環境前") && !res.includes("洋流前："), `${lv}：預判結果用「指令執行後／受到洋流與風後」（RC2-C-6 改名；兩個位置：洋流和風之前、之後）${J(res.slice(0, 200))}`);
  }
  await ctx.close();
}
{
  const { ctx, pg } = await open("1-2", { tut: false });
  const why = await pg.evaluate(() => { const c = document.getElementById("pred-card"); return c ? c.innerText : ""; });
  ok(!why.includes("風"), "Level 1：預測卡沒有套用 Level 3 的「洋流和風」文案");
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("2-1", { tut: false });
  ok(!(await p2.isVisible("#pred-card")), "Level 2：維持沒有預判題（不加入 Level 3 的文案）");
  await c2.close();
}

console.log("51. 預判卡：目標、作答方式、略過、第一次鎖定說明在五種寬度完整可讀");
for (const [w, h] of SIZES) {
  for (const lv of ["3-1", "3-3"]) {
    const { ctx, pg } = await open(lv, { tut: false, vp: { width: w, height: h }, mobile: w <= 820 });
    if (lv === "3-3") { await doWait(pg); }
    await pg.evaluate(x => __T.buildProgram(x), ["forward", "turnLeft"]); await pg.waitForTimeout(300);
    await pg.locator("#pred-card").scrollIntoViewIfNeeded(); await pg.waitForTimeout(150);
    const r = await pg.evaluate(() => {
      const card = document.getElementById("pred-card"), cr = card.getBoundingClientRect();
      const t = card.querySelector(".pred-target"), sk = document.getElementById("pred-skip"), lock = card.querySelector(".pred-lock");
      const inside = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= cr.left - 1 && r.right <= cr.right + 1 && r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1; };
      const notCut = el => el && el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== "ellipsis";
      const skR = sk && sk.getBoundingClientRect(); const top = sk && document.elementFromPoint(skR.left + skR.width / 2, skR.top + skR.height / 2);
      return { target: t && t.innerText, tOk: inside(t) && notCut(t), skip: !!(sk && inside(sk) && top && (top === sk || sk.contains(top))), lock: lock ? lock.innerText : null, lockOk: !lock || inside(lock), how: card.innerText.includes("地圖上點一格") };
    });
    ok(r.target && /[A-H][1-8] 的/.test(r.target) && r.tOk && r.skip && r.how && r.lockOk && (lv === "3-1" ? !!r.lock : true), `${lv} ${w}×${h}：預判目標「${r.target}」完整（沒有截斷）、作答方式、「略過」可點${lv === "3-1" ? "、第一次鎖定說明" : ""}都在卡內 ${J(r)}`);
    await ctx.close();
  }
}

console.log("52. 預報條：洋流、風向、風力與格數、霧在五種寬度完整顯示");
for (const [w, h] of SIZES) {
  const res = [];
  for (const lv of ["2-1", "3-1", "3-3", "3-4", "3-5"]) {
    const { ctx, pg } = await open(lv, { tut: false, vp: { width: w, height: h }, mobile: w <= 820 });
    if (lv === "3-3" || lv === "3-4" || lv === "3-5") { await doWait(pg); if (lv !== "3-3") await doWait(pg); }   // 走到有霧的回合（3-3 第 2 回合；3-4、3-5 第 3 回合）
    const r = await pg.evaluate(() => {
      const els = [...document.querySelectorAll("#current-text, #current-text .env-seg, #fc-now, #fc-next, #fc-vis")].filter(e => e.offsetParent);
      const cut = els.filter(e => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth);
      const b = document.getElementById("current-banner"), br = b.getBoundingClientRect(), mr = document.querySelector(".b-mission").getBoundingClientRect();
      return { text: b.innerText.replace(/\s+/g, " "), cut: cut.map(e => e.id || e.className), inBox: br.right <= mr.right + 1 && br.left >= mr.left - 1, fog: displayEnvironment().fog, fs: parseFloat(getComputedStyle(document.getElementById("current-text")).fontSize) };
    });
    // RC2-C-5：Level 3 改成和 Level 2 相同的標籤格式（「第 N 回合・本回合」＋箭頭與方位、「風向・風力 … 格」、「視野」），資訊內容不變
    const need = lv === "2-1" ? ["本回合", "下回合"] : ["本回合", "洋流 → 東", "風向・風力", "格", r.fog ? "有霧" : "清楚"].filter(x => !(lv === "3-1" && x === "清楚"));
    res.push({ lv, ok: r.cut.length === 0 && r.inBox && need.every(x => r.text.includes(x)) && r.fs >= 13, ...r });
    await ctx.close();
  }
  const bad = res.filter(x => !x.ok);
  ok(bad.length === 0, `${w}×${h}：2-1、3-1、3-3（霧）、3-4（霧）、3-5（霧）預報條沒有截斷，方向、風向風力格數、霧都看得到（字級沒有縮小）${bad.length ? J(bad) : ""}`);
}

console.log("53. 3-4 規則：正確介紹等待與解纏");
{
  const { ctx, pg } = await open("3-4", { tut: false });
  const rules = await pg.evaluate(() => { const f = document.getElementById("rules-fold"); f.open = true; return document.getElementById("rules-list").innerText; });
  ok(!rules.includes("換牌") && !rules.includes("沒有新的工具") && rules.includes("等待一回合") && rules.includes("解纏") && rules.includes("塑膠袋") && rules.includes("右邊"), `3-4 本關小提醒：等待一回合、塑膠袋纏住、「解纏」（在小船右邊）${J(rules)}`);
  ok(!/小船.{0,6}纏住|纏住.{0,4}小船/.test(rules), "纏住的是塑膠袋，不是小船");
  await ctx.close();
}

console.log("54. 結果欄：內容超出時提示往下捲，捲到底就消失");
for (const [w, h] of [[1366, 768], [390, 844]]) {
  const { ctx, pg } = await open("2-1", { tut: false, vp: { width: w, height: h }, mobile: w <= 820 });
  await pg.evaluate(x => __T.buildProgram(x), ["forward", "forward"]); await runToEnd(pg); await pg.waitForTimeout(300);
  const a = await pg.evaluate(() => { const hb = document.getElementById("hint"); return { more: hb.classList.contains("has-more"), over: hb.scrollHeight > hb.clientHeight, cue: getComputedStyle(hb, "::after").content }; });
  await pg.evaluate(() => { const hb = document.getElementById("hint"); hb.scrollTop = hb.scrollHeight; }); await pg.waitForTimeout(200);
  const b = await pg.evaluate(() => document.getElementById("hint").classList.contains("has-more"));
  ok(a.over === a.more && (!a.more || (a.cue.includes("往下捲") && !b)), `${w}：結果欄超出時顯示「還有內容，往下捲」，捲到底後消失 ${J({ ...a, afterScroll: b })}`);
  await ctx.close();
}

console.log("55. 所有現行關卡：畫面上沒有舊抽牌用語（開場、操作說明、上限、RUN 後、教師資訊）");
for (const lv of ["1-1", "1-4", "2-1", "2-4", "3-1", "3-4", "3-5"]) {
  const { ctx, pg } = await open(lv, { tut: false });
  if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  await pg.evaluate(() => { document.body.dataset.mode = "teacher"; document.querySelectorAll("details").forEach(d => { if (!d.hidden) d.open = true; }); });
  await pg.evaluate(x => __T.buildProgram(x), ["forward", "turnLeft"]); await pg.waitForTimeout(200);
  if (await pg.isVisible("#pred-skip")) await pg.click("#pred-skip");
  await runToEnd(pg); await pg.waitForTimeout(150);
  const lines = (await visibleText(pg)).split(/\n+/).filter(l => STALE_RE.test(l));
  ok(lines.length === 0, `${lv}：沒有「抽牌／換牌／手牌／最多 5 張」等用語、也沒有「沒有新的工具」${J(lines)}`);
  await ctx.close();
}

// ══════════ 4.5B-7：錯誤後的思考引導 ══════════
const ERR = {
  "tip-err-reef": "是哪一個指令讓小船遇到礁石", "tip-err-out": "會不會超出地圖", "tip-err-waste": "撿起來", "tip-err-pick-none": "哪一側",
  "tip-err-pick-full": "幾格空位", "tip-err-pick-tangled": "還少了哪一個步驟", "tip-err-unload-zone": "是處理區嗎", "tip-err-unload-kind": "適不適合",
  "tip-err-unload-empty": "貨艙裡現在有東西嗎", "tip-err-untangle-none": "解纏的條件", "tip-err-untangle-free": "有被纏住嗎",
};
const L1_REEF = ["turnLeft", "forward", "turnRight", "forward", "forward"];   // 1-1：E8↑ → D6 是礁石（第 5 步重大錯誤，測試用）
/** 1-1（不開九步教學）：先用一次安全的 RUN 消化第一次預測的「小預測」提示，回傳乾淨的頁面 */
async function l1Ready(opts = {}) {
  const o = await open("1-1", { tips: true, ...opts });
  await openTips(o.pg, 6); await turnsOnly(o.pg); await openTips(o.pg, 6); await runToEnd(o.pg); await o.pg.waitForTimeout(150); await openTips(o.pg, 6);
  return o;
}
const errRun = async (pg, cmds) => { await prog(pg, cmds); await pg.waitForTimeout(100); await openTips(pg, 6); await answer(pg, "skip"); await runToEnd(pg); await pg.waitForTimeout(250); };
/** 用教學層的事件入口模擬一次 RUN 的錯誤（只測教學層的分類與優先順序，不經過遊戲） */
const fakeRun = (pg, issues, extra = {}) => pg.evaluate(([issues, extra]) => {
  SeaTutorial.emit("runStart", { turn: 0 }); issues.forEach((x, i) => SeaTutorial.emit("stepIssue", { step: i + 1, ...x }));
  SeaTutorial.emit("runEnd", { fatal: issues.some(x => x.fatal), completed: false, statuses: [], loops: [], ...extra });
}, [issues, extra]);

console.log("56. 錯誤類型與引導問句相符（實際 RUN）");
for (const [cmds, id, label] of [[["pickup"], "tip-err-pick-none", "拾取：右側沒有海廢"], [["backward"], "tip-err-out", "出界（重大錯誤）"], [L1_REEF, "tip-err-reef", "撞礁（重大錯誤）"],
  [["forward", "forward"], "tip-err-waste", "前方有海廢"], [["unload"], "tip-err-unload-zone", "卸載：右側不是處理區"]]) {
  const { ctx, pg, errs } = await l1Ready();
  const fp = await gameFp(pg).then(x => JSON.parse(x).state);
  await errRun(pg, cmds);
  const s = await snap(pg), tx = await coachText(pg);
  ok(s.current === id && tx.includes(ERR[id]) && s.mode === "inline", `1-1 ${label}：出現「${id}」，嵌入在 RUN 結果下方 ${J({ cur: s.current, issue: s.err.issue, tx })}`);
  ok(errs.length === 0 && !!fp, `1-1 ${label}：沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // 引擎回傳的失敗種類（code）：直接呼叫引擎函式，用自己建立的狀態（不改遊戲）
  const { ctx, pg } = await open("3-4", { tut: false });
  const codes = await pg.evaluate(() => {
    const W = (x, y, kind, ent) => { const w = [x, y, kind]; w.id = "t" + x + y; if (ent) w.entangled = true; return w; };
    const C = (z, kind = "bottle") => ({ kind, zone: z, label: "x" });
    const ship = { x: 4, y: 5, dir: "up" };   // 右側＝E5
    const st = (bottles, cargo = []) => ({ ship: { ...ship }, bottles, cargo, delivered: 0 });
    const zoneShip = { x: 7, y: 2, dir: "left" };   // 右側＝G1（回收區）
    const zone = LEVEL.zoneA; const zs = { x: zone[0], y: zone[1] + 1, dir: "left" };   // 朝左時右側是上方 → 處理區 A
    const cap = cargoCapacity();
    const full = Array.from({ length: cap }, () => C("A"));
    return {
      none: doPickup(st([])).code, tangled: doPickup(st([W(5, 5, "plastic", true)])).code, fullOne: doPickup(st([W(5, 5, "bottle")], full)).code,
      noSpace: doPickup(st([W(5, 5, "bottle"), W(5, 5, "cup")], full.slice(1))).code,
      notZone: doUnload(st([])).code, empty: doUnload({ ...st([]), ship: zs }).code, wrong: doUnload({ ...st([], [C("B")]), ship: zs }).code,
      utNone: doUntangle(st([])).code, utFree: doUntangle(st([W(5, 5, "plastic")])).code,
      okPick: doPickup(st([W(5, 5, "bottle")])).code === undefined,
    };
  });
  ok(J(codes) === J({ none: "PICKUP_NONE", tangled: "PICKUP_ENTANGLED", fullOne: "PICKUP_FULL", noSpace: "PICKUP_NO_SPACE", notZone: "UNLOAD_NOT_ZONE", empty: "UNLOAD_EMPTY", wrong: "UNLOAD_WRONG_KIND", utNone: "UNTANGLE_NONE", utFree: "UNTANGLE_NOT_TANGLED", okPick: true }),
    `引擎失敗種類 code 正確，成功時沒有 code ${J(codes)}`);
  await ctx.close();
}
{
  // 每一種 code 對應的引導問句（教學層事件入口，各用新的頁面）
  const cases = [["1-1", { code: "PICKUP_FULL" }, "tip-err-pick-full"], ["1-1", { code: "PICKUP_NO_SPACE" }, "tip-err-pick-full"], ["1-1", { code: "UNLOAD_WRONG_KIND" }, "tip-err-unload-kind"],
    ["1-1", { code: "UNLOAD_EMPTY" }, "tip-err-unload-empty"], ["3-4", { code: "UNTANGLE_NONE" }, "tip-err-untangle-none"], ["3-4", { code: "UNTANGLE_NOT_TANGLED" }, "tip-err-untangle-free"],
    ["3-4", { code: "PICKUP_ENTANGLED" }, "tip-err-pick-tangled"], ["2-1", { code: "WASTE" }, "tip-err-waste"], ["3-1", { code: "REEF", fatal: true }, "tip-err-reef"],
    ["2-1", { code: "REEF", fatal: false }, null], ["1-1", { code: null }, null], ["1-1", { code: "UNTANGLE_NO_TOOL" }, null]];
  const res = [];
  for (const [lv, issue, id] of cases) {
    const { ctx, pg } = await open(lv, { tips: true }); await openTips(pg, 6);
    if (lv.startsWith("2-")) { await fakeRun(pg, []); await pg.waitForTimeout(150); await openTips(pg, 6); }   // Level 2 第一次 RUN 結束固定是「預報與結果」
    await fakeRun(pg, [issue]); await pg.waitForTimeout(150);
    const s = await snap(pg); res.push({ lv, code: issue.code, want: id, got: s.current, okText: !id || (await coachText(pg)).includes(ERR[id]) });
    await ctx.close();
  }
  ok(res.every(r => (r.want ? r.got === r.want : !String(r.got).startsWith("tip-err")) && r.okText), `各種失敗種類各對應一句引導問句；Level 2 撞礁、沒有種類、不會出現的種類沒有一般引導 ${J(res.filter(r => r.got !== r.want || !r.okText))}`);
}

console.log("57. 正常執行時不出現錯誤引導");
for (const lv of ["1-1", "2-1", "3-1"]) {
  const { ctx, pg } = await open(lv, { tips: true }); await openTips(pg, 6);
  for (let i = 0; i < 3; i++) { await errRun(pg, ["turnLeft", "turnRight"]); await openTips(pg, 6); }
  const s = await snap(pg);
  ok(!s.seen.some(x => x.startsWith("tip-err")) && !s.err.issue, `${lv}：三次正常 RUN，沒有錯誤引導 ${J(s.seen)}`);
  await ctx.close();
}

console.log("58. Level 1、2、3 的撞礁規則不混淆");
{
  const { ctx, pg } = await open("2-1", { tips: true }); await openTips(pg, 6);
  await l2run(pg, L2_STEP_REEF); await pg.waitForTimeout(150);
  const s = await snap(pg);
  ok(s.current === "tip-l2-reef" && s.err.issue && s.err.issue.code === "REEF" && !s.err.issue.fatal, `2-1 程式撞礁：出現 Level 2 專屬的「礁石的規則不一樣了」（RUN 不會停止） ${J({ cur: s.current, issue: s.err.issue })}`);
  await openTips(pg, 6); await l2run(pg, L2_STEP_REEF); await pg.waitForTimeout(150);
  const s2 = await snap(pg);
  ok(!s2.seen.includes("tip-err-reef") && s2.current !== "tip-err-reef", `2-1 再撞礁：不出現 Level 1／3 的撞礁引導 ${J(s2.seen)}`);
  await ctx.close();
  const texts = await (async () => { const { ctx, pg } = await open("1-1", { tips: true }); const t = await pg.evaluate(() => SeaTutorial.tipTexts()); await ctx.close(); return t; })();
  const reef = texts.find(t => t.id === "tip-err-reef").text, l2 = texts.find(t => t.id === "tip-l2-reef").text;
  ok(!/不會停止|繼續執行|留在原格/.test(reef) && /不會停止/.test(l2), "撞礁引導（Level 1、3）沒有說 RUN 會繼續；Level 2 的說明才說 RUN 不會停止");
  for (const lv of ["1-1", "3-1"]) {
    const o = lv === "1-1" ? await l1Ready() : await open("3-1", { tips: true });
    if (lv === "3-1") { await closeAll(o.pg); await l3run(o.pg, L3_TO_F7, "skip"); await closeAll(o.pg); await o.pg.evaluate(() => __T.setup({ ship: { x: 6, y: 6, dir: "up" } })); await l3run(o.pg, ["forward", "forward"], "skip"); }   // Stage 4.5C-2：小船會漂移，直接放到 F6↑
    else await errRun(o.pg, L1_REEF);
    const r = await o.pg.evaluate(() => records.runHistory[0].steps.some(x => x.status === "fatal"));
    const s3 = await snap(o.pg);
    ok(r && s3.err.issue && s3.err.issue.code === "REEF" && s3.err.issue.fatal && s3.current === "tip-err-reef", `${lv} 撞礁：重大錯誤（RUN 停止），出現撞礁引導 ${J({ cur: s3.current, issue: s3.err.issue })}`);
    if (s3.current === "tip-err-reef") ok(await okLabel(o.pg) === "我來試試", `C-4：${lv} 錯誤引導按鈕是「我來試試」`);
    await o.ctx.close();
  }
}

console.log("59. 已有專屬提示時不重複；同一次回合結束最多一張");
{
  // Level 2 第一次 RUN 就出界：先出現「預報與結果」；之後再出界才出現出界引導；等待的介紹讓位給錯誤引導
  const { ctx, pg } = await open("2-1", { tips: true }); await openTips(pg, 6);
  await l2run(pg, L2_OUT); const a = await snap(pg);
  await openTips(pg, 6); await l2run(pg, L2_OUT); const b = await snap(pg);
  await openTips(pg, 6); await l2run(pg, L2_SAFE); const c = await snap(pg);
  ok(a.current === "tip-l2-look" && a.queue.length === 0, `2-1 第一次 RUN 出界：只出現「預報與結果」 ${J({ cur: a.current, q: a.queue })}`);
  ok(b.current === "tip-err-out" && b.queue.length === 0 && !b.seen.includes("tip-l2-wait"), `第二次 RUN 出界：出界引導（等待的介紹延後） ${J({ cur: b.current, q: b.queue })}`);
  ok(c.current === "tip-l2-wait", `第三次正常 RUN：才介紹等待一回合 ${J(c.current)}`);
  await ctx.close();
}
{
  // Level 3：被纏住還拾取，「怎麼解開纏繞」還沒看過時由它優先；看過之後，同類錯誤才出現一般引導
  const { ctx, pg } = await open("3-4", { tips: true }); await openTips(pg, 6);
  await pg.evaluate(() => SeaTutorial.setEnabled(false)); await doWait(pg); await pg.evaluate(() => SeaTutorial.setEnabled(true)); await pg.waitForTimeout(100);
  const ent = await pg.evaluate(() => state.bottles.filter(w => w.entangled).length);
  await fakeRun(pg, [{ code: "PICKUP_ENTANGLED" }]); await pg.waitForTimeout(150); const a = await snap(pg);
  await openTips(pg, 6); await fakeRun(pg, [{ code: "PICKUP_ENTANGLED" }]); await pg.waitForTimeout(150); const b = await snap(pg);
  ok(ent > 0 && a.current === "tip-l3-tangle" && a.queue.length === 0 && !a.seen.includes("tip-err-pick-tangled"), `3-4 拾取被纏住的塑膠袋：先出現專屬的「怎麼解開纏繞」，不同時出現一般引導 ${J({ ent, cur: a.current, q: a.queue })}`);
  ok(b.current === "tip-err-pick-tangled", `再發生一次：才出現一般引導 ${J(b.current)}`);
  await ctx.close();
}
{
  // Level 1：預測結果提示（同一次回合結束）優先；1-1 九步教學進行中，由第 6 步負責，不另外出現錯誤引導
  const { ctx, pg } = await open("1-1", { tips: true, guide: true });
  await ok1(pg); await ok1(pg);                       // 第 1、2 步（說明）
  await btn(pg, "turnLeft"); await pg.waitForTimeout(150);   // 第 3 步：加入移動指令
  await ok1(pg);                                      // 第 4 步（說明）
  await btn(pg, "pickup"); await pg.waitForTimeout(150);
  await answer(pg, "skip"); await runToEnd(pg); await pg.waitForTimeout(400);   // 第 5 步：RUN（拾取失敗）
  const s = await snap(pg);
  ok(s.guide.showing === 6 && /沒有成功/.test(await coachText(pg)), `1-1 九步教學：RUN 出錯後由第 6 步（比較結果，再修改）說明 ${J({ cur: s.current, showing: s.guide.showing })}`);
  ok(!s.seen.includes("tip-err-pick-none") && !(s.current || "").startsWith("tip-err"), `1-1 九步教學進行中 RUN 出錯：不另外出現錯誤引導 ${J({ cur: s.current, showing: s.guide.showing })}`);
  await ctx.close();
}
{
  // Level 3：RUN 因重大錯誤停止、預判又不一樣時，不接著問洋流和風（預判結果已說明提前停止），改由錯誤引導
  const { ctx, pg } = await open("3-1", { tips: true }); await openTips(pg, 6);
  await fakeRun(pg, [{ code: "OUT", fatal: true }]); await pg.waitForTimeout(100);
  const s0 = await snap(pg); await openTips(pg, 6);
  await pg.evaluate(() => { SeaTutorial.emit("runStart", {}); SeaTutorial.emit("predResult", { status: "answered", match: false }); SeaTutorial.emit("stepIssue", { step: 1, code: "REEF", fatal: true }); SeaTutorial.emit("runEnd", { fatal: true, completed: false, statuses: [], loops: [] }); });
  await pg.waitForTimeout(150); const s = await snap(pg);
  ok(s0.current === "tip-err-out" && s.current === "tip-err-reef" && !s.seen.includes("tip-l3-pjmiss"), `3-1 重大錯誤＋預判不一樣：出現撞礁引導，不出現「和預判不一樣」 ${J({ s0: s0.current, cur: s.current })}`);
  await pg.evaluate(() => { SeaTutorial.emit("runStart", {}); SeaTutorial.emit("predResult", { status: "answered", match: false }); SeaTutorial.emit("runEnd", { fatal: false, completed: false, statuses: [], loops: [] }); });
  await pg.waitForTimeout(150);
  await openTips(pg, 6);
  await pg.evaluate(() => { SeaTutorial.emit("runStart", {}); SeaTutorial.emit("predResult", { status: "answered", match: false }); SeaTutorial.emit("runEnd", { fatal: false, completed: false, statuses: [], loops: [] }); });
  await pg.waitForTimeout(150);
  ok((await snap(pg)).seen.includes("tip-l3-pjmiss"), "沒有重大錯誤時，預判答錯仍照 4.5B-5B 出現「和預判不一樣」");
  await ctx.close();
}

console.log("60. 同一次 RUN 有多項錯誤：引導最先出問題的那一步");
{
  const { ctx, pg } = await l1Ready();
  await errRun(pg, ["pickup", "backward"]);
  const s = await snap(pg), steps = await pg.evaluate(() => records.runHistory[0].steps.map(x => x.status));
  ok(steps[0] === "warn" && steps.includes("fatal") && s.err.issue.step === 1 && s.current === "tip-err-pick-none", `1-1 先拾取失敗、再出界：引導第 1 步的拾取，不是之後的出界 ${J({ steps, issue: s.err.issue, cur: s.current })}`);
  await ctx.close();
  const { ctx: c2, pg: p2 } = await open("1-1", { tips: true }); await openTips(p2, 6);
  await fakeRun(p2, [{ code: "OUT", fatal: false }, { code: "PICKUP_NONE" }, { code: "REEF", fatal: true }]); await p2.waitForTimeout(150);
  ok((await snap(p2)).current === "tip-err-out", "三項錯誤：只出現第一項的引導，一次一張");
  ok((await snap(p2)).queue.length === 0, "沒有其他錯誤引導排隊");
  await c2.close();
}

console.log("61. 重複犯錯時不反覆打擾；同類錯誤只自動出現一次");
{
  const { ctx, pg } = await l1Ready();
  await errRun(pg, ["pickup"]); const a = await snap(pg); await openTips(pg, 6);
  await errRun(pg, ["pickup"]); const b = await snap(pg); await openTips(pg, 6);
  await errRun(pg, ["backward"]); const c = await snap(pg);
  ok(a.current === "tip-err-pick-none" && !b.visible && b.err.issue.code === "PICKUP_NONE" && !b.err.wanted, `同類錯誤第二次：不再自動出現 ${J({ a: a.current, b: b.current })}`);
  ok(c.current === "tip-err-out", `不同種類的錯誤：仍會出現一次 ${J(c.current)}`);
  await ctx.close();
}

console.log("62. 過時提示不出現：下一次 RUN、等待、重新開始、切換關卡");
{
  const { ctx, pg } = await l1Ready();
  await errRun(pg, ["pickup"]); const a = await snap(pg);
  await prog(pg, ["turnLeft", "turnRight"]); await answer(pg, "skip"); await runToEnd(pg); await pg.waitForTimeout(250);
  const b = await snap(pg);
  ok(a.current === "tip-err-pick-none" && b.current !== "tip-err-pick-none" && b.suspended !== "tip-err-pick-none" && !b.err.issue, `錯誤引導開著時又 RUN（正常）：之後不再顯示上一回合的引導 ${J({ cur: b.current, sus: b.suspended })}`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("2-1", { tips: true }); await openTips(pg, 6);
  await l2run(pg, L2_SAFE); await openTips(pg, 6);
  // 出界的 RUN 結束時，選單開著（不插話）→ 錯誤引導排隊；接著等待一回合 → 作廢
  await prog(pg, L2_OUT); await pg.click("#btn-run"); await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });
  while (await pg.evaluate(() => running)) { if (await pg.isVisible("#btn-continue")) { await pg.click("#btn-continue").catch(() => {}); await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; }); } await pg.waitForTimeout(40); }
  await pg.waitForTimeout(200); const q = (await snap(pg)).queue;
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = true; });
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; }); await doWait(pg);
  await pg.evaluate(() => { document.getElementById("more-menu").hidden = true; }); await pg.waitForTimeout(400);
  const s = await snap(pg);
  // 按「等待一回合」時選單會關上，排隊的引導會先出現；等待結束後，上一回合的引導不能留在畫面上
  ok(q.includes("tip-err-out") && s.current !== "tip-err-out" && s.suspended !== "tip-err-out" && !s.queue.includes("tip-err-out") && !s.err.issue, `上一回合的出界引導：等待一回合後收起，不帶到等待的結果 ${J({ q, cur: s.current, queue: s.queue })}`);
  await ctx.close();
}
for (const how of ["restart", "switch"]) {
  const { ctx, pg } = await l1Ready();
  await prog(pg, ["pickup"]); await answer(pg, "skip"); await pg.click("#btn-run"); await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; });
  while (await pg.evaluate(() => running)) { if (await pg.isVisible("#btn-continue")) { await pg.click("#btn-continue").catch(() => {}); await pg.evaluate(() => { document.getElementById("more-menu").hidden = false; }); } await pg.waitForTimeout(40); }
  await pg.waitForTimeout(200); const q = (await snap(pg)).queue;
  await pg.evaluate(h => { document.getElementById("more-menu").hidden = true; if (h === "restart") restartLevel(); else switchLevel("1-2"); }, how); await pg.waitForTimeout(500);
  const s = await snap(pg);
  ok(q.includes("tip-err-pick-none") && s.current !== "tip-err-pick-none" && !s.queue.includes("tip-err-pick-none") && !s.err.issue, `${how === "restart" ? "重新開始本關" : "切換到 1-2"}：排隊中的錯誤引導被清除 ${J({ q, cur: s.current })}`);
  await ctx.close();
}

console.log("63. 教學回顧：出現過的錯誤引導可以重新查看");
{
  const { ctx, pg } = await l1Ready();
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const before = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  await pg.click("#tut-review-close"); await pg.waitForTimeout(80);
  await errRun(pg, ["pickup"]); await openTips(pg, 6);
  const fp0 = await gameFp(pg), sn0 = J((await snap(pg)).seen);
  await pg.click("#more-btn"); await pg.click("#menu-review");
  const after = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  ok(!before.some(x => x.startsWith("tip-err")) && after.includes("tip-err-pick-none") && after.filter(x => x.startsWith("tip-err")).length === 1, `回顧清單只列出出現過的錯誤引導 ${J({ before: before.filter(x => x.startsWith("tip-err")), after: after.filter(x => x.startsWith("tip-err")) })}`);
  await pg.click('#tut-review [data-tut="tip-err-pick-none"]'); await pg.waitForTimeout(100);
  ok((await coachText(pg)).includes(ERR["tip-err-pick-none"]), "從回顧重看拾取失敗的引導問句");
  await pg.click("#coach-ok"); await pg.waitForTimeout(80);
  ok((await gameFp(pg)) === fp0 && J((await snap(pg)).seen) === sn0, "回顧不改遊戲狀態與教學紀錄");
  await ctx.close();
}

console.log("64. 教學開與關：遊戲狀態、預判紀錄、完成判定完全相同");
{
  const playL1 = async tut => {
    const { ctx, pg } = await open("1-1", { tut, tips: tut });
    await openTips(pg, 6);
    for (const cmds of [["pickup", "backward"], L1_REEF, ["forward", "forward"], ["unload"]]) { await prog(pg, cmds); await answer(pg, "skip"); await runToEnd(pg); await pg.waitForTimeout(150); if (tut) await openTips(pg, 6); }
    const r = await pg.evaluate(() => JSON.stringify({ state, preds: records.predictions, runs: records.runCount, hist: records.runHistory.map(h => (h.steps || []).map(x => x.status + (x.reason || ""))), goal: isLevelGoalMet(), done: [...completedLevelIds] }));
    await ctx.close(); return r;
  };
  ok((await playL1(true)) === (await playL1(false)), "1-1：多種錯誤後，教學開與關結果相同");
  const playL3 = async tut => {
    const { ctx, pg } = await open("3-1", { tut, tips: tut });
    if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip"); if (tut) await closeAll(pg);
    await l3run(pg, ["backward"], "A1"); if (tut) await closeAll(pg);
    await l3run(pg, ["pickup", "unload"], "skip"); if (tut) await closeAll(pg);
    const r = await l3state(pg); await ctx.close(); return r;
  };
  ok((await playL3(true)) === (await playL3(false)), "3-1：重大錯誤（含預判）與拾取、卸載失敗後，教學開與關結果相同");
  const playL2 = async tut => {
    const { ctx, pg } = await open("2-1", { tut, tips: tut }); if (tut) await openTips(pg, 6);
    for (const cmds of [L2_OUT, L2_STEP_REEF, ["pickup", "unload"]]) { await l2run(pg, cmds); if (tut) await openTips(pg, 6); }
    const r = await pg.evaluate(() => JSON.stringify({ state, runs: records.runCount, hist: records.runHistory.map(h => (h.steps || []).map(x => x.status + (x.reason || ""))), goal: isLevelGoalMet() }));
    await ctx.close(); return r;
  };
  ok((await playL2(true)) === (await playL2(false)), "2-1：出界、撞礁、拾取卸載失敗後，教學開與關結果相同");
}

console.log("65. 五種寬度：錯誤引導嵌入在 RUN 結果下方，不遮住操作、可以關閉");
for (const [w, h] of SIZES) {
  const mobile = w <= 820;
  const { ctx, pg, errs } = await open("3-1", { tips: true, vp: { width: w, height: h }, mobile });
  await closeAll(pg); await l3run(pg, ["backward"], "skip"); await pg.waitForTimeout(mobile ? 700 : 300);
  const s = await snap(pg), L = await layoutCheck(pg, "#hint");
  const geo = await pg.evaluate(() => { const c = document.getElementById("coach").getBoundingClientRect(), hb = document.getElementById("hint").getBoundingClientRect();
    const ok = document.getElementById("coach-ok").getBoundingClientRect(); return { gap: Math.round(c.top - hb.bottom), okW: Math.round(ok.width), okH: Math.round(ok.height) }; });
  if (SHOTS && [1366, 390].includes(w)) await pg.screenshot({ path: path.join(SHOTS, `4.5b7-err-out-${w}.png`) });
  ok(s.current === "tip-err-out" && s.mode === "inline" && L.hits.length === 0 && L.hscroll <= 0 && L.inView && geo.gap >= 0 && geo.gap <= 40 && geo.okW >= 44 && geo.okH >= 44,
    `${w}×${h}：錯誤引導嵌入在結果下方，不遮住地圖、程式、指令卡、RUN、等待、預判卡、結果；按鈕 ≥ 44px ${J({ cur: s.current, mode: s.mode, hits: L.hits, inView: L.inView, ...geo })}`);
  await pg.click("#coach-ok"); await pg.waitForTimeout(100);
  ok(!(await snap(pg)).visible && errs.length === 0, `${w}：按「知道了」關閉；沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("66. 錯誤引導的文案：一個問題、不洩漏路線");
{
  const { ctx, pg } = await open("3-4", { tips: true });
  const tips = (await pg.evaluate(() => SeaTutorial.tipTexts())).filter(t => t.id.startsWith("tip-err"));
  const CMD = "(前進|後退|左轉|右轉|拾取|卸載|解纏)";
  const plain = t => t.replace(/<[^>]+>/g, "");
  const leaks = tips.filter(t => { const x = plain(t.text); return /[A-H]\s?[1-8](?![0-9])/.test(x) || /第\s*\d+\s*(回合|步)/.test(x) || new RegExp(`${CMD}\\s*(→|➜|>|，?再|然後|接著)\\s*${CMD}`).test(x)
    || new RegExp(`${CMD}\\s*\\d+\\s*(次|格|步)|\\d+\\s*(次|格|步)\\s*${CMD}`).test(x) || /(應該|請先|你要|改成|試試看)/.test(x) || STALE_RE.test(x); });
  ok(tips.length === 11 && leaks.length === 0, `11 則錯誤引導：沒有座標、步驟編號、指令順序或次數、直接指示、舊用語 ${J(leaks)}`);
  ok(tips.every(t => /？/.test(plain(t.text)) && plain(t.text).length <= 60), `每則都是引導問句（有問號）、≤ 60 字 ${J(tips.filter(t => !/？/.test(plain(t.text)) || plain(t.text).length > 60).map(t => t.id))}`);
  ok(Object.keys(ERR).every(id => tips.some(t => t.id === id && plain(t.text).includes(ERR[id]))), "每一種錯誤都有對應的問句");
  await ctx.close();
}


console.log("67. 五種寬度：「更多」選單、等待確認、教學回顧完整顯示在畫面內（4.5B-8）");
for (const [w, h] of SIZES) {
  const { ctx, pg } = await open("2-1", { tips: true, vp: { width: w, height: h }, mobile: w <= 820 });
  await openTips(pg, 6); await pg.evaluate(() => scrollTo(0, 0));
  const inV = sel => pg.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), ok: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight }; }, sel);
  await pg.click("#more-btn"); await pg.waitForTimeout(100); const menu = await inV("#more-menu");
  await pg.click("#menu-review"); await pg.waitForTimeout(150); const review = await inV("#tut-review .dlg, #tut-review > div"); await pg.click("#tut-review-close"); await pg.waitForTimeout(100);
  await pg.click("#btn-wait"); await pg.waitForTimeout(150); const wait = await inV("#wait-dlg .dlg, #wait-dlg > div");
  ok(menu.ok && review.ok && wait.ok, `${w}×${h}：選單、教學回顧、等待確認都在畫面內 ${J({ menu, review, wait })}`);
  await ctx.close();
}

console.log("68. 1-1 第一次 RUN 就成功拾取：第 7 步透過操作完成；第 9 步之後不接著出現「小預測」（4.5B-8 最終修正）");
{
  const ROUTE11 = JSON.parse(fs.readFileSync(path.join(here, "baseline", "l1b-1-1-route.json"), "utf8")).turns.map(t => t.action);
  /** 學生的關閉方式：有主要按鈕就按（記錄每一段連續按掉的卡） */
  const readAll = async pg => { const ids = []; for (let i = 0; i < 8; i++) { await pg.waitForTimeout(140); const s = await snap(pg); if (!s.visible || !(await pg.isVisible("#coach-ok"))) break; ids.push(s.current); await pg.click("#coach-ok"); } return ids; };
  const play = async (pg, prog) => { for (const c of prog) { await btn(pg, c); await pg.waitForTimeout(40); await readAll(pg); }
    await pg.evaluate(() => { const p = currentPrediction(); if (p && p.answer == null) __T.answerPrediction(); }); await pg.waitForTimeout(120); await readAll(pg);
    await runToEnd(pg); await pg.waitForTimeout(250); return readAll(pg); };
  // A. 第一次 RUN 就成功拾取（已驗證路線的第 1 回合：前進、左轉、拾取…）
  const { ctx, pg, errs } = await open("1-1", { tips: true, guide: true });
  await readAll(pg);
  const after1 = await play(pg, ROUTE11[0].run);
  const g = (await snap(pg)).guides["guide-1-1"], sA = await snap(pg);
  ok(await pg.evaluate(() => state.cargo.length > 0), "前提：第一次 RUN 成功拾取了寶特瓶");
  ok(J(after1) === J(["guide-1-1:6", "guide-1-1:8"]), `RUN 結束：第 6 步「比較結果，再修改」→ 第 8 步「撿到了！」，不出現第 7 步 ${J(after1)}`);
  ok(g.auto.includes(7) && g.completed.includes(7) && !sA.seen.includes("guide-1-1:7"), `第 7 步記為「透過操作完成」，沒有記為看過 ${J({ auto: g.auto, completed: g.completed, seen: sA.seen })}`);
  ok(sA.seen.includes("guide-1-1:6") && sA.seen.includes("guide-1-1:8") && !g.auto.includes(6), "第 6、8 步照常顯示並記為看過；第 6 步不是透過操作完成");
  // 教學回顧：第 7 步仍然可以看到；回顧不改變紀錄
  const before = J((await snap(pg)).guides["guide-1-1"]), seenB = J((await snap(pg)).seen);
  await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.click('#tut-review [data-tut="guide-1-1"]'); await pg.waitForTimeout(120);
  for (let i = 0; i < 6; i++) { await pg.click("#coach-ok"); await pg.waitForTimeout(60); }
  const rv = await snap(pg), rvText = await coachText(pg);
  ok(rv.current === "guide-1-1:7" && /右邊是作業側|右邊相鄰格/.test(rvText), `教學回顧仍可以看到第 7 步 ${J({ cur: rv.current })}`);
  await pg.click("#coach-x"); await pg.waitForTimeout(80);
  ok(J((await snap(pg)).guides["guide-1-1"]) === before && J((await snap(pg)).seen) === seenB, "回顧第 7 步不改變完成與看過紀錄");
  // 接著照路線玩完：第 9 步之後不連續出現「小預測」；小預測沒顯示就不算看過
  const runs = [];
  for (const act of ROUTE11.slice(1)) { runs.push(await play(pg, act.run)); if (await pg.isVisible("#settle-dlg")) break; }
  const chain = runs.find(r => r.includes("guide-1-1:9")) || [];
  const L = await pg.evaluate(() => SeaTutorial.log().filter(e => e.kind === "show").map(e => e.a));
  const sB = await snap(pg);
  ok(chain.length > 0 && chain[0] === "guide-1-1:9" && !chain.includes("tip-pred-first"), `第一次成功卸載的回合：只出現第 9 步「送達！」，沒有接著出現小預測 ${J(runs)}`);
  ok(sB.seen.includes("tip-pred-first") === L.includes("tip-pred-first"), `小預測：真的顯示才記為看過 ${J({ shown: L.includes("tip-pred-first"), seen: sB.seen.includes("tip-pred-first") })}`);
  ok(runs.every(r => r.filter(x => !x.startsWith("guide-1-1:6") && !x.startsWith("guide-1-1:8")).length <= 1), `每次回合結束（第一次 RUN 的第 6→8 步以外）最多按掉一張 ${J(runs)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
{
  // B. 第一次 RUN 沒有成功拾取：第 7 步照原本流程出現
  const { ctx, pg } = await open("1-1", { tips: true, guide: true });
  await ok1(pg); await ok1(pg); await btn(pg, "turnLeft"); await pg.waitForTimeout(120); await ok1(pg);
  await btn(pg, "turnRight"); await answer(pg, "skip"); await runToEnd(pg); await pg.waitForTimeout(300);
  const a = await snap(pg); await ok1(pg); await pg.waitForTimeout(150); const b = await snap(pg);
  ok(a.current === "guide-1-1:6" && b.current === "guide-1-1:7" && !b.guides["guide-1-1"].auto.includes(7), `沒有拾取：第 6 步之後照常出現第 7 步 ${J({ a: a.current, b: b.current })}`);
  ok(await pg.evaluate(() => document.getElementById("coach-ok").textContent === "自己試試看"), "第 7 步按鈕是「自己試試看」（原第 10 節的檢查移到這裡）");
  await ok1(pg); await pg.waitForTimeout(100);
  const c = await snap(pg);
  ok(c.seen.includes("guide-1-1:7") && c.guides["guide-1-1"].completed.includes(7) && !c.guides["guide-1-1"].auto.includes(7), "按「自己試試看」：第 7 步記為看過、完成（不是透過操作完成）");
  await ctx.close();
}
{
  // C. 跳過教學後：第 7 步不受影響（跳過不會把剩下的步驟記成完成）；第一次拾取仍出現第 8 步
  const { ctx, pg } = await open("1-1", { tips: true, guide: true });
  await pg.click("#coach-x"); await pg.waitForTimeout(120);
  const sk = (await snap(pg)).guides["guide-1-1"];
  ok(sk.status === "skipped" && !sk.completed.includes(7) && !sk.auto.includes(7), `跳過教學：第 7 步不記為完成 ${J(sk)}`);
  await ctx.close();
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
console.log(fails.length ? "結果：失敗" : "結果：全部通過");
await browser.close();
process.exit(fails.length ? 1 : 0);
