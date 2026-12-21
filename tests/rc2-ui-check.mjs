// RC2：介面與教學的真實瀏覽器檢查（互動練習、重新開始重播教學、預判降頻、Level 3 預報、預判目標標籤、航海搭檔、海洋情報、
//      霧、解纏回饋、結算與最終結局、品牌署名）
// 用法：cd tests && node rc2-ui-check.mjs [--shots 目錄] [--only 名稱]
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg("--shots", null) ? path.resolve(arg("--shots")) : null, ONLY = arg("--only", null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (process.argv.includes("--verbose")) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);
const LEVEL_ORDER_IDS = ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"]; const sleep = ms => new Promise(r => setTimeout(r, ms));
const section = (name, title) => { if (ONLY && !name.includes(ONLY)) return false; console.log(title); return true; };
async function open({ vp = { width: 1366, height: 768 }, cfg = "", mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20${cfg}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html")); await sleep(300);
  await pg.evaluate(() => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); });
  return { ctx, pg, errs };
}
const enter = async (pg, id) => { await pg.evaluate(l => enterSelectedLevel(l), id); await sleep(700); await pg.evaluate(() => { try { endTour(); } catch (e) {} }); };
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n) }); };
const fp = pg => pg.evaluate(() => JSON.stringify({ s: state, p: __T.programSpec(), r: records, l: LEVEL.id }));

// RC3-C：三個 RC2 練習已改成四個 4×4 練習 → 這一節由 rc3-check.mjs 的 practice 取代（只有 --only practice-rc2 才執行舊版）
if (ONLY === "practice-rc2" && section("practice-rc2", "C-1.（RC2 舊版）三個互動練習")) {
  const { ctx, pg, errs } = await open({ cfg: ",practice:true" });
  for (const [lv, kind] of [["1-4", "loop"], ["2-1", "current"], ["3-1", "weather"]]) {
    await pg.evaluate(l => enterSelectedLevel(l), lv); await sleep(900);
    ok(await pg.evaluate(() => SeaPractice.isOpen()), `${lv}：第一次進入自動打開「${kind}」練習`);
    await pg.evaluate(() => { try { endTour(); } catch (e) {} });   // 測試中（教學層停用）舊的開場導覽會出現在練習下面
    const f0 = await fp(pg);
    if (kind === "loop") { await pg.click("#pr-c-loop"); await pg.click("#pr-c-fwd"); await pg.click("#pr-run"); await sleep(2200);
      const t = await pg.evaluate(() => document.getElementById("pr-pass").textContent); ok(/兩次/.test(t) && /2 格/.test(t), `迴圈練習：一個前進重複兩次、前進 2 格「${t}」`); }
    if (kind === "current") { await pg.click("#pr-run"); await sleep(1000);
      const t = await pg.evaluate(() => document.getElementById("pr-pass").textContent); ok(/不改變船頭方向/.test(t), `洋流練習：說明漂移不改變船頭方向`); }
    if (kind === "weather") { const seen = []; for (let i = 0; i < 3; i++) { await pg.click("#pr-run"); await sleep(2000); seen.push(await pg.evaluate(() => document.querySelector("#pr-phases li.now, #pr-phases li:last-child.done") ? document.getElementById("pr-pass").textContent.slice(0, 1) : "")); }
      ok(J(seen) === J(["①", "②", "③"]), `天氣練習：指令 → 洋流 → 風 分三段 ${J(seen)}`); }
    await shot(pg, `rc2-practice-${kind}.png`);
    ok(await fp(pg) === f0, `${lv}：練習沒有改變正式遊戲狀態（回合、程式、紀錄）`);
    await pg.click("#pr-skip"); await sleep(100);
    ok(!(await pg.evaluate(() => SeaPractice.isOpen())) && await pg.isVisible("#mission-practice"), `${lv}：可以跳過；任務欄有「🎓 練習」可以重播`);
    await pg.click("#mission-practice"); await sleep(200);
    ok(await pg.evaluate(() => SeaPractice.isOpen()), `${lv}：按「🎓 練習」重新打開`);
    await pg.click("#pr-x"); await sleep(100);
  }
  await pg.evaluate(() => switchLevel("1-1")); await sleep(300);
  ok(!(await pg.isVisible("#mission-practice")), "1-1 沒有練習按鈕");
  await pg.evaluate(() => switchLevel("1-4")); await sleep(900);
  ok(!(await pg.evaluate(() => SeaPractice.isOpen())), "已經看過的練習不再自動打開");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("restart", "C-2. 重新開始重播本關教學（不重播其他關卡的提示）")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await enter(pg, "1-1"); await sleep(500);
  const snap = () => pg.evaluate(() => SeaTutorial.snapshot());
  let s = await snap(); ok(s.current === "guide-1-1:1", `進入 1-1：新手教學第 1 步（${s.current}）`);
  for (let k = 0; k < 2; k++) { await pg.click("#coach-ok"); await sleep(150); }
  s = await snap(); ok(s.current === "guide-1-1:3", `往下走到第 3 步（${s.current}）`);
  await pg.evaluate(() => restartLevel()); await sleep(400);
  s = await snap(); ok(s.current === "guide-1-1:1", `重新開始 1-1：新手教學從第 1 步重新提供（${s.current}）`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("pred", "B-3／C-3／C-5／C-6. 預判降頻、預判目標標籤、Level 3 預報格式")) {
  const { ctx, pg, errs } = await open();
  await enter(pg, "3-4");
  await pg.click('#btn-cards [data-btn="turnLeft"]'); await sleep(150);
  // RC3-B：取消第一次自動出題 → 第一次也只顯示「我想預判」；按了才出題（地圖上有「預判目標」標籤）
  let r = await pg.evaluate(() => ({ q: !!currentPrediction(), offer: !!document.getElementById("pred-optin") }));
  ok(!r.q && r.offer, `第一次：不自動出題，只顯示「我想預判」 ${J(r)}`);
  await pg.click("#pred-optin"); await sleep(150);
  r = await pg.evaluate(() => ({ q: !!currentPrediction(), tag: !!document.querySelector("#board .pred-tag") }));
  ok(r.q && r.tag, `按「我想預判」後出題、地圖上有「預判目標」標籤 ${J(r)}`);
  await pg.click("#pred-skip"); await pg.click("#btn-run");
  for (let k = 0; k < 60 && await pg.evaluate(() => running); k++) await sleep(100);
  await sleep(300); await pg.click('#btn-cards [data-btn="turnRight"]'); await sleep(150);
  r = await pg.evaluate(() => ({ q: !!currentPrediction(), offer: !!document.getElementById("pred-optin"), card: !document.getElementById("pred-card").hidden, run: !document.getElementById("btn-run").disabled }));
  ok(!r.q && r.offer && r.card && r.run, `之後：不自動出題，只顯示「我想預判」，RUN 可以按 ${J(r)}`);
  await pg.click("#pred-optin"); await sleep(150);
  r = await pg.evaluate(() => ({ q: !!currentPrediction(), skip: !!document.getElementById("pred-skip") }));
  ok(r.q && r.skip, `按「我想預判」才出題 ${J(r)}`);
  await shot(pg, "rc2-pred-optin.png");
  const fc = await pg.evaluate(() => ({ now: document.getElementById("fc-now").innerText.replace(/\s+/g, " "), wind: document.getElementById("fc-next").innerText.replace(/\s+/g, " "), vis: (document.getElementById("fc-vis") || {}).innerText, shown: !document.getElementById("forecast").hidden }));
  ok(fc.shown && /本回合/.test(fc.now) && /洋流/.test(fc.now) && /風/.test(fc.wind) && /(弱風|強風)/.test(fc.wind) && /視野/.test(fc.vis || ""), `Level 3 預報分成洋流、風向風力、視野 ${J(fc)}`);
  const work = await pg.evaluate(() => ({ dash: getComputedStyle(document.querySelector(".cell.work-side"), "::before").borderStyle, pred: getComputedStyle(document.querySelector(".cell.pred-target-cell") || document.body, "::before").borderStyle }));
  ok(work.dash === "dashed" && work.pred === "solid", `作業格＝黃色虛線、預判目標＝實線（不混用）${J(work)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("info", "D-3. 海洋情報：畫面中央放大卡片，不改變地圖大小、不捲動")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await enter(pg, "1-4");
  const closeAll = async () => { for (let k = 0; k < 8; k++) { const v = await pg.evaluate(() => SeaTutorial.snapshot().visible); if (!v) break; await pg.click("#coach-x"); await sleep(80); } };
  await closeAll();
  const b0 = await pg.evaluate(() => ({ w: Math.round(document.getElementById("board").getBoundingClientRect().width), y: scrollY }));
  await pg.evaluate(() => { state.cargo = [{ kind: "plastic", variant: "clean", zone: "A" }]; tutEmit("runEnd", { no: 1, turn: 1, fatal: false, completed: false, statuses: [], loops: [] }); });
  await sleep(400);
  const r = await pg.evaluate(() => { const c = document.getElementById("coach"), cr = c.getBoundingClientRect(); return { id: SeaTutorial.snapshot().current, center: c.classList.contains("center"), cx: Math.round(cr.left + cr.width / 2), cy: Math.round(cr.top + cr.height / 2), w: Math.round(document.getElementById("board").getBoundingClientRect().width), y: scrollY, img: Math.round((document.querySelector("#coach-text .info-fig img") || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height), ring: !document.getElementById("coach-ring") || document.getElementById("coach-ring").hidden }; });
  ok(r.id === "info-plastic" && r.center && Math.abs(r.cx - 683) < 20 && Math.abs(r.cy - 384) < 40, `情報卡在畫面中央 ${J(r)}`);
  ok(r.w === b0.w && r.y === b0.y && r.ring, `地圖大小與捲動位置不變、沒有高亮框 ${J({ before: b0, after: { w: r.w, y: r.y } })}`);
  ok(r.img >= 180, `插圖放大（${r.img}px）`);
  await shot(pg, "rc2-info-center.png");
  await pg.click("#coach-ok"); await sleep(150);
  ok(!(await pg.evaluate(() => SeaTutorial.snapshot().visible)), "按「繼續探索」關閉");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("fog", "D-4／D-5／D-8. 霧、解纏動畫、品牌署名")) {
  const { ctx, pg, errs } = await open();
  await enter(pg, "3-3");
  const ft = await pg.evaluate(() => { for (let t = 0; t < 30; t++) { state.turns = t; if (displayEnvironment().fog) { renderBoard(); return t; } } return -1; });
  const f = await pg.evaluate(() => { const st = getComputedStyle(document.querySelector("#game-screen .board-stage"), "::after"); const hidden = fogHiddenIds(); const imgs = [...document.querySelectorAll("#board [data-wid]")].map(e => +e.dataset.wid);
    return { fog: document.body.dataset.fog, layer: st.content !== "none" && st.pointerEvents === "none", leak: [...hidden].filter(id => imgs.includes(id)), shipVisible: !!document.querySelector("#board .ship-img") }; });
  ok(ft >= 0 && f.fog === "1" && f.layer && !f.leak.length && f.shipVisible, `起霧：有霧層、不攔截點擊、看不見的海廢沒有畫在地圖上、小船清楚 ${J(f)}`);
  await shot(pg, "rc2-fog.png");
  // 解纏成功動畫（【人工】把一個纏住的塑膠袋放在小船右側）
  await enter(pg, "3-4");
  await pg.evaluate(() => { state.ship = { x: 4, y: 6, dir: "up" }; const w = state.bottles.find(b => b[2] === "plastic"); w[0] = 5; w[1] = 6; w.entangled = true; renderBoard(); });
  await pg.click('#btn-cards [data-btn="untangle"]'); if (await pg.isVisible("#pred-skip")) await pg.click("#pred-skip");
  await pg.click("#btn-run");
  const tip = await pg.waitForSelector(".untangle-tip", { timeout: 8000 }).then(() => true).catch(() => false);
  ok(tip, "【人工】解纏成功：小船右側那一格出現「🪢 解開了！」");
  for (let k = 0; k < 60 && await pg.evaluate(() => running); k++) await sleep(100);
  const brand = await pg.evaluate(() => [...document.querySelectorAll(".brand-sign")].map(e => e.className.replace("brand-sign ", "") + ":" + e.textContent));
  ok(brand.length === 3 && brand.every(b => b.endsWith("MADE BY CHO BEAN")), `首頁、關卡地圖、遊戲頁面都有「MADE BY CHO BEAN」${J(brand)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

if (section("ending", "E. 通關角色、Level 完成、最終結局（15 關都完成才出現）、開場劇情")) {
  const { ctx, pg, errs } = await open();
  await pg.evaluate(() => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); refreshLevelOptions();   /* RC3-A2：教師模式的通關不計入學生進度 → 用學生模式（全部解鎖）測徽章與結局 */ });
  const settle = id => pg.evaluate(id => { switchLevel(id); setMainScreen("game"); state.completed = true; state.completedAtRun = 3; state.completedStats = { turns: 5, swaps: 2, execs: 12 }; openSettlement();
    const r = { cheer: document.getElementById("settle-cheer").textContent, cap: !!document.getElementById("settle-captain"), run: document.getElementById("settle-run").textContent, levelDone: document.getElementById("settle-dlg").classList.contains("is-level-done") };
    document.getElementById("settle-dlg").hidden = true; return r; }, id);
  let r = await settle("2-1");
  ok(r.cap && r.cheer.length > 4, `小關卡通關：女船長＋一句肯定「${r.cheer}」`);
  ok(/共 5 回合＝RUN 3 次＋等待 2 次/.test(r.run), `統計定義寫清楚：「${r.run}」`);
  // 只完成 3-5（其他關沒完成）→ 不是最終結局
  r = await settle("3-5"); await sleep(1500);
  ok(!(await pg.isVisible("#ending-dlg")), "只完成 3-5：不顯示最終結局");
  for (const id of LEVEL_ORDER_IDS.filter(x => x !== "3-5")) r = await settle(id);
  ok(r.levelDone && /恭喜完成/.test(r.cheer), `Level 五關第一次全部完成：較大的歡呼角色與下一站的話「${r.cheer}」`);
  await sleep(1600);
  const e = await pg.evaluate(() => { const d = document.getElementById("ending-dlg"); return d && !d.hidden ? { txt: d.innerText.replace(/\s+/g, " "), badges: d.querySelectorAll(".ending-badges img").length } : null; });
  ok(e && /15／15 任務完成/.test(e.txt) && /謝謝你，海洋守護者/.test(e.txt) && /想得開，解得來/.test(e.txt) && /守護海洋的行動才剛剛開始/.test(e.txt) && /MADE BY CHO BEAN/.test(e.txt) && e.badges === 3, `15 關全部完成：最終結局（三枚徽章、15／15、祝賀、署名）${J(e && { badges: e.badges })}`);
  await shot(pg, "rc2-ending.png");
  await pg.click("#ending-map"); await sleep(200);
  ok(await pg.isVisible("#level-screen"), "最終結局「返回海洋任務地圖」");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
if (section("story", "E-4. 開場劇情：第一次按 START、可跳過、可重新觀看")) {
  const { ctx, pg, errs } = await open({ cfg: ",story:true" });
  await pg.click("#home-start"); await sleep(400);
  ok(await pg.evaluate(() => SeaStory.isOpen()) && await pg.isVisible("#level-screen"), "第一次 START：到關卡地圖並播放開場劇情");
  const titles = [];
  for (let k = 0; k < 4; k++) { titles.push(await pg.evaluate(() => document.getElementById("story-title").textContent)); if (k === 2) await shot(pg, "rc2-story.png"); await pg.click("#story-next"); await sleep(150); }
  ok(titles.length === 4 && titles.every((t, i) => t.startsWith(["第一幕", "第二幕", "第三幕", "第四幕"][i])) && !(await pg.evaluate(() => SeaStory.isOpen())), `四幕依序、最後「出發！」關閉 ${J(titles)}`);
  await pg.click("#level-home"); await sleep(150); await pg.click("#home-start"); await sleep(300);
  ok(!(await pg.evaluate(() => SeaStory.isOpen())), "第二次 START 不再自動播放");
  await pg.click("#level-story"); await sleep(150);
  ok(await pg.evaluate(() => SeaStory.isOpen()), "關卡地圖「📖 故事」可以重新觀看");
  await pg.click("#story-skip"); await sleep(100);
  ok(!(await pg.evaluate(() => SeaStory.isOpen())), "可以跳過");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
await browser.close();
if (fails.length) { console.log("失敗項目：\n" + fails.map(f => "  - " + f).join("\n")); process.exit(1); }
console.log("結果：全部通過");
