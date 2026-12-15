// 階段 4.3A：Level 1 改用共用按鈕編輯器的測試（真實點擊）
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node level1-check.mjs [--shots 目錄]
import { chromium } from "playwright";
import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const args = process.argv.slice(2), SHOTS = args.includes("--shots") ? path.resolve(args[args.indexOf("--shots") + 1]) : null;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails.push(msg); console.log("  ✗ " + msg); } };
const J = v => JSON.stringify(v);
async function open(level, vp = { width: 1366, height: 768 }, mobile = false) {
  const ctx = await browser.newContext({ viewport: vp, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:20};" });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html"));
  await pg.evaluate(l => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, level);
  await pg.waitForTimeout(500); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  return { ctx, pg, errs };
}
const click = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
const clear = pg => pg.evaluate(() => { program = []; openLoop = null; selIdx = null; invalidatePendingPrediction(); renderCards(); });
async function run(pg) {
  await pg.click("#btn-run");
  const t0 = Date.now(); while (Date.now() - t0 < 30000) { await pg.waitForTimeout(30); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  if (await pg.isVisible("#settle-free")) await pg.click("#settle-free");
}
const ui = pg => pg.evaluate(() => ({
  input: document.body.dataset.input, units: cardCount(program), count: document.getElementById("prog-count").textContent, spec: __T.programSpec(),
  run: !document.getElementById("btn-run").disabled, runLock: !!document.getElementById("run-lock").offsetParent, loopLock: !!document.getElementById("loop-lock").offsetParent,
  btns: [...document.querySelectorAll("#btn-cards .bcard")].filter(b => b.offsetParent).map(b => b.dataset.btn),
  wait: !!document.getElementById("btn-wait").offsetParent, hand: !!document.querySelector(".b-hand").offsetParent, swap: !!document.getElementById("btn-swap").offsetParent,
  cmdBox: !!document.querySelector(".b-cmd").offsetParent }));
const state = pg => pg.evaluate(() => ({ ship: cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir, cargo: state.cargo.map(c => c.kind), bottles: state.bottles.map(w => cellName(w[0], w[1])).sort(), delivered: state.delivered, turns: state.turns }));

// ── 1、2. 五個關卡的按鈕、隱藏的舊介面 ──
console.log("1. Level 1-1～1-5：按鈕模式、隱藏舊操作");
for (const lv of ["1-1", "1-2", "1-3", "1-4", "1-5"]) {
  const { ctx, pg, errs } = await open(lv); const u = await ui(pg);
  const want = ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload", ...(lv >= "1-4" ? ["loop"] : [])];
  ok(u.input === "buttons", `${lv} 使用按鈕輸入`);
  ok(J(u.btns) === J(want), `${lv} 指令按鈕：${J(u.btns)}`);
  ok(!u.wait && !u.hand && !u.swap && !u.cmdBox, `${lv} 不顯示等待一回合、手牌、換牌、常駐指令框 ${J({ wait: u.wait, hand: u.hand, swap: u.swap, cmd: u.cmdBox })}`);
  ok(!u.btns.includes("untangle"), `${lv} 沒有解纏`);
  ok(errs.length === 0, `${lv} 沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 3. 五單位上限 ──
console.log("2. 五個指令單位上限");
{
  const { ctx, pg } = await open("1-1");
  for (const t of ["forward", "turnLeft", "forward", "pickup", "unload"]) await click(pg, t);
  let u = await ui(pg); ok(u.units === 5 && u.count === "本回合指令 5/5 已滿", `5 個單位：${u.count}`);
  await click(pg, "backward"); u = await ui(pg); ok(u.spec.length === 5, "第 6 個不加入");
  await ctx.close();
}

// ── 4、5. 1-4、1-5 迴圈編輯器、空迴圈 ──
console.log("3. 1-4、1-5 迴圈編輯器與空迴圈");
for (const lv of ["1-4", "1-5"]) {
  const { ctx, pg } = await open(lv);
  await click(pg, "loop"); let u = await ui(pg);
  ok(J(u.spec) === J([{ loop: [] }]) && u.units === 1 && !u.run && u.loopLock, `${lv} 空迴圈：佔 1 單位、不能 RUN、顯示原因`);
  await click(pg, "forward"); await click(pg, "turnLeft"); await pg.click('[data-loopact="close"]'); await click(pg, "pickup");
  u = await ui(pg);
  // RC3-B：整個迴圈只算 1 個外部單位 → 迴圈＋拾取＝2 個單位
  ok(J(u.spec) === J([{ loop: ["forward", "turnLeft"] }, "pickup"]) && u.units === 2 && u.run && !u.loopLock, `${lv} 迴圈＋拾取共 2 單位（RC3-B）、可以 RUN：${u.count}`);
  await click(pg, "loop"); u = await ui(pg); ok(u.spec.length === 3 && !u.run && u.loopLock, `${lv} 外部還有空間：可以再開迴圈；空迴圈不能 RUN`);
  await pg.click('#program [data-path="2"]'); await pg.click("#pt-del"); u = await ui(pg); ok(u.spec.length === 2 && u.run, `${lv} 刪掉空迴圈後可以 RUN`);
  await run(pg);
  const steps = await pg.evaluate(() => records.runHistory[0].steps.map(s => `${s.n}:${s.status}`));
  ok(steps.slice(0, 5).join() === "1-1:ok,1-2:ok,1-1:ok,1-2:ok,1:ok", `${lv} 迴圈照現有方式執行 2 次：${J(steps)}`);
  await ctx.close();
}

// ── 6. 純拾取、純卸載 ──
console.log("4. 只有拾取或只有卸載也能 RUN");
{
  const { ctx, pg } = await open("1-1");
  for (const t of ["pickup", "unload"]) {
    await clear(pg); await click(pg, t); const u = await ui(pg);
    ok(u.run && u.units === 1, `只有「${t}」：1 個單位、可以 RUN`);
    const before = (await state(pg)).turns; await run(pg);
    const s = await pg.evaluate(() => records.runHistory[0].steps.map(x => `${x.label}:${x.status}`));
    ok((await state(pg)).turns === before + 1 && s.length === 1 && /:warn$/.test(s[0]), `引擎照原規則判定（右側沒有目標 → 條件不成立）、算 1 回合：${J(s)}`);
  }
  await ctx.close();
}

// ── 7、8. 預判 ──
console.log("5. 預判：第一次預判鎖、改程式清掉尚未送出的預判");
{
  const { ctx, pg } = await open("1-2");
  // RC3-B：預判不自動出題、沒有第一次預判鎖；學生按「我想預判」才出題。改程式仍會清掉尚未送出的預判
  for (const t of ["forward", "unload"]) await click(pg, t);
  let p = await pg.evaluate(() => ({ has: !!currentPrediction(), offer: !!document.getElementById("pred-optin"), card: !document.getElementById("pred-card").hidden }));
  ok(!p.has && p.offer && p.card, `1-2 程式有卸載 → 不自動出題，只顯示「我想預判」${J(p)}`);
  ok((await ui(pg)).run, "沒有作答也能 RUN");
  await pg.click("#pred-optin");
  p = await pg.evaluate(() => ({ has: !!currentPrediction() }));
  ok(p.has, "按「我想預判」後出題");
  await pg.evaluate(() => answerPrediction("A")); await pg.evaluate(() => renderCards());
  await click(pg, "turnLeft");
  p = await pg.evaluate(() => ({ answer: currentPrediction() ? currentPrediction().answer : "none" }));
  ok(p.answer === null && (await ui(pg)).run, "加入指令後，尚未送出的預判被清掉（RUN 不鎖）");
  await pg.evaluate(() => answerPrediction("skip")); await pg.evaluate(() => renderCards());
  await pg.click('#program [data-path="2"]'); await pg.click("#pt-del");
  p = await pg.evaluate(() => ({ answer: currentPrediction() ? currentPrediction().answer : "none" }));
  ok(p.answer === null, "刪除指令後也會清掉（沿用 invalidatePendingPrediction）");
  await pg.evaluate(() => answerPrediction("A")); await run(pg);
  const last = await pg.evaluate(() => records.predictions.at(-1));
  ok(last && last.status === "answered" && last.predicted === "A", `送出的預判照原規則記錄：${J({ status: last && last.status, predicted: last && last.predicted, match: last && last.match })}`);
  await ctx.close();
}

// ── 9. 跨 RUN 保留狀態 ──
console.log("6. 跨 RUN 保留船、海廢、貨艙");
{
  const { ctx, pg } = await open("1-1");
  for (const t of ["forward", "turnLeft", "pickup", "turnRight", "forward"]) await click(pg, t);   // E8↑ → E7，左轉，拾取 E6? 右側
  await run(pg); const a = await state(pg);
  const prog0 = await pg.evaluate(() => program.length);
  ok(prog0 === 0, "RUN 後程式區清空");
  for (const t of ["forward", "forward"]) await click(pg, t);
  const mid = await state(pg);
  ok(J(mid) === J(a), `下一次 RUN 前，船、海廢、貨艙與上一回合結束時相同：${J(a)}`);
  await run(pg); const b = await state(pg);
  ok(b.turns === a.turns + 1 && J(b.cargo) === J(a.cargo) && J(b.bottles) === J(a.bottles), `第 2 次 RUN 從上一回合的狀態繼續：${J(b)}`);
  await ctx.close();
}

// ── 10. 撞礁重大錯誤 ──
console.log("7. 撞礁仍是重大錯誤");
{
  const { ctx, pg } = await open("1-1");
  await pg.evaluate(() => { state.ship = { x: 5, y: 7, dir: "left" }; renderBoard(); });   // E7 朝左
  for (const t of ["forward", "turnRight", "forward", "forward", "pickup"]) await click(pg, t);   // D7 → 朝上 → D6 是礁石
  await run(pg);
  const r = await pg.evaluate(() => ({ fatal: records.runHistory[0].fatal, steps: records.runHistory[0].steps.map(s => s.status), ship: cellName(state.ship.x, state.ship.y) }));
  ok(r.fatal && J(r.steps) === J(["ok", "ok", "fatal", "skipped", "skipped"]) && r.ship === "D7", `撞 D6 礁石：重大錯誤、RUN 停止、後面未執行、船留在 D7：${J(r)}`);
  await ctx.close();
}

// ── 11. 操作導覽（Level 1 不提洋流、不介紹等待） ──
console.log("8. Level 1 操作導覽");
{
  const { ctx, pg } = await open("1-1");
  await pg.evaluate(() => startTour());
  const steps = await pg.evaluate(() => tourSteps.map(s => s.sel + "|" + s.text));
  ok(steps.length === 5 && !steps.some(s => /洋流|btn-wait/.test(s)), `5 步、沒有洋流與等待：${J(steps.map(s => s.split("|")[0]))}`);
  await pg.click("#tour-skip");
  await ctx.close();
}

// ── 12. Level 2、3 輸入方式不變 ──
console.log("9. Level 2、3 不受影響");
{
  const { ctx, pg } = await open("2-1"); const u = await ui(pg);
  ok(u.input === "buttons" && u.wait && J(u.btns) === J(["forward", "backward", "turnLeft", "turnRight", "pickup", "unload"]) && u.count === "本回合指令 0/6", `Level 2（RC2-B：上限 6）：6 張按鈕＋等待一回合 ${J({ btns: u.btns, wait: u.wait, count: u.count })}`);
  await ctx.close();
  for (const lv of ["3-1", "3-4"]) {
    const o = await open(lv); const v = await ui(o.pg);
    ok(v.input === "buttons" && v.wait && !v.hand && !v.swap && !v.cmdBox, `${lv} 是按鈕輸入（有等待一回合，沒有手牌、換牌）`);   // 階段 4.4：Level 3 改成按鈕輸入
    await o.ctx.close();
  }
}

// ── 12b. 階段 4.3B：合格迴圈判定（1-4，起點 F8↑） ──
console.log("9b. 合格迴圈（C-3）：至少 1 個移動指令、兩輪順利且都有位移、沒有重大錯誤、位置改變");
{
  const { ctx, pg } = await open("1-4");
  const start = await pg.evaluate(() => cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir);
  ok(start === "F8:up", `1-4 起點是 F8↑：${start}`);
  const cases = [
    { name: "合格（前進、左轉、後退、後退）", ship: null, body: ["forward", "turnLeft", "backward", "backward"], valid: 1, used: 1, mark: "done", note: "" },
    { name: "單一前進（C-3 合格，D8↑）", ship: { x: 4, y: 8, dir: "up" }, body: ["forward"], valid: 1, used: 1, mark: "done", note: "" },
    { name: "單一左轉（合法但只轉向）", ship: null, body: ["turnLeft"], valid: 0, used: 1, mark: "nq", note: "小船兩輪都要真的移動到新位置" },
    { name: "重複轉向（左轉、左轉）", ship: null, body: ["turnLeft", "turnLeft"], valid: 0, used: 1, mark: "nq", note: "小船兩輪都要真的移動到新位置" },
    { name: "前進、後退（每輪回原地）", ship: null, body: ["forward", "backward"], valid: 0, used: 1, mark: "nq", note: "小船兩輪都要真的移動到新位置" },
    { name: "原地（左轉、右轉）", ship: null, body: ["turnLeft", "turnRight"], valid: 0, used: 1, mark: "nq", note: "小船兩輪都要真的移動到新位置" },
    { name: "有指令被海廢擋住", ship: { x: 7, y: 5, dir: "up" }, body: ["forward", "turnRight"], valid: 0, used: 1, mark: "nq", note: "小船在迴圈中遇到障礙，試著調整路線吧！" },
    { name: "第 1 輪成功、第 2 輪開出地圖（重大錯誤；RC2：B 欄上方是垃圾區，改用 C 欄）", ship: { x: 3, y: 3, dir: "up" }, body: ["forward", "forward"], valid: 0, used: 0, mark: "failed", note: "" },
  ];
  for (const c of cases) {
    await pg.evaluate(sh => { restartLevel(); if (sh) { state.ship = { ...sh }; renderBoard(); } }, c.ship);
    await click(pg, "loop"); for (const t of c.body) await click(pg, t); await pg.click('[data-loopact="close"]');
    await run(pg);
    const r = await pg.evaluate(() => ({ valid: state.loopsValid, used: state.loopsUsed, steps: records.runHistory[0].steps.filter(s => String(s.n).includes("-")).length,
      head: (document.querySelector('#program [data-path="0"]') || {}).className || "", hint: document.getElementById("hint-msg").textContent }));
    // RC3.1：RUN 後程式清空、編輯紀錄清除（不再有「找回程式」），迴圈的判定看結果說明與統計
    const passes = c.mark === "failed" ? "（重大錯誤中斷）" : `（執行 ${r.steps} 步＝${c.body.length}×2）`;
    ok(r.valid === c.valid && r.used === c.used && (c.mark === "failed" || r.steps === c.body.length * 2), `${c.name}：合格迴圈 ${r.valid}、舊計數 ${r.used} ${passes}`);
    if (c.note) ok(r.hint.includes("還不算有效迴圈") && r.hint.includes(c.note), `${c.name}：結果說明原因「${c.note}」`);
    if (c.mark === "done") ok(!r.hint.includes("還不算有效迴圈"), `${c.name}：沒有「不算」的說明`);
  }
  // 完成條件：送達足夠但沒有合格迴圈 → 不過關，提示說明條件
  await pg.evaluate(() => { restartLevel(); state.delivered = 4; state.deliveredByZone = { A: 2, B: 2 }; });
  let g = await pg.evaluate(() => ({ met: isLevelGoalMet(), deliveries: deliveriesDone() }));
  ok(g.deliveries && g.met, "RC2-B：送達 4 個、沒有合格迴圈 → 完成（迴圈改為額外挑戰）");
  await pg.evaluate(() => { state.loopsUsed = 3; }); g = await pg.evaluate(() => isLevelGoalMet());
  ok(g, "RC2-B：迴圈計數不影響完成");
  await pg.evaluate(() => { state.loopsValid = 1; }); g = await pg.evaluate(() => isLevelGoalMet());
  ok(g, "有 1 個合格迴圈 → 完成");
  // 送達已足夠、但這次的迴圈不合格 → 不過關；「還差一步」提示同時保留不合格原因（不會被覆蓋）
  await pg.evaluate(() => { restartLevel(); state.delivered = 4; state.deliveredByZone = { A: 2, B: 2 }; renderMissionStatus(); });
  await click(pg, "loop"); await click(pg, "turnLeft"); await click(pg, "turnRight"); await pg.click('[data-loopact="close"]');
  await run(pg);
  let h = await pg.evaluate(() => ({ title: document.getElementById("hint-title").textContent, msg: document.getElementById("hint-msg").textContent, completed: state.completed, valid: state.loopsValid, settle: document.getElementById("settle-dlg").open }));
  // RC2-B：迴圈不是通關條件 → 送達足夠就過關，原地迴圈仍不算有效迴圈
  ok(h.completed && h.valid === 0, `RC2-B：送達足夠＋原地迴圈：過關、迴圈不算有效迴圈 ${JSON.stringify({ title: h.title, completed: h.completed })}`);
  // 不合格迴圈之後又發生重大錯誤：重大錯誤說明後面仍有迴圈原因
  await pg.evaluate(() => { restartLevel(); });
  await click(pg, "loop"); await click(pg, "turnLeft"); await pg.click('[data-loopact="close"]'); await click(pg, "forward");   // F8↑ (左轉)×2 → 朝下；前進 → 開出地圖：重大錯誤
  await run(pg);
  h = await pg.evaluate(() => ({ title: document.getElementById("hint-title").textContent, msg: document.getElementById("hint-msg").textContent, fatal: records.runHistory[0].fatal }));
  ok(h.fatal && h.msg.includes("小船兩輪都要真的移動到新位置"), `不合格迴圈＋之後重大錯誤：重大錯誤說明後仍有迴圈原因 ${JSON.stringify({ title: h.title })}`);
  // 迴圈不合格時在程式區的標示（琥珀色虛線）
  await pg.evaluate(() => restartLevel());
  await click(pg, "loop"); await click(pg, "turnLeft"); await click(pg, "turnRight"); await pg.click('[data-loopact="close"]');
  await pg.click("#btn-run");
  await pg.waitForFunction(() => document.querySelector(".bloop.nq"), null, { timeout: 15000 }).catch(() => {});
  const nq = await pg.evaluate(() => ({ bloop: !!document.querySelector(".bloop.nq"), title: (document.querySelector('#program .bslot.nq') || {}).title || "" }));
  ok(nq.bloop && nq.title === "不算有效迴圈", `RUN 中迴圈區塊標成「不算有效迴圈」（琥珀色虛線）${JSON.stringify(nq)}`);
  if (SHOTS) { await pg.$eval("section.prog", e => e.scrollIntoView({ block: "center" })); await pg.waitForTimeout(100); await pg.screenshot({ path: path.join(SHOTS, "4.3b-1-4-loop-not-counted-1366.png") }); }
  await pg.waitForFunction(() => !running, null, { timeout: 20000 }).catch(() => {});
  await ctx.close();
}
{
  const { ctx, pg } = await open("1-5");
  const r = await pg.evaluate(() => ({ goal: !LEVEL.requireLoop && LEVEL.bonusLoop, start: cellName(state.ship.x, state.ship.y) }));
  ok(r.goal && r.start === "B8", "RC2-B：1-5 有效迴圈改為額外挑戰、起點維持 B8");
  await click(pg, "loop"); await click(pg, "backward"); await pg.click('[data-loopact="close"]');   // B8↑ 後退 → 出界：重大錯誤
  await run(pg);
  const v = await pg.evaluate(() => ({ valid: state.loopsValid, used: state.loopsUsed, fatal: records.runHistory[0].fatal }));
  ok(v.valid === 0 && v.used === 0 && v.fatal, `1-5 迴圈第 1 步就出界：重大錯誤、不算 ${JSON.stringify(v)}`);
  await ctx.close();
}

// ── 13. 版面：三種寬度 ──
console.log("10. 1366／1024／390 版面");
for (const [w, h, m] of [[1366, 768, false], [1024, 768, false], [390, 844, true]]) for (const lv of ["1-1", "1-4"]) {
  const o = await open(lv, { width: w, height: h }, m);
  const top0 = await o.pg.evaluate(() => document.getElementById("btn-run").getBoundingClientRect().top + scrollY);
  // RC3-B：迴圈整組只算 1 個單位 → 「排滿 5 個單位」＝前進、迴圈（前進、左轉、前進）、左轉、右轉、拾取
  if (lv === "1-4") { await click(o.pg, "forward"); await click(o.pg, "loop"); await click(o.pg, "forward"); await click(o.pg, "turnLeft"); await click(o.pg, "forward"); await o.pg.click('.loop-act[data-loopact="close"]'); for (const t of ["turnLeft", "turnRight", "pickup"]) await click(o.pg, t); }
  else for (const t of ["forward", "forward", "turnLeft", "forward", "pickup"]) await click(o.pg, t);
  const g = await o.pg.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const run = r("#btn-run"), tools = r("#prog-tools"), track = r("#program");
    const lp = document.querySelector(".bloop"); const l = lp && lp.getBoundingClientRect();
    return { ov: document.documentElement.scrollWidth - innerWidth, runTop: run.top + scrollY, runBelowTools: run.top >= tools.bottom - 1, loopIn: !l || (l.left >= track.left - 1 && l.right <= track.right + 1 && l.bottom <= track.bottom + 1) }; });
  const push = Math.round(g.runTop - top0);
  ok(g.ov === 0 && g.runBelowTools && g.loopIn, `${lv} ${w}：不溢出、迴圈在程式區內、RUN 在工具列下方 ${J(g)}`);
  // RC3.1-A2：程式區改成依指令數量長高（不再固定高度、在區內捲動或裁切）→ 檢查改成「最多多一行（約 80px）、RUN 仍在畫面內」
  const runBottom = await o.pg.evaluate(() => document.getElementById("btn-run").getBoundingClientRect().bottom);
  ok(push <= 90 && (w < 600 || runBottom <= h), `${lv} ${w}：排滿 5 個單位後 RUN 往下移 ${push}px（最多多一行），${w < 600 ? "手機可捲動" : `RUN 仍在畫面內（${Math.round(runBottom)}／${h}）`}`);
  if (SHOTS && lv === "1-4" && w !== 1024) { await o.pg.$eval("section.prog", e => e.scrollIntoView({ block: "center" })); await o.pg.waitForTimeout(150); await o.pg.screenshot({ path: path.join(SHOTS, `4.3a-1-4-loop-${w}.png`) }); }
  if (SHOTS && lv === "1-1" && w === 1366) { await o.pg.evaluate(() => scrollTo(0, 0)); await o.pg.screenshot({ path: path.join(SHOTS, `4.3a-1-1-${w}.png`) }); }
  ok(o.errs.length === 0, `${lv} ${w} 沒有頁面錯誤`);
  await o.ctx.close();
}

await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("結果：失敗"); process.exit(1); } else console.log("結果：全部通過");
