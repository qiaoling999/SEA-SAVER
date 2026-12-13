// 階段 4.5B-8：整合驗收用的「學生流程」遊玩紀錄（只讀，不改遊戲）
// 用真實瀏覽器、教學層開啟（含 1-1 九步教學），依一般學生的順序：
//   1. 從 1-1 開始依序玩完 15 關（每關沿用 tests/baseline 已驗證的路線；指令用「按鈕」點擊，迴圈也用按鈕開關）
//   2. 錯誤後思考引導：11 種錯誤都用真實 RUN 觸發（必要時用測試工具 __T.setup 擺好船與海廢）
//   3. 直接跳關、重新開始本關、回到前面的關卡
//   4. 教師模式：關閉／重新開啟教學、重設紀錄、教學回顧、重新整理網頁、學生模式看不到教師控制
// 教學卡出現時，像學生一樣按主要按鈕（知道了／下一步）；動手步驟（沒有主要按鈕）就直接照路線操作。
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node playthrough.mjs [--width 1366] [--height 768] [--speed 20] [--part all|route|errors|jump|teacher]
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { RC2_ROUTES } from "./lib/rc2-routes.mjs";
import { L3_ROUTES } from "./lib/l3-routes.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg("--width", 1366), H = +arg("--height", W <= 500 ? 844 : 768), SPEED = +arg("--speed", 20), PART = arg("--part", "all");
const MOBILE = W <= 820;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const out = { width: W, height: H, speed: SPEED, route: [], errors: [], jump: [], teacher: [], problems: [] };
const J = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROUTES = { "1-1": "l1b-1-1-route", "1-2": "l1b-1-2-route", "1-3": "l1b-1-3-route", "1-4": "l1b-1-4-route", "1-5": "l1b-1-5-route",
  "2-1": "l2cap5-path-2-1", "2-2": "l2cap5-path-2-2", "2-3": "l2cap5-path-2-3", "2-4": "l2s33-2-4-route", "2-5": "l2cap5-path-2-5",
  "3-1": "l3b-3-1-route", "3-2": "l3b-3-2-route", "3-3": "l3b-3-3-route", "3-4": "l3b-3-4-route", "3-5": "l3b-3-5-route" };
const ORDER = Object.keys(ROUTES);
// Stage 4.5C-2：Level 3 用小船漂移後的新路線（tests/lib/l3-routes.mjs；正式基準檔在驗收前仍是舊路線）
// RC2-B：處理區不能開進去、上限 5／6／8 之後，Level 1／2 的舊基準路線有些會撞進處理區 → 改用 RC2 路線（tests/lib/rc2-routes.mjs，run.mjs 的 rc2-route-* 同一組）
const route = lv => (lv.startsWith("3-") ? L3_ROUTES[lv] : RC2_ROUTES[lv]).map(r => r.length ? { run: r } : { wait: true });

async function newPage({ tutorials = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, ...(MOBILE ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:${SPEED}${tutorials ? ",tutorials:true" : ""}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html"));
  return { ctx, pg, errs };
}
const snap = pg => pg.evaluate(() => SeaTutorial.snapshot());
const tlog = pg => pg.evaluate(() => SeaTutorial.log());

/** 學生的一次「操作」：目標不在畫面內就需要捲動（記下來），然後點擊 */
function makeActor(pg, rec) {
  const inView = sel => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }, sel);
  async function click(sel, label) {
    const v = await inView(sel);
    if (v === false) { rec.scrollsNeeded++; rec.scrollTargets[label || sel] = (rec.scrollTargets[label || sel] || 0) + 1; }
    await pg.click(sel);
  }
  /** 先處理畫面上的教學卡：有主要按鈕就按（記下來），動手步驟就保留 */
  async function readCards(when) {
    let n = 0, ids = [];
    for (let i = 0; i < 12; i++) {
      await sleep(MOBILE ? 250 : 120);
      const s = await snap(pg);
      if (!s.visible || !s.current) break;
      if (!(await pg.isVisible("#coach-ok"))) break;   // 動手步驟：照路線操作就會完成
      ids.push(s.current); n++;
      const txt = await pg.evaluate(() => document.getElementById("coach-text").textContent);
      rec.cardTexts.push({ id: s.current, when, text: txt });
      await click("#coach-ok", "教學卡按鈕");
    }
    if (n > 1) rec.consecutive.push({ when, ids });
    rec.cardsClosed += n;
    return ids;
  }
  async function waitIdle() {
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      await sleep(30);
      if (await pg.isVisible("#btn-continue")) { rec.pauses++; await pg.click("#btn-continue").catch(() => {}); }
      if (!(await pg.evaluate(() => running))) break;
    }
    await sleep(250);
  }
  /** 用按鈕輸入程式（迴圈：按迴圈 → 放指令 → 結束迴圈） */
  async function enter(spec) {
    for (const it of spec) {
      if (typeof it === "string") { await click(`#btn-cards [data-btn="${it}"]`, "指令卡"); rec.taps++; }
      else if (it.loop) {
        await click(`#btn-cards [data-btn="loop"]`, "指令卡"); rec.taps++;
        for (const c of it.loop) { await click(`#btn-cards [data-btn="${c}"]`, "指令卡"); rec.taps++; }
        await readCards("迴圈中");
        await click('.loop-act[data-loopact="close"]', "結束迴圈"); rec.taps++;
      }
      await sleep(40);
    }
  }
  async function answer(kind) {
    await sleep(150);
    const open = await pg.evaluate(() => { const p = currentPrediction(); return !!(p && p.answer == null); });
    if (!open) return null;
    await readCards("作答前");
    const r = await pg.evaluate(k => k === "correct" ? __T.answerCorrect() : __T.answerPrediction(), kind);
    rec.answers++;
    return r;
  }
  async function run() { await readCards("RUN 前"); await click("#btn-run", "RUN"); rec.runs++; await waitIdle(); }
  async function wait() { await readCards("等待前"); await click("#btn-wait", "等待一回合"); await sleep(80); await pg.click("#wait-ok"); rec.waits++; await waitIdle(); }
  return { click, readCards, waitIdle, enter, answer, run, wait };
}
const newRec = lv => ({ level: lv, runs: 0, waits: 0, answers: 0, taps: 0, pauses: 0, scrollsNeeded: 0, scrollTargets: {}, cardsClosed: 0, consecutive: [], cardTexts: [], shows: [], completed: false, ms: 0 });
/** 這一關的「顯示」紀錄（auto＝自動出現；resume＝被 RUN 收起後恢復） */
async function showsSince(pg, from) { const L = await tlog(pg); return L.filter(e => e.t >= from && e.kind === "show").map(e => `${e.a}${e.b === "auto" ? "" : "(" + e.b + ")"}`); }

// ═════════ 1. 依序遊玩 15 關 ═════════
if (PART === "all" || PART === "route") {
  const { ctx, pg, errs } = await newPage();
  // 首頁 → 關卡選擇 → 1-1（照一般學生的進入方式；之後的關卡在結算後回到關卡選擇再選）
  for (const lv of ORDER) {
    const rec = newRec(lv), A = makeActor(pg, rec), t0 = Date.now();
    const unlocked = await pg.evaluate(l => unlockedLevelIds.has(l), lv);
    if (!unlocked) out.problems.push(`${lv} 沒有在完成前一關後解鎖`);
    const tFrom = await pg.evaluate(() => Math.round(performance.now()));
    await pg.evaluate(l => enterSelectedLevel(l), lv); await sleep(500);
    while (await pg.isVisible("#tour-skip")) { rec.tour = true; await pg.click("#tour-skip"); await sleep(80); }   // 舊導覽（教學層開啟時應該不會出現）
    await A.readCards("進入關卡");
    const kind = lv.startsWith("3-") ? "correct" : "default";
    for (const act of route(lv)) {
      if (act.run) {
        await A.enter(act.run); await A.readCards("輸入程式後");
        await A.answer(act.answer === "correct" || lv.startsWith("3-") ? "correct" : "default");
        if (!(await pg.evaluate(() => canRun()))) { out.problems.push(`${lv} 第 ${rec.runs + 1} 次 RUN：canRun=false`); break; }
        await A.run();
      } else if (act.wait) await A.wait();
      if (await pg.isVisible("#settle-dlg")) break;
      await A.readCards("回合結束");
    }
    await sleep(300);
    rec.completed = await pg.evaluate(() => completedLevelIds.has(LEVEL.id));
    rec.settle = await pg.isVisible("#settle-dlg");
    rec.turns = await pg.evaluate(() => state.turns);
    rec.shows = await showsSince(pg, tFrom);
    rec.ms = Date.now() - t0;
    rec.hintMore = await pg.evaluate(() => document.getElementById("hint").classList.contains("has-more"));
    // RC2-E-3：15 關全部完成時，最終結局會在結算之後出現（蓋在結算上面）→ 學生按「返回海洋任務地圖」
    if (lv === ORDER[ORDER.length - 1]) { await sleep(1700); rec.ending = await pg.isVisible("#ending-dlg"); if (rec.ending) { await pg.click("#ending-map"); await sleep(300); } else out.problems.push("15 關完成後沒有出現最終結局"); }
    else if (rec.settle) { await pg.click("#settle-levels"); await sleep(300); }
    await A.readCards("結算後");
    out.route.push(rec);
    console.log(`${lv} 完成=${rec.completed} RUN=${rec.runs} 等待=${rec.waits} 回合=${rec.turns} 作答=${rec.answers} 教學卡=${rec.shows.length}（按掉 ${rec.cardsClosed}）連續=${rec.consecutive.length} 需要捲動=${rec.scrollsNeeded} 腳本 ${(rec.ms / 1000).toFixed(1)}s ${J(rec.shows)}`);
  }
  if (errs.length) out.problems.push("頁面錯誤：" + errs.join(" | "));
  await ctx.close();
}

// ═════════ 2. 錯誤後思考引導：11 種都用真實 RUN 觸發 ═════════
if (PART === "all" || PART === "errors") {
  const cases = [
    // [關卡, 說明, 擺設（null＝不動）, 程式, 預期]
    ["1-1", "撞礁（重大錯誤）", null, ["turnLeft", "forward", "turnRight", "forward", "forward"], "tip-err-reef"],
    ["1-1", "出界（重大錯誤）", null, ["backward"], "tip-err-out"],
    ["1-1", "前方有海廢", null, ["forward", "forward"], "tip-err-waste"],
    ["1-1", "拾取：右側沒有海廢", null, ["pickup"], "tip-err-pick-none"],
    ["1-1", "拾取：貨艙已滿", { faceWaste: 0, cargoFull: true }, ["pickup"], "tip-err-pick-full"],
    ["1-1", "卸載：右側不是處理區", null, ["unload"], "tip-err-unload-zone"],
    ["1-2", "卸載：分類不符", { ship: { x: 1, y: 1, dir: "up" }, cargo: [{ kind: "bottle", zone: "A", label: "寶特瓶" }] }, ["unload"], "tip-err-unload-kind"],
    ["1-2", "卸載：貨艙是空的", { ship: { x: 1, y: 1, dir: "up" } }, ["unload"], "tip-err-unload-empty"],
    ["2-1", "Level 2 出界（條件不成立）", null, ["backward"], "tip-err-out"],
    ["3-4", "拾取：塑膠袋被纏住", { wait: true, faceTangled: true }, ["pickup"], "tip-err-pick-tangled"],
    ["3-4", "解纏：右側沒有海廢", null, ["untangle"], "tip-err-untangle-none"],
    ["3-4", "解纏：右側的海廢沒有被纏住", { faceFree: true }, ["untangle"], "tip-err-untangle-free"],
  ];
  for (const [lv, label, su, prog, want] of cases) {
    const { ctx, pg, errs } = await newPage();
    const rec = newRec(lv), A = makeActor(pg, rec);
    await pg.evaluate(l => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, lv); await sleep(500);
    await pg.evaluate(() => SeaTutorial.setEnabled(false));   // 先把開場、九步教學、第一次的說明都消化掉（只為了讓這一次只看錯誤引導）
    await pg.evaluate(() => SeaTutorial.setEnabled(true));
    // 讓「第一次 RUN／第一次出題」的專屬說明先出現過（一般學生也會先看到它們）
    const warm = async () => { await A.readCards("暖身"); await A.enter(["turnLeft", "turnRight"]); await A.answer(lv.startsWith("3-") ? "correct" : "default"); await A.run(); await A.readCards("暖身後"); };
    await pg.click("#coach-x").catch(() => {}); await sleep(150);   // 1-1 九步教學：學生按 ✕ 跳過
    await warm(); await warm();
    if (su && su.wait) { await A.wait(); await A.readCards("等待後"); }
    if (su) await pg.evaluate(su => {
      if (su.faceTangled) { const w = state.bottles.find(b => b.entangled); if (!w) return "no-tangled"; __T.setup({ faceWaste: w.id }); }
      else if (su.faceFree) { const w = state.bottles.find(b => !b.entangled); __T.setup({ faceWaste: w.id }); }
      else if (su.faceWaste != null) __T.setup({ faceWaste: state.bottles[su.faceWaste].id });
      if (su.ship) __T.setup({ ship: su.ship });
      if (su.cargoFull) { state.cargo = Array.from({ length: cargoCapacity() }, () => ({ kind: "bottle", zone: "A", label: "寶特瓶" })); renderCargo(); }
      if (su.cargo) { state.cargo = su.cargo.slice(); renderCargo(); }
      return "ok";
    }, su);
    const tFrom = await pg.evaluate(() => Math.round(performance.now()));
    const setupAgain = () => su ? pg.evaluate(su => { if (su.ship) __T.setup({ ship: su.ship }); if (su.cargo) { state.cargo = su.cargo.slice(); renderCargo(); } }, su) : null;
    await A.enter(prog); await A.answer(lv.startsWith("3-") ? "correct" : "default"); await A.run();
    let s = await snap(pg), first = null;
    // 同一次回合結束有專屬提示（例如 1-2 第一次出題後的「預測和結果」）時，錯誤引導讓位：學生關掉它、再犯同樣的錯
    if (s.current && s.current !== want && !s.current.startsWith("tip-err")) {
      first = s.current; await A.readCards("讓位後"); await setupAgain();
      await A.enter(prog); await A.answer("default"); await A.run(); s = await snap(pg);
    }
    const txt = s.visible ? await pg.evaluate(() => document.getElementById("coach-text").textContent) : "";
    const issue = s.err.issue;
    const r = { level: lv, label, want, got: s.current, firstRunGot: first, issue, text: txt, shows: await showsSince(pg, tFrom), ok: s.current === want };
    out.errors.push(r);
    if (!r.ok) out.problems.push(`錯誤引導 ${lv} ${label}：預期 ${want}，實際 ${s.current}（${J(issue)}）`);
    if (errs.length) out.problems.push(`${lv} ${label} 頁面錯誤：${errs.join(" | ")}`);
    console.log(`${r.ok ? "✓" : "✗"} ${lv} ${label} → ${s.current}${first ? `（第一次 RUN 先出現 ${first}）` : ""} ${J(issue)} 「${txt}」`);
    await ctx.close();
  }
}

// ═════════ 3. 直接跳關、重新開始本關、回到前面的關卡 ═════════
if (PART === "all" || PART === "jump") {
  const { ctx, pg, errs } = await newPage();
  const rec = newRec("jump"), A = makeActor(pg, rec);
  await pg.evaluate(() => LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)));
  const step = async (label, fn) => { const tFrom = await pg.evaluate(() => Math.round(performance.now())); await fn(); await sleep(400); const s = await snap(pg);
    const r = { label, level: await pg.evaluate(() => LEVEL.id), current: s.current, queue: s.queue, shows: await showsSince(pg, tFrom), tour: await pg.isVisible("#tour") };
    out.jump.push(r); console.log(`${label} → ${r.level} 顯示 ${J(r.shows)} 佇列 ${J(r.queue)}${r.tour ? " 導覽" : ""}`); return r; };
  await step("直接進入 3-4（第一次進 Level 3）", () => pg.evaluate(() => enterSelectedLevel("3-4")));
  await A.readCards("3-4 開場");
  await step("3-4 等待一回合", async () => { await A.wait(); });
  await A.readCards("等待後");
  await step("3-4 重新開始本關", () => pg.evaluate(() => restartLevel()));
  await A.readCards("重新開始後");
  await step("回到 2-3（第一次進 Level 2）", () => pg.evaluate(() => switchLevel("2-3")));
  await A.readCards("2-3");
  await step("2-3 第一次 RUN", async () => { await A.enter(["turnLeft", "turnRight"]); await A.run(); });
  await A.readCards("2-3 RUN 後");
  await step("回到 1-4（第一次進迴圈關）", () => pg.evaluate(() => switchLevel("1-4")));
  await A.readCards("1-4");
  await step("回到 1-1（第一次進 1-1）", () => pg.evaluate(() => switchLevel("1-1")));
  await step("再進 3-1（已看過 Level 3 共通規則）", () => pg.evaluate(() => switchLevel("3-1")));
  await A.readCards("3-1");
  await step("再回 3-4（看過的開場不再出現）", () => pg.evaluate(() => switchLevel("3-4")));
  if (errs.length) out.problems.push("跳關頁面錯誤：" + errs.join(" | "));
  await ctx.close();
}

// ═════════ 4. 教師模式與教學紀錄 ═════════
if (PART === "all" || PART === "teacher") {
  const { ctx, pg, errs } = await newPage();
  const rec = newRec("teacher"), A = makeActor(pg, rec);
  const T = (label, ok, info) => { out.teacher.push({ label, ok: !!ok, info }); if (!ok) out.problems.push(`教師：${label} ${J(info || "")}`); console.log(`${ok ? "✓" : "✗"} ${label}${info ? " " + J(info) : ""}`); };
  await pg.evaluate(() => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel("1-2"); }); await sleep(500);
  await pg.click("#more-btn"); await sleep(100);
  T("學生模式：選單沒有教學開關與重設", !(await pg.isVisible("#menu-tut-toggle")) && !(await pg.isVisible("#menu-tut-reset")) && await pg.isVisible("#menu-review"));
  await pg.evaluate(() => setMenu(false));
  await pg.click("#more-btn"); await pg.click("#menu-teacher"); await pg.fill("#teacher-code", "SEA2026"); await pg.click("#teacher-ok"); await sleep(150);
  await pg.click("#more-btn"); await sleep(100);
  T("教師模式：選單出現教學開關與重設", await pg.isVisible("#menu-tut-toggle") && await pg.isVisible("#menu-tut-reset"));
  await pg.click("#menu-tut-toggle"); await pg.evaluate(() => setMenu(false)); await sleep(150);
  const fp = () => pg.evaluate(() => JSON.stringify({ s: state, done: [...completedLevelIds], un: [...unlockedLevelIds], runs: records.runCount, preds: records.predictions }));
  // 關閉後：出錯、出題都不自動出現新提示
  const seen0 = (await snap(pg)).seen.length;
  await A.enter(["pickup", "unload"]); await A.answer("default"); await A.run(); await sleep(300);
  let s = await snap(pg);
  T("關閉教學後：RUN 出錯、出題都不自動出現新提示", !s.visible && s.seen.length === seen0 && !s.enabled, { seen: s.seen });
  // 重新開啟：之後符合條件的提示照規格出現
  await pg.click("#more-btn"); await pg.click("#menu-tut-toggle"); await pg.evaluate(() => setMenu(false)); await sleep(200);
  await A.enter(["pickup"]); await A.answer("default"); await A.run(); await sleep(300);
  s = await snap(pg);
  T("重新開啟後：下一次 RUN 結束照規格出現提示", s.enabled && s.visible, { current: s.current });
  await A.readCards("開啟後");
  // 重設紀錄：遊戲進度不變
  const f0 = await fp();
  await pg.click("#more-btn"); await pg.click("#menu-tut-reset"); await pg.evaluate(() => setMenu(false));
  await pg.waitForFunction(() => SeaTutorial.snapshot().seen.length === 0 || SeaTutorial.snapshot().visible, null, { timeout: 1500 }).catch(() => {});
  s = await snap(pg);
  T("重設教學紀錄：遊戲狀態、完成與解鎖、預測紀錄不變", (await fp()) === f0, { seenAfter: s.seen });
  // 教學回顧：不改遊戲狀態、不改看過紀錄
  await A.readCards("重設後");
  const f1 = await fp(), seen1 = J((await snap(pg)).seen);
  await pg.click("#more-btn"); await pg.click("#menu-review"); await sleep(150);
  const items = await pg.evaluate(() => [...document.querySelectorAll("#tut-review-list .tut-item")].map(b => b.dataset.tut));
  await pg.click(`#tut-review [data-tut="${items.find(x => x.startsWith("tip-")) || items[0]}"]`); await sleep(150);
  for (let i = 0; i < 10 && await pg.isVisible("#coach-ok"); i++) { await pg.click("#coach-ok"); await sleep(80); }
  T("教學回顧：遊戲狀態與看過紀錄都不變", (await fp()) === f1 && J((await snap(pg)).seen) === seen1, { items });
  // 重新整理：教學紀錄只在這次開啟的網頁裡（先讓幾張提示出現過）
  await A.enter(["backward"]); await A.answer("default"); await A.run(); await A.readCards("重新整理前");
  const seenBefore = (await snap(pg)).seen.length;
  T("重新整理前：這次網頁已經有看過的提示", seenBefore > 0, { seenBefore });
  await pg.reload(); await sleep(600);
  const after = await pg.evaluate(() => ({ seen: SeaTutorial.snapshot().seen.length, enabled: SeaTutorial.snapshot().enabled, ls: Object.keys(localStorage).filter(k => /tut|coach|seen/i.test(k)), ss: Object.keys(sessionStorage).filter(k => /tut|coach|seen/i.test(k)), teacher: document.body.dataset.mode }));
  T("重新整理網頁：教學紀錄重新開始、沒有寫入 localStorage／sessionStorage", after.seen <= 1 && after.enabled && !after.ls.length && !after.ss.length, { seenBefore, after });
  await pg.click("#more-btn").catch(() => {}); await sleep(100);
  T("重新整理後回到學生模式：看不到教師控制", !(await pg.isVisible("#menu-tut-toggle")) && !(await pg.isVisible("#menu-tut-reset")), { mode: after.teacher });
  if (errs.length) out.problems.push("教師頁面錯誤：" + errs.join(" | "));
  await ctx.close();
}

fs.mkdirSync(path.join(here, "results"), { recursive: true });
fs.writeFileSync(path.join(here, "results", `playthrough-${W}.json`), JSON.stringify(out, null, 1));
console.log(`\n問題 ${out.problems.length} 項${out.problems.length ? "：\n- " + out.problems.join("\n- ") : ""}`);
await browser.close();
process.exit(0);
