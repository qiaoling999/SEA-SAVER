// Stage 4.5C-1：通關判定、預判額外挑戰、任務進度、結算與繼續清理（真實瀏覽器）
// 預期值依使用者 2026-12-07 的正式規格事先寫好，不需要基準檔。
// 「自然操作」＝真的點指令卡、RUN、等待（路線來自 tests/baseline 已驗證的路線，或頁面內用遊戲自己的模擬找下一步）。
// 「人工測試狀態」＝直接改 state（只用在自然操作做不到或太慢的檢查），每一項都在說明中標示【人工】。
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node completion-check.mjs [--shots 目錄] [--json 結果檔]
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg("--shots", null) ? path.resolve(arg("--shots")) : null;
const JSON_OUT = arg("--json", null);
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0; const notes = {};
const ok = (cond, msg) => { checks++; if (!cond) { fails.push(msg); console.log("  ✗ " + msg); } };
const J = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Stage 4.5C-2：Level 3 路線改由共用模組提供（小船漂移後的新路線；正式基準檔在使用者驗收前仍是舊路線）
import { L3_ROUTES } from "./lib/l3-routes.mjs";
const route = lv => L3_ROUTES[lv].map(r => r.length ? { run: r } : { wait: true });

async function open(level, { vp = { width: 1366, height: 768 }, mobile = false, tutorials = false, unlockAll = true } = {}) {
  const ctx = await browser.newContext({ viewport: vp, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20${tutorials ? ",tutorials:true" : ""}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html"));
  // 一般學生的解鎖：只解鎖到這一關（下一關要靠通關解鎖）；unlockAll 只用在不檢查解鎖的項目
  await pg.evaluate(([l, all]) => { const i = LEVEL_ORDER.indexOf(l); LEVEL_ORDER.forEach((x, k) => { if (all ? k !== i + 1 : k <= i) unlockedLevelIds.add(x); }); enterSelectedLevel(l); }, [level, unlockAll]);
  await sleep(400); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  // 結算視窗打開次數（hidden 屬性從有到沒有）
  await pg.evaluate(() => { window.__settleOpens = 0; const d = document.getElementById("settle-dlg"); new MutationObserver(() => { if (!d.hidden) window.__settleOpens++; }).observe(d, { attributes: true, attributeFilter: ["hidden"] }); });
  return { ctx, pg, errs };
}
async function waitIdle(pg) {
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) { await sleep(30); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  await sleep(120);
}
/** 預判作答：correct／wrong／skip／none（none：不作答，只在沒有第一次預判鎖時可以 RUN） */
async function answer(pg, mode) {
  // RC2-B：預判降頻後，第一次之後要學生自己按「我想預判」；要作答（correct／wrong）的情境就像學生一樣先按它
  if ((mode === "correct" || mode === "wrong") && await pg.isVisible("#pred-optin")) await pg.click("#pred-optin");
  return pg.evaluate(m => {
    const p = currentPrediction(); if (!p || p.answer != null) return null;
    if (m === "none") return "none";
    if (m === "skip") { answerPrediction("skip"); return "skip"; }
    const fin = simulateTurn().final, w = fin.bottles.find(b => b[0] === p.targetId), right = w ? cellName(w[1], w[2]) : null;
    if (m === "correct") { answerPrediction(right); return right; }
    const wrong = right === "A8" ? "B8" : "A8"; answerPrediction(wrong); return wrong;   // 答錯：選一格和正確答案不同的格子
  }, mode);
}
/** 用按鈕輸入程式後 RUN（迴圈：按迴圈 → 放指令 → 結束迴圈）；真的點畫面 */
async function runSpec(pg, spec, mode) {
  for (const it of spec) {
    if (typeof it === "string") await pg.click(`#btn-cards [data-btn="${it}"]`);
    else { await pg.click('#btn-cards [data-btn="loop"]'); for (const c of it.loop) await pg.click(`#btn-cards [data-btn="${c}"]`); await pg.click('.loop-act[data-loopact="close"]'); }
  }
  const a = await answer(pg, mode);
  const can = await pg.evaluate(() => canRun());
  if (!can) return { ran: false, a };
  await pg.click("#btn-run"); await waitIdle(pg);
  return { ran: true, a };
}
async function doWait(pg) { await pg.click("#btn-wait"); await sleep(60); await pg.click("#wait-ok"); await waitIdle(pg); }
const S = pg => pg.evaluate(() => ({ lv: LEVEL.id, turns: state.turns, delivered: state.delivered, byKind: state.deliveredByKind, untangles: state.untangles, completed: state.completed, completedAtRun: state.completedAtRun,
  cs: state.completedStats, freePlay: state.freePlay, unlockedNext: (() => { const i = LEVEL_ORDER.indexOf(LEVEL.id); return i < LEVEL_ORDER.length - 1 ? unlockedLevelIds.has(LEVEL_ORDER[i + 1]) : null; })(),
  doneIds: [...completedLevelIds], bonus: bonusRecord(), settleOpen: !document.getElementById("settle-dlg").hidden, settleOpens: window.__settleOpens,
  nextBtn: !document.getElementById("mission-next").hidden, nextBtnText: document.getElementById("mission-next").textContent,
  progress: document.getElementById("mission-progress").innerText.replace(/\s+/g, " ").trim(), wastesLeft: state.bottles.length, cargo: state.cargo.length,
  hint: document.getElementById("hint-msg").innerText.replace(/\s+/g, " ") }));

// 頁面內的「下一步」搜尋：列舉 ≤5 個單位的指令序列（不含迴圈），用遊戲自己的模擬（simulateTurnCore，和預判、實際 RUN 同一套規則）
// 選出不會重大錯誤、讓送達／貨艙／距離最好的一個。這只是找路的工具，送出的程式仍然是真的點畫面、真的 RUN。
const PLANNER = `window.__planNext = (goalLeft) => {
  const T = ["forward","backward","turnLeft","turnRight","pickup","unload"].concat(editorHas("untangle") ? ["untangle"] : []);
  const typeOf = id => findCard(id).type, mk = t => makeBtnItem(t);
  const cap = cargoCapacity(), zoneOf = w => wasteInfoOf(w).zone;
  const zoneCell = z => LEVEL[z === "A" ? "zoneA" : "zoneB"];
  const d0 = state.delivered;
  let best = null, n = 0;
  const seqs = [[]];
  for (let len = 1; len <= Math.min(5, cmdLimit()); len++) { const nx = []; for (const s of seqs.filter(s => s.length === len - 1)) for (const t of T) nx.push(s.concat(t)); seqs.push(...nx); }
  for (const seq of seqs) { if (!seq.length) continue;
    const items = seq.map(mk); n++;
    const r = simulateTurnCore(items, typeOf, state.turns + 1);
    if (r.run.fatal) continue;
    const f = r.final, carry = f.cargo.length, del = f.delivered - d0;
    const left = goalLeft - del;
    const bots = f.bottles.filter(b => !b[3]);
    let dist = 0;
    const toZone = carry > 0 && (carry >= cap || carry >= left || !bots.length);
    if (toZone) { const zc = zoneCell(state.cargo[0] ? state.cargo[0].zone : zoneOf(LEVEL.wastes[0])); dist = Math.abs(f.ship.x - zc[0]) + Math.abs(f.ship.y - zc[1]); }
    else if (bots.length) dist = Math.min(...bots.map(b => Math.abs(f.ship.x - b[1]) + Math.abs(f.ship.y - b[2])));
    const score = del * 100000 + carry * 1000 - dist * 10 - seq.length;
    if (!best || score > best.score) best = { seq, score, del, carry, dist };
  }
  return { ...best, tried: n };
};`;
/** 用搜尋到的下一步自然操作，直到 stop() 成立或用完回合 */
async function planPlay(pg, { goalLeft, mode, maxTurns, stop }) {
  await pg.evaluate(PLANNER);
  const log = [];
  for (let t = 0; t < maxTurns; t++) {
    if (await stop()) break;
    const gl = typeof goalLeft === "function" ? await goalLeft() : goalLeft;
    const p = await pg.evaluate(g => __planNext(g), gl);
    if (!p || !p.seq) { log.push({ t, none: true }); break; }
    const r = await runSpec(pg, p.seq, mode);
    if (await pg.isVisible("#settle-dlg")) await pg.click("#settle-free");
    log.push({ seq: p.seq.join(","), a: r.a, ran: r.ran });
    if (!r.ran) break;
  }
  return log;
}

// ═══ 1. Level 3 路線（自然操作）：預判答錯、略過、不作答都不擋通關 ═══
console.log("1. 3-1～3-5：主要任務完成、預判沒有答對 → 仍然通關、解鎖、結算一次");
const modeMatrix = { "3-1": ["skip", "wrong", "correct"], "3-2": ["skip", "wrong"], "3-3": ["skip", "wrong"], "3-4": ["skip", "wrong", "correct"], "3-5": ["skip", "wrong", "correct"] };
notes.routes = [];
for (const [lv, modes] of Object.entries(modeMatrix)) for (const mode of modes) {
  const { ctx, pg, errs } = await open(lv, { unlockAll: false });
  let n = 0, completedAt = null;
  for (const act of route(lv)) {
    if (act.run) { const r = await runSpec(pg, act.run, mode); if (!r.ran) { ok(false, `${lv} ${mode}：第 ${n + 1} 次 RUN 無法執行`); break; } n++; }
    else if (act.wait) await doWait(pg);
    if (await pg.isVisible("#settle-dlg")) { completedAt = await pg.evaluate(() => state.turns); break; }
  }
  const s = await S(pg);
  const want = lv === "3-5" ? null : true;
  const preds = await pg.evaluate(() => records.predictions.map(p => `${p.status}:${p.match}${p.fog ? ":霧" : ""}`));
  notes.routes.push({ lv, mode, completedAt, turns: s.turns, preds, bonus: s.bonus && { done: s.bonus.done, turn: s.bonus.turn } });
  ok(s.completed && s.settleOpen && s.unlockedNext === want && s.doneIds.includes(lv), `${lv} ${mode}：完成 ${J({ completed: s.completed, at: completedAt, settle: s.settleOpen, next: s.unlockedNext, preds })}`);
  if (mode !== "correct") ok(s.bonus && !s.bonus.done, `${lv} ${mode}：額外挑戰維持未完成 ${J(s.bonus)}`);
  else ok(s.bonus && s.bonus.done && s.bonus.turn <= s.turns, `${lv} correct：額外挑戰完成（第 ${s.bonus && s.bonus.turn} 回合）`);
  const dlg = await pg.evaluate(() => ({ next: !document.getElementById("settle-next").hidden, nextText: document.getElementById("settle-next").textContent, levels: document.getElementById("settle-levels").textContent,
    free: document.getElementById("settle-free").textContent, retry: !!document.getElementById("settle-retry"), bonus: document.getElementById("settle-bonus").innerText, focus: document.activeElement.id,
    buttons: [...document.querySelectorAll("#settle-dlg .dlg-actions button")].filter(b => !b.hidden).map(b => b.textContent) }));
  if (lv === "3-5") ok(!dlg.next && dlg.levels === "結束任務（返回關卡選擇）" && dlg.free === "繼續清理" && dlg.buttons.length === 2 && !dlg.retry, `3-5 ${mode}：結算只有「繼續清理」「結束任務（返回關卡選擇）」${J(dlg.buttons)}`);
  else ok(dlg.next && dlg.nextText === "進入下一關" && dlg.levels === "返回關卡選擇" && dlg.free === "繼續清理" && dlg.buttons.length === 3 && !dlg.retry, `${lv} ${mode}：結算按鈕 ${J(dlg.buttons)}`);
  ok(dlg.focus === "settle-free", `${lv} ${mode}：結算視窗預設停在「繼續清理」（${dlg.focus}）`);
  ok(mode === "correct" ? dlg.bonus.includes("已完成") : (dlg.bonus.includes("尚未完成") && dlg.bonus.includes("不影響通關")), `${lv} ${mode}：結算的額外挑戰說明「${dlg.bonus}」`);
  ok(s.settleOpens === 1, `${lv} ${mode}：結算只打開 1 次（${s.settleOpens}）`);
  ok(errs.length === 0, `${lv} ${mode}：沒有頁面錯誤 ${errs.join(" | ")}`);
  await ctx.close();
}

// ═══ 2. 3-1 自由操作（自然操作）：沒有答對預判 → 通關 → 繼續清理 → 第 6 個 → 沒有題目也能進入下一關 ═══
console.log("2. 3-1 自然操作：繼續清理、處理第 6 個海廢、額外挑戰、進入下一關（教學層開啟）");
{
  const { ctx, pg, errs } = await open("3-1", { unlockAll: false, tutorials: true });
  const closeCoach = async () => { for (let i = 0; i < 6; i++) { await sleep(120); if (await pg.isVisible("#coach-ok")) await pg.click("#coach-ok"); else break; } };
  await closeCoach();
  for (const act of route("3-1")) {
    if (act.run) { await closeCoach(); await runSpec(pg, act.run, "skip"); }
    if (await pg.isVisible("#settle-dlg")) break;
  }
  const s1 = await S(pg);
  ok(s1.completed && s1.delivered === 5 && s1.settleOpen && s1.unlockedNext && !s1.bonus.done, `每題略過、送達剛好 5／5 → 通關、3-2 解鎖 ${J({ d: s1.delivered, t: s1.turns, next: s1.unlockedNext, bonus: s1.bonus.done })}`);
  ok(/正確處理海廢 5／5/.test(s1.progress) && /答對環境預判 0／1/.test(s1.progress), `任務進度：「${s1.progress}」`);
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, "4.5c1-settle-3-1-1366.png") });
  const before = await pg.evaluate(() => JSON.stringify({ ship: state.ship, bottles: state.bottles.map(b => [b.id, b[0], b[1]]), cargo: state.cargo.length, turns: state.turns }));
  await pg.click("#settle-free"); await sleep(150);
  const after = await pg.evaluate(() => JSON.stringify({ ship: state.ship, bottles: state.bottles.map(b => [b.id, b[0], b[1]]), cargo: state.cargo.length, turns: state.turns }));
  const s2 = await S(pg);
  ok(before === after && s2.freePlay && s2.completed, `繼續清理：小船、海廢、貨艙、回合都保留 ${after}`);
  ok(s2.nextBtn && s2.nextBtnText.includes("Level 3-2"), `任務欄有「進入下一關」入口：「${s2.nextBtnText}」`);
  ok(/已完成・繼續清理中/.test(await pg.textContent("#mission-status")), "任務狀態：已完成・繼續清理中");
  ok(/繼續清理/.test(s2.hint) && !/自由操作/.test(s2.hint), `結果欄說明：「${s2.hint.slice(-80)}」`);
  // 用自然操作處理最後 1 個海廢；有題目就答對（額外挑戰在通關後完成）
  const log = await planPlay(pg, { goalLeft: 1, mode: "correct", maxTurns: 14, stop: async () => (await pg.evaluate(() => state.delivered)) >= 6 });
  await closeCoach();
  const s3 = await S(pg);
  notes.freePlay31 = { completeTurn: s1.turns, log, end: { delivered: s3.delivered, turns: s3.turns, bonus: s3.bonus, wastesLeft: s3.wastesLeft } };
  ok(s3.delivered === 6 && s3.wastesLeft === 0, `自然操作送達第 6 個、地圖已經沒有海廢 ${J({ d: s3.delivered, left: s3.wastesLeft, turns: s3.turns, runs: log.length })}`);
  ok(/正確處理海廢 6／5/.test(s3.progress), `超額照實顯示：「${s3.progress}」`);
  ok(s3.settleOpens === 1 && !s3.settleOpen, `繼續清理期間不再出現完成通知（打開 ${s3.settleOpens} 次）`);
  ok(J(s3.cs) === J(s1.cs) && s3.completedAtRun === s1.completedAtRun, `正式通關成績不變 ${J({ cs: s3.cs, at: s3.completedAtRun })}`);
  const hist = await pg.evaluate(at => records.runHistory.filter(h => h.wait || h.no > at).map(h => !!h.freePlay), s1.completedAtRun);
  ok(hist.length && hist.every(Boolean), `通關之後的紀錄都標示「繼續清理紀錄」${J(hist)}`);
  notes.freePlay31.bonusAfter = s3.bonus;
  if (s3.bonus.done) ok(s3.bonus.afterComplete && s3.bonus.turn > s1.turns && s3.cs.turns === s1.turns, `額外挑戰在繼續清理時完成：第 ${s3.bonus.turn} 回合；正式通關回合仍是 ${s3.cs.turns}`);
  else console.log(`  （這段路線沒有出現可以答對的預判題：${J(log.map(l => l.a))}）`);
  // 地圖沒有海廢、沒有預判題 → 仍可進入下一關
  const noPred = await pg.evaluate(() => { program = []; return currentPrediction() == null; });
  ok(noPred && s3.unlockedNext && s3.nextBtn, "沒有海廢、沒有預判題，下一關入口仍在");
  // 繼續清理期間犯錯（撞礁）不撤銷完成與解鎖
  await pg.evaluate(PLANNER);
  const crash = await pg.evaluate(() => { for (const seq of [["forward"], ["forward", "forward"], ["forward", "forward", "forward"], ["turnLeft", "forward"], ["turnRight", "forward"], ["turnLeft", "turnLeft", "forward"]]) { const r = simulateTurnCore(seq.map(t => makeBtnItem(t)), id => findCard(id).type, state.turns + 1); if (r.run.fatal) return seq; } return null; });
  if (crash) { await runSpec(pg, crash, "skip"); const s4 = await S(pg); ok(s4.completed && s4.unlockedNext && s4.doneIds.includes("3-1") && s4.settleOpens === 1, `繼續清理時重大錯誤（${crash.join("、")}）不撤銷完成與解鎖`); }
  else console.log("  （找不到會撞礁的短程式，略過這項）");
  // 重新開始：不撤銷解鎖與完成紀錄；入口仍在
  await pg.evaluate(() => restartLevel());
  const s5 = await S(pg);
  ok(!s5.completed && s5.unlockedNext && s5.doneIds.includes("3-1") && s5.nextBtn, `重新開始本關：解鎖與完成紀錄保留、入口仍在 ${J({ c: s5.completed, next: s5.unlockedNext, btn: s5.nextBtn })}`);
  // 從任務欄進入下一關：走正常進入流程，教學照常初始化
  await pg.click("#mission-next"); await sleep(600);
  const s6 = await S(pg);
  const tut = await pg.evaluate(() => { const L = SeaTutorial.log(); const s = SeaTutorial.snapshot(); return { cur: s.current, shows: L.filter(e => e.kind === "show").map(e => e.a).slice(-3), enter: L.filter(e => e.kind === "event" && e.a === "levelEnter").length }; });
  ok(s6.lv === "3-2" && s6.turns === 0 && s6.delivered === 0 && !s6.completed && !s6.nextBtn, `進入 3-2：全新的關卡狀態 ${J({ lv: s6.lv, t: s6.turns, d: s6.delivered })}`);
  ok(tut.cur === "tip-l3-open-3-2" || tut.shows.includes("tip-l3-open-3-2"), `3-2 開場教學照常出現 ${J(tut)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" | ")}`);
  await ctx.close();
}

// ═══ 2b. 3-2（自然操作）：通關時沒答對 → 繼續清理時答對 → 額外挑戰另外記錄，正式成績不變 ═══
console.log("2b. 3-2 自然操作：繼續清理時完成額外挑戰");
{
  const { ctx, pg, errs } = await open("3-2", { unlockAll: false });
  for (const act of route("3-2")) { if (act.run) await runSpec(pg, act.run, "skip"); else if (act.wait) await doWait(pg); if (await pg.isVisible("#settle-dlg")) break; }
  const s1 = await S(pg);
  await pg.click("#settle-free"); await sleep(100);
  const log = await planPlay(pg, { goalLeft: async () => 7 - await pg.evaluate(() => state.delivered), mode: "correct", maxTurns: 10, stop: async () => pg.evaluate(() => bonusRecord().done) });
  const s2 = await S(pg);
  notes.bonus32 = { completeTurn: s1.turns, cs: s1.cs, log, bonus: s2.bonus, hint: s2.hint.slice(-60) };
  ok(s1.completed && !s1.bonus.done, `3-2 第 ${s1.turns} 回合通關，額外挑戰未完成`);
  ok(s2.bonus.done && s2.bonus.afterComplete && s2.bonus.turn > s1.turns, `繼續清理時答對：額外挑戰第 ${s2.bonus.turn} 回合完成（通關是第 ${s1.turns} 回合）${J(log.map(l => l.a))}`);
  ok(J(s2.cs) === J(s1.cs) && s2.cs.turns === s1.turns && s2.settleOpens === 1, `正式通關成績不變（第 ${s2.cs.turns} 回合）、不再跳出通知`);
  ok(/額外挑戰完成/.test(s2.hint) && /答對環境預判 1／1/.test(s2.progress), `結果欄與進度更新：「${s2.hint.slice(-50)}」「${s2.progress}」`);
  ok(errs.length === 0, "沒有頁面錯誤");
  await ctx.close();
}

// ═══ 2c. 進入下一關的條件式確認、已完成場次的摘要（C-1 驗收補強；自然操作） ═══
console.log("2c. 進入下一關的確認時機、額外挑戰場次摘要");
{
  const skipTour = async pg => { await sleep(350); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip"); };   // 教學層關閉時，進入新關卡會播放舊導覽
  const dlg = pg => pg.evaluate(() => ({ open: !document.getElementById("restart-dlg").hidden, title: document.getElementById("restart-title").textContent, desc: document.getElementById("restart-desc").textContent,
    cancel: document.getElementById("restart-cancel").textContent, ok: document.getElementById("restart-ok").textContent }));
  // (1) 結算視窗直接進入下一關：不確認
  {
    const { ctx, pg } = await open("3-1", { unlockAll: false });
    for (const act of route("3-1")) { if (act.run) await runSpec(pg, act.run, "skip"); if (await pg.isVisible("#settle-dlg")) break; }
    await pg.click("#settle-next"); await sleep(400);
    const d = await dlg(pg); const lv = await pg.evaluate(() => LEVEL.id);
    ok(!d.open && lv === "3-2", `(1) 結算視窗「進入下一關」：不確認，直接進入 3-2 ${J({ open: d.open, lv })}`);
    await ctx.close();
  }
  // (2) 已完成、繼續清理但沒有新操作：不確認；(3) 繼續清理後有新 RUN：確認，「留在本關」不改變任何狀態
  {
    const { ctx, pg } = await open("3-2", { unlockAll: false });
    for (const act of route("3-2")) { if (act.run) await runSpec(pg, act.run, "skip"); else if (act.wait) await doWait(pg); if (await pg.isVisible("#settle-dlg")) break; }
    const s1 = await S(pg);
    await pg.click("#settle-free"); await sleep(100);
    // 繼續清理時答對預判 → 額外挑戰在通關後完成
    const log = await planPlay(pg, { goalLeft: async () => 7 - await pg.evaluate(() => state.delivered), mode: "correct", maxTurns: 10, stop: async () => pg.evaluate(() => bonusRecord().done) });
    const sess = await pg.evaluate(() => JSON.parse(JSON.stringify(completedSessions)));
    ok(sess.length === 1 && sess[0].level === "3-2" && sess[0].stats.turns === s1.turns && sess[0].bonus.done && sess[0].bonus.afterComplete && sess[0].bonus.turn > s1.turns,
      `場次摘要：正式成績第 ${s1.turns} 回合，額外挑戰第 ${sess[0] && sess[0].bonus.turn} 回合（通關後完成）${J(sess)}`);
    const fp = await pg.evaluate(() => JSON.stringify({ ship: state.ship, b: state.bottles.map(w => [w.id, w[0], w[1]]), t: state.turns }));
    await pg.click("#mission-next"); await sleep(200);
    let d = await dlg(pg);
    ok(d.open && d.title === "準備前往下一關？" && /正式任務已完成/.test(d.desc) && /不會保留/.test(d.desc) && d.cancel === "留在本關" && d.ok === "進入下一關", `(3) 繼續清理後有新回合：出現確認 ${J(d)}`);
    await pg.click("#restart-cancel"); await sleep(100);
    const after = await pg.evaluate(() => JSON.stringify({ ship: state.ship, b: state.bottles.map(w => [w.id, w[0], w[1]]), t: state.turns }));
    d = await dlg(pg);
    ok(!d.open && after === fp && (await pg.evaluate(() => LEVEL.id)) === "3-2" && d.cancel === "取消", "「留在本關」：留在 3-2、狀態不變，取消按鈕文字恢復");
    // 切換關卡（確認後進入下一關）→ 摘要保留
    await pg.click("#mission-next"); await sleep(150); await pg.click("#restart-ok"); await sleep(500); await skipTour(pg);
    const s2 = await pg.evaluate(() => ({ lv: LEVEL.id, preds: records.predictions.length, sess: JSON.parse(JSON.stringify(completedSessions)) }));
    ok(s2.lv === "3-3" && s2.preds === 0 && J(s2.sess) === J(sess), `確認後進入 3-3；這一場的預判紀錄清空，已完成場次的摘要不變 ${J(s2.sess.map(x => [x.level, x.bonus.turn]))}`);
    // 回到 3-2、重新開始：新場次從零開始，舊摘要不變
    await pg.evaluate(() => enterSelectedLevel("3-2")); await skipTour(pg); await pg.evaluate(() => restartLevel()); await sleep(100);
    const s3 = await pg.evaluate(() => ({ prog: document.getElementById("mission-progress").innerText.replace(/\s+/g, " "), sess: JSON.parse(JSON.stringify(completedSessions)), session: state.session, oldSession: completedSessions[0].session }));
    ok(/正確處理海廢 0／5/.test(s3.prog) && /答對環境預判 0／1/.test(s3.prog) && J(s3.sess) === J(sess) && s3.session !== s3.oldSession, `重新開始：新場次進度從零開始，舊摘要保留 ${J({ prog: s3.prog, session: s3.session })}`);
    // (2) 重新開始後還沒有新回合：不確認，直接進入下一關
    await pg.click("#mission-next"); await sleep(400);
    d = await dlg(pg);
    ok(!d.open && (await pg.evaluate(() => LEVEL.id)) === "3-3", "(2)/(4) 已完成的關卡重新開始、還沒有新回合：不確認，直接進入");
    await ctx.close();
  }
  // (4) 重新開始已完成的關卡且有新回合：確認；(2) 通關後選繼續清理、沒有操作：不確認
  {
    const { ctx, pg } = await open("3-1", { unlockAll: false });
    for (const act of route("3-1")) { if (act.run) await runSpec(pg, act.run, "skip"); if (await pg.isVisible("#settle-dlg")) break; }
    await pg.click("#settle-free"); await sleep(100);
    const noOps = await pg.evaluate(() => hasUnsavedProgress());
    ok(!noOps, "(2) 通關後選「繼續清理」但還沒操作：不需要確認");
    await pg.evaluate(() => restartLevel()); await sleep(100);
    await doWait(pg);
    // (5) RUN 中不能切換（已完成的關卡，入口在畫面上）
    await pg.click('#btn-cards [data-btn="turnLeft"]'); await answer(pg, "skip");
    await pg.click("#btn-run");
    const during = await pg.evaluate(() => ({ running, shown: !document.getElementById("mission-next").hidden, disabled: document.getElementById("mission-next").disabled }));
    await pg.evaluate(() => requestNextLevel()); const lvDuring = await pg.evaluate(() => LEVEL.id);
    await waitIdle(pg);
    ok(during.running && during.shown && during.disabled && lvDuring === "3-1", `(5) RUN 執行中「進入下一關」不能按、呼叫也不切換 ${J(during)}`);
    await pg.click("#mission-next"); await sleep(200);
    const d = await dlg(pg);
    ok(d.open && /已經完成過/.test(d.desc) && d.ok === "進入下一關", `(4) 重新開始已完成的關卡、已有新回合：出現確認 ${J(d.desc)}`);
    await pg.click("#restart-ok"); await sleep(400);
    ok((await pg.evaluate(() => LEVEL.id)) === "3-2", "確認後進入 3-2");
    await ctx.close();
  }
}

// ═══ 3. 超過 14 回合才完成（自然操作）：先等待 10 回合，再找路；預判都答錯 ═══
console.log("3. 3-1 超過 14 回合才完成（自然操作，預判都答錯）");
{
  const { ctx, pg, errs } = await open("3-1", { unlockAll: false });
  for (let i = 0; i < 10; i++) await doWait(pg);
  const log = await planPlay(pg, { goalLeft: async () => 5 - await pg.evaluate(() => state.delivered), mode: "wrong", maxTurns: 25, stop: async () => pg.evaluate(() => state.completed) });
  const s = await S(pg);
  notes.late31 = { turns: s.turns, runs: log.length, preds: await pg.evaluate(() => records.predictions.map(p => p.status + ":" + p.match)) };
  ok(s.completed && s.turns > 14 && s.cs.turns === s.turns && s.unlockedNext && !s.bonus.done, `第 ${s.turns} 回合完成（沒有答對預判）、3-2 解鎖 ${J(notes.late31)}`);
  ok(errs.length === 0, "沒有頁面錯誤");
  await ctx.close();
}

// ═══ 4. 分類錯誤的卸載不計入；指定種類、迴圈、解纏不足不能通關 ═══
console.log("4. 錯誤卸載不計；種類、迴圈、解纏不足不通關（還差一步不提預判）");
{
  // 4a. 1-3：寶特瓶卸到垃圾區 → 被拒絕、不計入（【人工】擺好船與貨艙，RUN 是真的）
  const { ctx, pg } = await open("1-3");
  const r = await pg.evaluate(() => { state.cargo = [{ kind: "bottle", variant: null, label: "寶特瓶" }]; const zb = LEVEL.zoneB;
    for (const d of ["up", "right", "down", "left"]) for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { if (!isInsideMap(x, y) || isReef(x, y) || getZoneAt(x, y) || isWaste(x, y)) continue; const c = getRightSideCell({ x, y, dir: d }); if (c.x === zb[0] && c.y === zb[1]) { state.ship = { x, y, dir: d }; renderBoard(); renderCargo(); return { x, y, d }; } } return null; });
  await pg.click('#btn-cards [data-btn="unload"]'); await answer(pg, "skip"); await pg.click("#btn-run"); await waitIdle(pg);
  const s = await pg.evaluate(() => ({ d: state.delivered, z: state.deliveredByZone, cargo: state.cargo.length, prog: document.getElementById("mission-progress").innerText.replace(/\s+/g, " "), st: records.runHistory[0].steps.map(x => x.status) }));
  ok(r && s.d === 0 && s.z.B === 0 && s.cargo === 1 && /送到垃圾區 0／2/.test(s.prog), `【人工】寶特瓶卸到垃圾區：不計入、仍在貨艙、進度不變 ${J(s)}`);
  await ctx.close();
}
for (const [lv, set, want, hintRe] of [
  ["3-4", "delivered=6, plastic=0, untangles=1", "種類不足", null],
  // RC2-B：1-4 的有效迴圈改為額外挑戰（下面另外檢查：送達 4 個、沒有有效迴圈 → 可以通關）
]) {
  const { ctx, pg } = await open(lv);
  const g = await pg.evaluate(set => { const kv = Object.fromEntries(set.split(", ").map(p => p.split("=")));
    state.delivered = +kv.delivered; if (kv.plastic != null) state.deliveredByKind = { plastic: +kv.plastic, bottle: 3 }; if (kv.untangles != null) state.untangles = +kv.untangles; if (kv.loopsValid != null) state.loopsValid = +kv.loopsValid;
    renderMissionStatus(); return { met: isLevelGoalMet(), del: deliveriesDone(), miss: missingMainTasks().map(i => i.key), prog: document.getElementById("mission-progress").innerText.replace(/\s+/g, " ") }; }, set);
  ok(!g.met, `【人工】${lv}（${set}）${want} → 不能通關 ${J(g)}`);
  if (hintRe) {   // 真的 RUN 一次（轉向，不會出錯），看「還差一步」
    await pg.click('#btn-cards [data-btn="turnLeft"]'); await answer(pg, "skip"); await pg.click("#btn-run"); await waitIdle(pg);
    const h = await pg.evaluate(() => ({ t: document.getElementById("hint-title").textContent, m: document.getElementById("hint-msg").innerText.replace(/\s+/g, " "), c: state.completed }));
    ok(!h.c && hintRe.test(h.m) && !/預判/.test(h.m), `${lv} RUN 後提示還差什麼（不提預判）：「${h.t}｜${h.m.slice(-70)}」`);
  }
  await ctx.close();
}
{ // RC3-B：3-4、3-5 的解纏改為額外挑戰 → 送達與種類足夠、沒有解纏也能通關；任務進度把「成功解纏一次」列在額外挑戰
  const { ctx, pg } = await open("3-4");
  const g = await pg.evaluate(() => { state.delivered = 6; state.deliveredByKind = { plastic: 1, bottle: 3 }; state.untangles = 0; renderMissionStatus();
    return { met: isLevelGoalMet(), main: document.querySelector("#mission-progress .mp-main").innerText, bonus: (document.querySelector("#mission-progress .mp-bonus") || {}).innerText || "" }; });
  ok(g.met && !/解纏/.test(g.main) && /成功解纏一次/.test(g.bonus), `RC3-B：3-4 送達 6（含 1 個塑膠袋）、沒有解纏 → 可以通關；解纏在額外挑戰 ${J(g)}`);
  await ctx.close();
}
{ // 4e. 剛好達標與超額【人工】：3-2 送達 5 與 7 都完成；4 不完成；預判紀錄是空的
  const { ctx, pg } = await open("3-2");
  const g = await pg.evaluate(() => [4, 5, 7].map(n => { state.delivered = n; return isLevelGoalMet(); }));
  ok(J(g) === J([false, true, true]) && (await pg.evaluate(() => records.predictions.length)) === 0, `【人工】3-2 送達 4／5／7 個（沒有任何預判）→ ${J(g)}`);
  await ctx.close();
}

// ═══ 5. 15 關：任務進度與真正的通關條件一致 ═══
console.log("5. 15 關的任務進度＝通關條件（【人工】隨機狀態 200 組／關）");
{
  const { ctx, pg } = await open("1-1");
  const r = await pg.evaluate(() => {
    const out = {}; let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (const id of LEVEL_ORDER) {
      LEVEL = LEVELS[id]; Object.assign(state, createInitialState()); records.predictions = [];
      let bad = 0, labels = null, bonusBad = 0;
      for (let k = 0; k < 200; k++) {
        state.delivered = rnd(10); state.deliveredByZone = { A: rnd(5), B: rnd(5) }; state.deliveredByKind = { bottle: rnd(4), cup: rnd(4), plastic: rnd(4) };
        state.loopsValid = rnd(2); state.untangles = rnd(3);
        records.predictions = Array.from({ length: rnd(4) }, () => ({ status: "answered", match: !!rnd(2), fog: !!rnd(2), turn: 1, no: 1 }));
        const p = missionProgress();
        if (p.main.every(i => i.done) !== isLevelGoalMet()) bad++;
        const b = bonusRecord();
        if (b && b.done !== records.predictions.some(x => x.match === true && (LEVEL.bonusPrediction !== "fog" || x.fog))) bonusBad++;
        labels = p.main.map(i => `${i.label}`).concat(p.bonus.map(i => `⭐${i.label}`));
      }
      out[id] = { bad, bonusBad, labels };
    }
    return out;
  });
  const bad = Object.entries(r).filter(([, v]) => v.bad || v.bonusBad);
  ok(!bad.length, `任務進度和 isLevelGoalMet()／額外挑戰定義一致 ${J(bad)}`);
  notes.progressLabels = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.labels]));
  ok(Object.entries(r).every(([id, v]) => (id.startsWith("3-") || id === "1-4" || id === "1-5") ? v.labels.some(l => l.startsWith("⭐")) : !v.labels.some(l => l.startsWith("⭐"))), "RC2-B：Level 3 與 1-4、1-5（有效迴圈）有額外挑戰，其他關卡沒有");
{
  const { ctx, pg } = await open("1-4");
  const g = await pg.evaluate(() => { state.delivered = 4; state.loopsValid = 0; renderMissionStatus(); return { met: isLevelGoalMet(), miss: missingMainTasks().map(i => i.key) }; });
  ok(g.met && !g.miss.length, `【人工】RC2-B：1-4 送達 4 個、沒有有效迴圈 → 可以通關 ${J(g)}`);
  await ctx.close();
}
  ok(Object.values(r).every(v => !v.labels.some(l => /A 區|B 區|預判/.test(l) && !l.startsWith("⭐"))), "主要任務不含 A／B 區名稱，也不含預判");
  await ctx.close();
}

// ═══ 6. 教師模式、最後一關、文字 ═══
console.log("6. 最後一關、教師說明、任務文字");
{
  const { ctx, pg } = await open("3-5");
  const t = await pg.evaluate(() => { renderLevelTexts(); renderMissionStatus(); return { teacher: document.getElementById("mission-teacher").textContent, info: document.getElementById("mission-info").innerText, progress: document.getElementById("mission-progress").innerText.replace(/\s+/g, " "), sub: document.getElementById("pred-sub").textContent, next: nextLevelId() }; });
  ok(t.next === null, "3-5 沒有下一關");
  ok(/額外挑戰\s*答對霧天預判 1 次/.test(t.info) && /不影響通關與解鎖/.test(t.info) && !/至少成功霧天預判/.test(t.info) && !/預判/.test(t.teacher), `教師詳細資訊有「額外挑戰」、完成條件不含預判：「${t.info.match(/額外挑戰[^\n]*\n?[^\n]*/)}」`);
  ok(/額外挑戰.*答對霧天預判 0／1.*答錯或略過不影響通關/.test(t.progress) && t.sub === "額外挑戰・不影響通關", `任務進度與預判卡：「${t.progress}」「${t.sub}」`);
  const tipSrc = fs.readFileSync(path.join(root, "js/tutorial.js"), "utf8");
  ok(tipSrc.includes("預判是額外挑戰，答錯或略過不影響通關。"), "第一次預判提示（tip-l3-pj）寫明「預判是額外挑戰，答錯或略過不影響通關。」");
  const texts = await pg.evaluate(() => LEVEL_ORDER.map(id => LEVELS[id].missionStudent));
  ok(!texts.some(s => /預判/.test(s)), "學生任務文字不再要求答對預判（沒有「受到風影響的預判」「風力預判」）");
  await ctx.close();
}

// ═══ 7. 五種寬度：任務進度、下一關入口、結算視窗 ═══
console.log("7. 五種寬度（1440／1366／1024／820／390）");
notes.widths = [];
for (const [w, h, m] of [[1440, 900, false], [1366, 768, false], [1024, 768, false], [820, 1180, true], [390, 844, true]]) for (const lv of ["1-5", "3-4"]) {
  const { ctx, pg, errs } = await open(lv, { vp: { width: w, height: h }, mobile: m });
  // 【人工】把狀態擺成「數量超額、其他主要任務未完成、額外挑戰未完成」再結算一次
  await pg.evaluate(() => { if (LEVEL.goal) state.deliveredByZone = { A: 3, B: 1 }; else { state.delivered = 7; state.deliveredByKind = { plastic: 1 }; } renderMissionStatus(); });
  const g1 = await pg.evaluate(() => { const box = document.querySelector(".b-mission").getBoundingClientRect(); const p = document.getElementById("mission-progress"); const items = [...p.querySelectorAll(".mp-item, .mp-h")].map(e => e.getBoundingClientRect());
    return { ov: document.documentElement.scrollWidth - innerWidth, inBox: items.every(r => r.left >= box.left - 1 && r.right <= box.right + 1), h: Math.round(p.getBoundingClientRect().height), text: p.innerText.replace(/\s+/g, " ") }; });
  if (SHOTS && lv === "3-4") { await pg.$eval(".b-mission", e => e.scrollIntoView({ block: "start" })); await sleep(100); await pg.screenshot({ path: path.join(SHOTS, `4.5c1-progress-${w}.png`) }); }
  await pg.evaluate(() => { if (LEVEL.requireLoop) state.loopsValid = 1; if (LEVEL.requireUntangle) state.untangles = 1; state.completed = true; state.completedAtRun = 1; state.completedStats = { turns: state.turns, swaps: 0, execs: 0 }; openSettlement(); });
  await sleep(150);
  const g2 = await pg.evaluate(() => { const d = document.querySelector("#settle-dlg .dlg").getBoundingClientRect(); const bs = [...document.querySelectorAll("#settle-dlg .dlg-actions button")].filter(b => !b.hidden).map(b => b.getBoundingClientRect());
    return { inDlg: bs.every(r => r.left >= d.left - 1 && r.right <= d.right + 1 && r.bottom <= innerHeight && r.top >= 0), minH: Math.round(Math.min(...bs.map(r => r.height))), dlgFits: d.top >= 0 && d.bottom <= innerHeight && d.right <= innerWidth }; });
  if (SHOTS && lv === "3-4") await pg.screenshot({ path: path.join(SHOTS, `4.5c1-settle-${w}.png`) });
  await pg.click("#settle-free"); await sleep(100);
  const g3 = await pg.evaluate(() => { const b = document.getElementById("mission-next").getBoundingClientRect(), run = document.getElementById("btn-run").getBoundingClientRect(); return { show: !document.getElementById("mission-next").hidden, inView: b.left >= 0 && b.right <= innerWidth, h: Math.round(b.height), overlapsRun: !(b.bottom <= run.top || b.top >= run.bottom || b.right <= run.left || b.left >= run.right) }; });
  if (SHOTS && lv === "3-4") { await pg.$eval(".b-mission", e => e.scrollIntoView({ block: "start" })); await sleep(100); await pg.screenshot({ path: path.join(SHOTS, `4.5c1-continue-${w}.png`) }); }
  notes.widths.push({ w, lv, progressH: g1.h, text: g1.text, btnMinH: g2.minH, nextH: g3.h });
  ok(g1.ov === 0 && g1.inBox && /(6|7)／|3／2/.test(g1.text), `${lv} ${w}：進度不溢出、在任務框內、超額照實顯示（${g1.text}）`);
  ok(g2.inDlg && g2.dlgFits && g2.minH >= 40, `${lv} ${w}：結算視窗與按鈕完整顯示 ${J(g2)}`);
  ok(g3.show && g3.inView && !g3.overlapsRun && (!m || g3.h >= 44), `${lv} ${w}：「進入下一關」入口完整、不壓到 RUN${m ? "、觸控高度 ≥44" : ""} ${J(g3)}`);
  ok(errs.length === 0, `${lv} ${w}：沒有頁面錯誤`);
  await ctx.close();
}

await browser.close();
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ checks, fails, notes }, null, 1));
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("結果：失敗"); process.exit(1); } else console.log("結果：全部通過");
