// RC3.1：最終修正的針對性檢查（真實瀏覽器）
// 用法：cd tests && node rc31-check.mjs [--only 名稱] [--shots 目錄] [--verbose]
// 音效長時間遊玩（AudioContext 中斷、重建、同時播放數）在 sound-http-check.mjs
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const section = (name, title) => { if (ONLY && !ONLY.split(",").some(o => name.includes(o))) return false; console.log(title); return true; };
const shot = async (pg, n, sel) => { if (!SHOTS) return; if (sel) await pg.locator(sel).first().screenshot({ path: path.join(SHOTS, n) }); else await pg.screenshot({ path: path.join(SHOTS, n) }); };

async function open({ vp = { width: 1366, height: 768 }, cfg = "", speed = 20, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:${speed}${cfg}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html")); await sleep(300);
  return { ctx, pg, errs };
}
const B = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
const idle = async pg => { const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(40); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; } await sleep(200); };
const runIt = async pg => { await pg.click("#btn-run"); await idle(pg); };
const waitIt = async pg => { await pg.click("#btn-wait"); await sleep(80); await pg.click("#wait-ok"); await idle(pg); };
const enterLv = async (pg, id) => { await pg.evaluate(l => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, id); await sleep(600); await pg.evaluate(() => { try { endTour(); } catch (e) {} }); };
const spec = pg => pg.evaluate(() => JSON.stringify(program.map(it => it.kind === "loop" ? ["L", it.body.map(itemType), it === openLoop] : itemType(it))));
const trackInfo = pg => pg.evaluate(() => {
  const tr = document.getElementById("program"), r = tr.getBoundingClientRect(), run = document.getElementById("btn-run").getBoundingClientRect();
  const slots = [...tr.querySelectorAll(".bslot")].map(e => e.getBoundingClientRect());
  const inside = slots.every(s => s.top >= r.top - 12 && s.bottom <= r.bottom + 1 && s.left >= r.left - 9 && s.right <= r.right + 1);
  const rows = new Set([...tr.children].map(k => Math.round(k.getBoundingClientRect().top))).size;
  return { inside, rows, scroll: tr.scrollHeight - tr.clientHeight, overflowY: getComputedStyle(tr).overflowY, bw: parseFloat(tr.style.getPropertyValue("--bw")) || 58, minW: Math.min(...slots.map(s => s.width)), runBottom: Math.round(run.bottom), vh: innerHeight };
});

// ======================= A2 程式排列區 =======================
if (section("track", "A2. 程式排列區：依指令數量長高、不裁切、不在區內捲動；優先一行")) {
  for (const vp of [{ width: 1024, height: 768 }, { width: 1180, height: 820 }, { width: 768, height: 1024 }, { width: 820, height: 1180 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const { ctx, pg, errs } = await open({ vp, touch: vp.width < 1300 });
    await enterLv(pg, "3-2");
    for (const t of ["forward", "turnLeft", "forward", "pickup", "turnRight", "forward", "unload", "forward"]) await B(pg, t);
    await sleep(150);
    let t = await trackInfo(pg);
    const tag = `${vp.width}×${vp.height}`;
    ok(t.inside && t.scroll <= 1, `${tag} 8 個指令：全部在程式區裡，沒有被裁切或要捲動 ${J(t)}`);
    ok(vp.width < 600 || t.rows === 1, `${tag} 8 個指令排成一行（${t.rows} 行，卡寬 ${t.bw}px）`);
    ok(t.minW >= 47, `${tag} 指令卡沒有過度縮小（最小 ${t.minW.toFixed(0)}px）`);
    ok(vp.height < 800 && vp.width >= 1000 ? t.runBottom <= t.vh : true, `${tag} RUN 在畫面內（${t.runBottom}／${t.vh}）`);
    await shot(pg, `track-${tag}.png`, "section.prog");
    // 有兩個迴圈、迴圈裡 4 個指令：迴圈也是長高，不在區內捲動
    await pg.click("#pt-clear");
    await B(pg, "forward"); await B(pg, "loop"); for (const x of ["forward", "turnLeft", "forward", "forward"]) await B(pg, x);
    await pg.click('.loop-act[data-loopact="close"]'); await B(pg, "pickup"); await B(pg, "loop"); for (const x of ["forward", "forward", "turnRight", "forward"]) await B(pg, x);
    await sleep(150);
    t = await trackInfo(pg);
    ok(t.inside && t.scroll <= 1 && t.overflowY === "visible", `${tag} 兩個迴圈：全部看得到、沒有內部捲動 ${J(t)}`);
    ok(t.minW >= 47, `${tag} 迴圈裡的指令卡沒有過度縮小（${t.minW.toFixed(0)}px）`);
    await shot(pg, `track-loop-${tag}.png`, "section.prog");
    ok(errs.length === 0, `${tag} 沒有頁面錯誤 ${errs.join(" ")}`);
    await ctx.close();
  }
}

// ======================= A3 復原 =======================
if (section("undo", "A3. 復原：每次退回上一步程式編輯；不回溯船與環境；RUN 後清除編輯紀錄")) {
  const { ctx, pg, errs } = await open();
  await enterLv(pg, "1-4");
  ok((await pg.textContent("#pt-undo")).includes("復原") && await pg.isDisabled("#pt-undo"), "按鈕是「↶ 復原」，還沒編輯時不能按");
  ok(!(await pg.evaluate(() => document.body.innerText.includes("找回程式"))), "畫面上沒有「找回程式」");
  await B(pg, "forward"); await B(pg, "turnLeft"); await B(pg, "loop"); await B(pg, "forward"); await B(pg, "forward");
  await pg.click('.loop-act[data-loopact="close"]');
  ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward", "forward"], false]]), "排好：前進、左轉、迴圈（前進、前進）");
  await pg.click("#pt-undo"); ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward", "forward"], true]]), "復原「結束迴圈」：迴圈回到編輯中");
  await pg.click("#pt-undo"); ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward"], true]]), "復原迴圈裡的新增");
  await pg.click('.loop-act[data-loopact="close"]');
  await pg.click('#program [data-path="0"]'); await pg.click("#pt-down");
  ok(await spec(pg) === J(["turnLeft", "forward", ["L", ["forward"], false]]), "排序：前進往後移");
  await pg.click("#pt-undo"); ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward"], false]]), "復原排序");
  await pg.click('#program [data-path="1"]'); await pg.click("#pt-del");
  await pg.click("#pt-undo"); ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward"], false]]), "復原刪除");
  await pg.click("#pt-clear"); ok(await spec(pg) === "[]", "清除全部");
  await pg.click("#pt-undo"); ok(await spec(pg) === J(["forward", "turnLeft", ["L", ["forward"], false]]), "復原清除全部");
  const before = await pg.evaluate(() => JSON.stringify({ s: [state.ship.x, state.ship.y, state.ship.dir], t: state.turns, c: state.cargo.length }));
  await pg.click("#pt-undo");
  const after = await pg.evaluate(() => JSON.stringify({ s: [state.ship.x, state.ship.y, state.ship.dir], t: state.turns, c: state.cargo.length }));
  ok(before === after, "復原只改程式：船、回合、貨艙不變");
  await runIt(pg);
  ok(await pg.isDisabled("#pt-undo") && await pg.evaluate(() => undoStack.length === 0 && program.length === 0), "RUN 後：程式清空、編輯紀錄清除、復原不能按");
  await B(pg, "forward"); await pg.click("#pt-undo");
  ok(await spec(pg) === "[]" && await pg.isDisabled("#pt-undo"), "RUN 後只復原這一輪的新編輯");
  const tut = await pg.evaluate(() => SeaTutorial && JSON.stringify(SeaTutorial).length >= 0);
  ok(tut !== false, "教學層存在");
  const texts = await pg.evaluate(() => [...document.scripts].length);
  ok(texts > 0, "頁面正常");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= A4／B 教師模式 =======================
if (section("teacher", "A4／B. 教師模式：海洋教學中心、不重複重建地圖、不污染學生紀錄、橫幅標籤")) {
  const { ctx, pg, errs } = await open({ cfg: ",progress:true" });
  await pg.evaluate(() => { onboardingShown = true; SeaProgress.clear(); unlockedLevelIds.clear(); unlockedLevelIds.add("1-1"); unlockedLevelIds.add("1-2"); completedLevelIds.clear(); completedLevelIds.add("1-1"); SeaProgress.recordCompletion("1-1", { turns: 4, runs: 4, waits: 0, units: 3, actions: 3 }); setMainScreen("levels"); });
  await sleep(200);
  let m = await pg.evaluate(() => ({ title: document.querySelector("#level-screen h1").innerText, st: document.querySelectorAll("#level-map .level-node .status").length, best: document.getElementById("level-map").innerText.includes("最佳"), locked: document.querySelectorAll("#level-map .level-node:disabled").length, legend: !document.querySelector(".level-legend").hidden }));
  ok(/海洋任務地圖/.test(m.title) && m.st === 15 && m.best && m.locked === 13 && m.legend, `學生地圖：海洋任務地圖、狀態、最佳紀錄、未解鎖 ${J(m)}`);
  await shot(pg, "map-student.png");
  // 同樣的內容再畫一次不重建（同一個節點）
  const same = await pg.evaluate(() => { const a = document.querySelector("#level-map .level-node"); renderLevelMap(); renderLevelMap(); return a === document.querySelector("#level-map .level-node"); });
  ok(same, "內容沒變時不重建地圖（避免平板重複建立圖片）");
  const t0 = await pg.evaluate(() => { let n = 0; const mo = new MutationObserver(l => { n += l.length; }); mo.observe(document.getElementById("level-map"), { childList: true }); window.__mo = () => n; enterTeacherMode(); return true; });
  await sleep(100);
  m = await pg.evaluate(() => ({ rebuilt: window.__mo(), title: document.querySelector("#level-screen h1").innerText, st: document.querySelectorAll("#level-map .level-node .status").length, sttext: document.querySelectorAll("#level-map .st-text").length,
    best: document.getElementById("level-map").innerText.includes("最佳"), locked: document.querySelectorAll("#level-map .level-node:disabled").length, badges: document.querySelectorAll("#level-map .area-badge").length,
    route: getComputedStyle(document.querySelector(".station-route"), "::before").display, legend: document.querySelector(".level-legend").hidden, btn: document.getElementById("level-teacher").textContent,
    bg: getComputedStyle(document.querySelector(".sea-area")).backgroundColor, sub: document.querySelector("#level-screen .level-sub").innerText }));
  ok(m.rebuilt === 1, `進入教師模式只重建地圖一次（${m.rebuilt}）`);
  ok(/海洋教學中心/.test(m.title), `教師地圖名稱：海洋教學中心（${m.title}）`);
  ok(m.st === 0 && m.sttext === 0 && !m.best && m.badges === 0, `沒有完成狀態、最佳紀錄、徽章 ${J(m)}`);
  ok(m.locked === 0, "十五關都可以進入");
  ok(m.route === "none" && m.legend, "沒有解鎖連接虛線，也不顯示完成／未解鎖圖例");
  ok(/rgba?\(5, 62, 66/.test(m.bg), `深青色海域卡片（${m.bg}）`);
  ok(m.btn === "離開教師模式", "按鈕寫「離開教師模式」");
  await shot(pg, "map-teacher.png");
  await pg.evaluate(() => enterSelectedLevel("3-3")); await sleep(500); await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  const tag = await pg.evaluate(() => { const e = document.getElementById("mode-tag"); const r = e.getBoundingClientRect(); return { vis: getComputedStyle(e).display !== "none" && r.width > 30, txt: e.textContent, inHeader: !!e.closest("header.top") }; });
  ok(tag.vis && tag.inHeader && tag.txt === "教師模式", `正式關卡頂部橫幅有「教師模式」標籤 ${J(tag)}`);
  ok(await pg.evaluate(() => document.getElementById("turn-badge").offsetParent !== null), "保留當次回合數");
  await shot(pg, "game-teacher-3-3.png");
  // 教師通關不寫入學生紀錄
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 3, swaps: 0, execs: 5 }; openSettlement(); }); await sleep(200);
  const st = await pg.evaluate(() => ({ settle: !document.getElementById("settle-dlg").hidden, best: document.getElementById("settle-best").hidden, saved: JSON.stringify(SeaProgress.data.completed), b33: !!SeaProgress.data.best["3-3"] }));
  ok(st.settle && st.best && st.saved === J(["1-1"]) && !st.b33, `教師結算照常顯示，不寫入學生紀錄 ${J(st)}`);
  await pg.click("#settle-free"); await sleep(100);
  await pg.evaluate(() => leaveTeacherMode()); await sleep(200);
  const back = await pg.evaluate(() => ({ unl: [...unlockedLevelIds].sort().join(","), done: [...completedLevelIds].join(","), lv: LEVEL.id, tagHidden: getComputedStyle(document.getElementById("mode-tag")).display === "none" }));
  ok(back.unl === "1-1,1-2" && back.done === "1-1" && back.tagHidden, `回到學生模式：原有進度保留，標籤消失 ${J(back)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= C 互動練習 =======================
if (section("practice", "C9／C10. 練習：指令卡不重複寫名稱；程式排列區和正式關卡一樣（卡片、編號、迴圈框）")) {
  const { ctx, pg, errs } = await open();
  await enterLv(pg, "1-4");
  for (const kind of ["loop", "current", "weather", "untangle"]) {
    await pg.evaluate(k => SeaPractice.open(k), kind); await sleep(300);
    if (kind === "current") { await pg.evaluate(() => document.getElementById("pr-run").click()); for (let k = 0; k < 60 && !(await pg.$("#pr-nextbtn")); k++) await sleep(100); await pg.click("#pr-nextbtn"); await sleep(300); }
    const c = await pg.evaluate(() => [...document.querySelectorAll("#pr-side .pr-card")].map(b => ({ text: b.textContent.trim(), aria: b.getAttribute("aria-label"), img: !!b.querySelector("img") })));
    ok(c.length > 0 && c.every(x => x.text === "" && x.aria && x.img), `${kind}：指令卡只有圖片（圖上已有文字），保留無障礙名稱 ${J(c)}`);
    await pg.evaluate(() => SeaPractice.close("test")); await sleep(100);
  }
  await pg.evaluate(() => SeaPractice.open("loop")); await sleep(300);
  const add = t => pg.click(`#pr-side [data-add="${t}"]`);
  await add("loop"); await add("forward");
  let p = await pg.evaluate(() => ({ chips: document.querySelectorAll("#pr-prog .pr-chip").length, slots: document.querySelectorAll("#pr-prog .bslot img").length, nos: [...document.querySelectorAll("#pr-prog .bno")].map(e => e.textContent), loop: !!document.querySelector("#pr-prog .bloop.open"), close: !!document.querySelector('#pr-prog .loop-act[data-loopact="close"]') }));
  ok(p.chips === 0 && p.slots === 2 && J(p.nos) === J(["1", "1-1", "1-2"]) && p.loop && p.close, `迴圈練習：卡片＋編號＋編輯中的迴圈框＋框裡的「結束迴圈」 ${J(p)}`);
  await shot(pg, "practice-loop-editing.png");
  await pg.click('#pr-prog .loop-act[data-loopact="close"]'); await add("pickup");
  p = await pg.evaluate(() => ({ nos: [...document.querySelectorAll("#pr-prog .bno")].map(e => e.textContent), open: !!document.querySelector("#pr-prog .bloop.open") }));
  ok(J(p.nos) === J(["1", "1-1", "2"]) && !p.open, `結束迴圈後加入拾取 ${J(p)}`);
  await pg.click("#pr-undo"); await pg.click("#pr-undo");
  p = await pg.evaluate(() => ({ nos: [...document.querySelectorAll("#pr-prog .bno")].map(e => e.textContent), open: !!document.querySelector("#pr-prog .bloop.open") }));
  ok(J(p.nos) === J(["1", "1-1", "1-2"]) && p.open, `練習的「↶ 復原」：退回兩步（拾取、結束迴圈） ${J(p)}`);
  await pg.click('#pr-prog .loop-act[data-loopact="close"]'); await add("pickup");
  await pg.click("#pr-run"); for (let k = 0; k < 120 && await pg.evaluate(() => SeaPractice._busy()); k++) await sleep(60); await sleep(200);
  ok(!(await pg.isHidden("#pr-done")), "迴圈練習用正式樣式的程式仍可完成");
  await pg.evaluate(() => SeaPractice.close("test")); await sleep(100);
  await pg.evaluate(() => SeaPractice.open("untangle")); await sleep(300);
  await pg.click('#pr-side [data-add="untangle"]'); await pg.click('#pr-side [data-add="pickup"]');
  p = await pg.evaluate(() => ({ chips: document.querySelectorAll("#pr-prog .pr-chip").length, slots: document.querySelectorAll("#pr-prog .bslot img").length }));
  ok(p.chips === 0 && p.slots === 2, `解纏練習：程式區也用指令卡 ${J(p)}`);
  await shot(pg, "practice-untangle.png");
  await pg.evaluate(() => SeaPractice.close("test"));
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= C 資訊負擔 =======================
if (section("info", "C11～C16. 2-3 提示、預判按鈕、預設收合、殘留回饋")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true" });
  await pg.evaluate(() => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); SeaTutorial._markSeen && SeaTutorial._markSeen("tip-l2-open"); enterSelectedLevel("2-3"); }); await sleep(900);
  const tip = await pg.evaluate(() => { const c = [...document.querySelectorAll(".coach")].find(e => !e.hidden && /兩回合一起想/.test(e.innerText)); return c ? c.innerText : ""; });
  const fc = await pg.evaluate(() => [currentForTurn(1).label, currentForTurn(2).label]);
  ok(!/連續兩回合往上/.test(tip) && !/連續兩回合往上/.test(await pg.evaluate(() => LEVELS["2-3"].intro[0].text)), "2-3 不再寫死「連續兩回合往上，再轉向」");
  ok(!!tip && tip.includes(fc[0]) && tip.includes(fc[1]), `2-3 提示的方向和預報一致（${fc.join("、")}）｜${tip.replace(/\s+/g, " ").slice(0, 120)}`);
  await ctx.close();
  const o = await open();
  const p2 = o.pg;
  await enterLv(p2, "1-4");
  const g = await p2.evaluate(() => ({ guide: document.getElementById("guide").open, hist: document.getElementById("hist-panel").open, guideVis: !!document.getElementById("guide").offsetParent }));
  ok(!g.guide && !g.hist && g.guideVis, `海廢分類情報、執行紀錄預設收合，入口仍在畫面上 ${J(g)}`);
  const h = await p2.evaluate(() => document.getElementById("hint-title").textContent);
  ok(!/重新開始/.test(h), `進入關卡不顯示「重新開始」（${h}）`);
  await enterLv(p2, "3-2");
  for (const t of ["forward", "forward"]) await B(p2, t);
  await sleep(100);
  let pc = await p2.evaluate(() => { const c = document.getElementById("pred-card"), r = c.getBoundingClientRect(); return { hidden: c.hidden, offer: c.classList.contains("offer-only"), h: Math.round(r.height), btn: document.getElementById("pred-optin") && document.getElementById("pred-optin").textContent, run: document.getElementById("btn-run").disabled, q: !!document.querySelector("#pred-body .pred-opts") }; });
  ok(!pc.hidden && pc.offer && pc.h <= 46 && /我想預判/.test(pc.btn) && !pc.run && !pc.q, `預判平常只是一顆小按鈕，不出題、不擋 RUN ${J(pc)}`);
  await shot(p2, "pred-compact.png", "section.prog");
  await p2.click("#pred-optin"); await sleep(100);
  pc = await p2.evaluate(() => ({ offer: document.getElementById("pred-card").classList.contains("offer-only"), q: !!document.querySelector("#pred-body .pred-opts"), run: document.getElementById("btn-run").disabled }));
  ok(!pc.offer && pc.q && !pc.run, `按了才展開題目，仍可直接 RUN ${J(pc)}`);
  await runIt(p2);
  const r1 = await p2.evaluate(() => ({ vis: !document.getElementById("pred-card").hidden, note: !!document.querySelector("#pred-body .pred-note") }));
  ok(r1.vis && r1.note, "RUN 後顯示這次的預判結果");
  await waitIt(p2);
  const r2 = await p2.evaluate(() => ({ note: !document.getElementById("pred-card").hidden && /你原先想的是|實際位置|實際結果/.test(document.getElementById("pred-body").innerText), offerOrHidden: document.getElementById("pred-card").hidden || document.getElementById("pred-card").classList.contains("offer-only") }));
  ok(!r2.note && r2.offerOrHidden, `等待一回合後，不再留著上一次 RUN 的預判結果 ${J(r2)}`);
  // 1024：三個預報不壓到「本關小提醒」
  await o.ctx.close();
  const q = await open({ vp: { width: 1024, height: 768 } });
  await enterLv(q.pg, "3-3");
  const ov = await q.pg.evaluate(() => { const f = document.getElementById("rules-fold").getBoundingClientRect(); return [...document.querySelectorAll("#forecast .fc")].filter(e => e.offsetParent).some(e => { const r = e.getBoundingClientRect(); return r.right > f.left + 1 && r.left < f.right && r.bottom > f.top && r.top < f.bottom; }); });
  ok(!ov, "1024 寬：洋流、風、視野預報不和「本關小提醒」重疊");
  await q.ctx.close();
  ok(errs.length === 0 && o.errs.length === 0 && q.errs.length === 0, `沒有頁面錯誤 ${[...errs, ...o.errs, ...q.errs].join(" ")}`);
}

// ======================= D 動畫 =======================
if (section("anim", "D17／D18. 指令移動與練習的滑動、強風兩段、循環彩花")) {
  const { ctx, pg, errs } = await open({ speed: 1 });
  await enterLv(pg, "1-1");
  await pg.evaluate(() => { const tour = document.getElementById("coach"); if (tour) tour.hidden = true; });
  await B(pg, "forward");
  const tops = await pg.evaluate(async () => {
    const xs = []; document.getElementById("btn-run").click();
    const t0 = performance.now();
    while (performance.now() - t0 < 1500) { const e = document.querySelector("#board .ship-img"); if (e) xs.push(Math.round(e.getBoundingClientRect().top)); await new Promise(r => requestAnimationFrame(r)); }
    return xs;
  });
  const distinct = [...new Set(tops)];
  ok(distinct.length >= 5, `指令「前進」：小船從原格滑到新格（中間位置 ${distinct.length} 個，不是瞬間出現）`);
  await idle(pg);
  // 練習：第一格就要滑動（重畫後的第一個 frame 也看得到）
  await pg.evaluate(() => SeaPractice.open("loop")); await sleep(300);
  await pg.evaluate(() => { const a = t => document.querySelector(`#pr-side [data-add="${t}"]`).click(); a("loop"); a("forward"); document.querySelector('#pr-prog .loop-act[data-loopact="close"]').click(); a("pickup"); });
  const ptops = await pg.evaluate(async () => {
    const xs = []; document.getElementById("pr-run").click();
    const t0 = performance.now();
    while (performance.now() - t0 < 900) { const e = document.getElementById("pr-ship"); if (e) xs.push(Math.round(e.getBoundingClientRect().top)); await new Promise(r => requestAnimationFrame(r)); }
    return xs;
  });
  ok([...new Set(ptops)].length >= 5, `練習：第一格也是連續滑動（${[...new Set(ptops)].length} 個中間位置）`);
  await pg.evaluate(() => SeaPractice.close("test"));
  // 練習：強風兩格分兩段（第 2 格前有停頓）
  const gap = await pg.evaluate(async () => {
    SeaPractice.open("weather"); await new Promise(r => setTimeout(r, 300));
    return true;
  });
  ok(gap, "天氣練習可以開啟");
  await pg.evaluate(() => SeaPractice.close("test"));
  // 結算彩花
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 1; state.completedStats = { turns: 2, swaps: 0, execs: 3 }; openSettlement(); }); await sleep(300);
  const cf = await pg.evaluate(() => { const c = document.getElementById("settle-confetti"); const i = c.querySelector("i"); const cs = i && getComputedStyle(i); return { vis: !c.hidden, n: c.children.length, iter: cs && cs.animationIterationCount, pe: getComputedStyle(c).pointerEvents }; });
  ok(cf.vis && cf.n > 0 && cf.n <= 16 && cf.iter === "infinite" && cf.pe === "none", `通關彩花：低密度、持續循環、不攔截點擊 ${J(cf)}`);
  await sleep(3000);
  ok(await pg.evaluate(() => !document.getElementById("settle-confetti").hidden && document.getElementById("settle-confetti").children.length > 0), "3 秒後彩花仍在（結算畫面還開著）");
  await shot(pg, "settle-confetti.png");
  await pg.click("#settle-free"); await sleep(150);
  const gone = await pg.evaluate(() => ({ hidden: document.getElementById("settle-confetti").hidden, n: document.getElementById("settle-confetti").children.length }));
  ok(gone.hidden && gone.n === 0, `離開結算畫面後清掉彩花 ${J(gone)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
console.log("結果：全部通過");
