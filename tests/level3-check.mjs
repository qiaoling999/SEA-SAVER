// 階段 4.4A：Level 3 改用共用按鈕編輯器的測試（真實點擊）
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node level3-check.mjs [--shots 目錄]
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
const skipPred = pg => pg.evaluate(() => { if (currentPrediction() && currentPrediction().answer === null) answerPrediction("skip"); renderCards(); });
async function run(pg) {
  await pg.click("#btn-run");
  const t0 = Date.now(); while (Date.now() - t0 < 30000) { await pg.waitForTimeout(30); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  if (await pg.isVisible("#settle-free")) await pg.click("#settle-free");
}
const ui = pg => pg.evaluate(() => ({
  input: document.body.dataset.input, units: cardCount(program), count: document.getElementById("prog-count").textContent, spec: __T.programSpec(),
  run: !document.getElementById("btn-run").disabled, btns: [...document.querySelectorAll("#btn-cards .bcard")].filter(b => b.offsetParent).map(b => b.dataset.btn),
  wait: !!document.getElementById("btn-wait").offsetParent, hand: !!document.querySelector(".b-hand").offsetParent, swap: !!document.getElementById("btn-swap").offsetParent,
  cmdBox: !!document.querySelector(".b-cmd").offsetParent, predCard: !!document.querySelector("#pred-slot .pred-card.inline"), lockText: !!document.querySelector("#pred-card .pred-lock") }));

// ── 1. 五關都是按鈕輸入 ──
console.log("1. Level 3-1～3-5：按鈕輸入、等待一回合、解纏只在 3-4、3-5");
for (const lv of ["3-1", "3-2", "3-3", "3-4", "3-5"]) {
  const { ctx, pg, errs } = await open(lv); const u = await ui(pg);
  const want = ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload", ...(lv >= "3-4" ? ["untangle"] : []), "loop"];
  ok(u.input === "buttons" && J(u.btns) === J(want), `${lv} 按鈕：${J(u.btns)}`);
  ok(u.wait && !u.hand && !u.swap && !u.cmdBox, `${lv} 顯示等待一回合；不顯示手牌、換牌、常駐指令框 ${J({ wait: u.wait, hand: u.hand, swap: u.swap, cmd: u.cmdBox })}`);
  ok(errs.length === 0, `${lv} 沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 2. 五單位上限、迴圈 ──
console.log("2. 五個單位上限與迴圈（A2）");
{
  const { ctx, pg } = await open("3-2");
  // RC2-B：Level 3 上限 8 個單位
  for (const t of ["forward", "turnLeft", "forward", "pickup", "unload", "forward", "turnRight", "pickup"]) await click(pg, t);
  let u = await ui(pg); ok(u.units === 8 && u.count === "本回合 8/8 已滿", `RC2-B：8 個單位：${u.count}`);
  await click(pg, "backward"); u = await ui(pg); ok(u.spec.length === 8, "第 9 個不加入");
  await pg.evaluate(() => { program = []; openLoop = null; invalidatePendingPrediction(); renderCards(); });
  await click(pg, "loop"); await click(pg, "turnLeft"); await click(pg, "turnRight"); await pg.click('[data-loopact="close"]'); await click(pg, "pickup");
  u = await ui(pg); ok(J(u.spec) === J([{ loop: ["turnLeft", "turnRight"] }, "pickup"]) && u.units === 2, `RC3-B：迴圈（整組 1）＋拾取 1＝2 單位：${u.count}`);
  await skipPred(pg); await run(pg);
  const steps = await pg.evaluate(() => records.runHistory.find(h => !h.wait).steps.map(s => `${s.n}:${s.status}`));
  ok(steps.slice(0, 5).join() === "1-1:ok,1-2:ok,1-1:ok,1-2:ok,1:ok", `迴圈執行 2 次：${J(steps)}`);
  await ctx.close();
}

// ── 3. RC3-B：取消第一次預判鎖與自動出題；學生按「我想預判」才出題；改程式清掉未送出的預判 ──
console.log("3. 預判不自動出題、不鎖 RUN；改程式清預判");
for (const lv of ["3-1", "3-2", "3-3"]) {
  const { ctx, pg } = await open(lv);
  await click(pg, "forward");
  let u = await ui(pg);
  ok(!(await pg.evaluate(() => !!currentPrediction())) && u.run && !u.lockText && await pg.isVisible("#pred-optin"), `${lv} 排了移動指令 → 不自動出題、RUN 可以按、只顯示「我想預判」（RC3-B；舊預期：出題並鎖定）`);
  await pg.click("#pred-optin"); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => !!currentPrediction() && currentPrediction().answer === null), `${lv} 按「我想預判」才出題`);
  await click(pg, "turnLeft");
  const p = await pg.evaluate(() => currentPrediction() ? currentPrediction().answer : "none");
  u = await ui(pg); ok(p === null && u.run, `${lv} 加入指令 → 未送出的預判清掉（依新程式重新出題）、RUN 仍可按`);
  await skipPred(pg); await run(pg);
  const r = await pg.evaluate(() => ({ preds: records.predictions.length, turns: state.turns }));
  ok(r.preds === 1 && r.turns === 1, `${lv} RUN 後記錄 1 次預判（略過）`);
  await click(pg, "forward"); u = await ui(pg);
  ok(!u.lockText && (u.run || !u.predCard), `${lv} 第二回合起不再強制鎖定`);
  await ctx.close();
}

// ── 4. 等待一回合（取代換牌）：程式保留、環境推進。Stage 4.5C-2：小船也被洋流與風推動（舊預期：小船不動）──
console.log("4. 等待一回合");
{
  const { ctx, pg } = await open("3-2");
  await click(pg, "turnLeft"); await click(pg, "pickup");
  const before = await pg.evaluate(() => ({ ship: cellName(state.ship.x, state.ship.y) + state.ship.dir, wastes: state.bottles.map(w => cellName(w[0], w[1])).join(","), turns: state.turns }));
  await pg.click("#btn-wait");
  const desc = await pg.evaluate(() => document.getElementById("wait-desc").textContent);
  ok(/洋流和風/.test(desc) && /推動小船和海廢/.test(desc) && !/小船不會/.test(desc), `確認視窗說明洋流和風會推動小船和海廢：${desc}`);
  await pg.click("#wait-ok");
  await pg.waitForFunction(() => !running, null, { timeout: 20000 });
  const after = await pg.evaluate(() => ({ ship: cellName(state.ship.x, state.ship.y) + state.ship.dir, wastes: state.bottles.map(w => cellName(w[0], w[1])).join(","), turns: state.turns, waits: state.waitCount, spec: __T.programSpec(), hint: document.getElementById("hint-msg").textContent }));
  ok(after.turns === before.turns + 1 && after.waits === 1, "算 1 回合、等待次數 +1");
  ok(before.ship === "D8up" && after.ship === "E7up", `小船被洋流（→）推到 E8、再被弱風（↑）推到 E7，船頭仍朝上：${before.ship} → ${after.ship}`);
  ok(after.wastes !== before.wastes, `海廢被洋流和風推動：${before.wastes} → ${after.wastes}`);
  ok(J(after.spec) === J(["turnLeft", "pickup"]), "程式保留，沒有執行");
  ok(/洋流和風已更新/.test(after.hint), "結果欄說明洋流和風已更新");
  await ctx.close();
}

// ── 5. 解纏按鈕（3-4） ──
console.log("5. 解纏（3-4）");
{
  const { ctx, pg } = await open("3-4");
  await click(pg, "turnLeft"); await run(pg);     // F6 塑膠袋被洋流推向 G6 礁石（與 3-4-entangle-rules 相同）
  await click(pg, "turnRight"); await run(pg);
  const ent = await pg.evaluate(() => state.bottles.filter(w => w.entangled).length);
  ok(ent >= 1, `有海廢纏在礁石上：${ent}`);
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles.findIndex(w => w.entangled) }));
  await click(pg, "pickup"); await run(pg);
  let r = await pg.evaluate(() => records.runHistory.find(h => !h.wait).steps[0]);
  ok(r.status === "warn", `纏住時拾取不成立：${r.reason}`);
  await pg.evaluate(() => __T.setup({ faceWaste: state.bottles.findIndex(w => w.entangled) }));
  await click(pg, "untangle"); await click(pg, "pickup");
  const u = await ui(pg); ok(u.units === 2, "解纏、拾取各 1 單位");
  await run(pg);
  r = await pg.evaluate(() => ({ steps: records.runHistory.find(h => !h.wait).steps.slice(0, 2).map(s => `${s.label}:${s.status}`), untangles: state.untangles, cargo: state.cargo.length }));
  ok(J(r.steps) === J(["解纏:ok", "拾取:ok"]) && r.untangles === 1 && r.cargo >= 1, `解纏後可以拾取：${J(r)}`);
  await ctx.close();
}

// ── 6. 完成條件不變 ──
// Stage 4.5C-1（使用者 2026-12-07）：預判改為額外挑戰，不是通關條件；3-4 仍要解纏（舊預期：還要答對預判）
console.log("6. Level 3 完成條件（Stage 4.5C-1：預判是額外挑戰、3-4 仍需要解纏）");
{
  const { ctx, pg } = await open("3-4");
  const g = await pg.evaluate(() => { state.delivered = 99; state.deliveredByZone = { A: 9, B: 9 }; state.deliveredByKind = Object.fromEntries(Object.keys(LEVEL.goalKinds || {}).map(k => [k, 9]));
    const del = deliveriesDone(); const a = isLevelGoalMet(); state.untangles = 1; const b = isLevelGoalMet(); records.predictions.push({ status: "answered", match: true, fog: false }); const c = isLevelGoalMet(); return { del, a, b, c, req: { bonus: LEVEL.bonusPrediction, old: "requirePredictionMatch" in LEVEL, unt: !!LEVEL.requireUntangle } }; });
  ok(g.del && g.a && g.b && g.c && g.req.bonus === "env" && !g.req.old && !g.req.unt, `RC3-B：送達足夠就完成（解纏改為額外挑戰；舊預期：還要解纏）；不需要答對預判 ${J(g)}`);
  await ctx.close();
}

// ── 7. 暫停說明 ──
console.log("7. 條件不成立暫停的說明（洋流和風）");
{
  const { ctx, pg } = await open("3-2");
  await click(pg, "turnLeft"); await click(pg, "unload"); await skipPred(pg);
  await pg.click("#btn-run");
  await pg.waitForSelector("#btn-continue:not([hidden])", { timeout: 15000 });
  const h = await pg.evaluate(() => document.getElementById("hint-msg").textContent);
  ok(/洋流和風仍會作用一次/.test(h), `暫停說明：${h.slice(-40)}`);
  await pg.click("#btn-continue"); await pg.waitForFunction(() => !running, null, { timeout: 20000 });
  await ctx.close();
}

// ── 8. Level 1、2 不受影響 ──
console.log("8. Level 1、2 不受影響");
{
  let o = await open("2-1"); let u = await ui(o.pg);
  ok(u.wait && J(u.btns) === J(["forward", "backward", "turnLeft", "turnRight", "pickup", "unload"]) && u.count === "本回合指令 0/6", `Level 2（RC2-B：上限 6）：${J({ btns: u.btns, count: u.count })}`);
  await o.pg.evaluate(() => openWaitDialog()); const d = await o.pg.evaluate(() => document.getElementById("wait-desc").textContent);
  ok(d === "目前的程式會保留，不會執行。這一回合只有洋流會推動小船和海廢，算 1 回合。", `Level 2 等待說明不變：${d}`);
  await o.ctx.close();
  o = await open("1-1"); u = await ui(o.pg);
  ok(!u.wait && u.btns.length === 6, "Level 1：沒有等待一回合、6 個按鈕");
  await o.ctx.close();
}

// ── 10. 階段 4.4B：等待與預判、只拾取／只卸載、解纏範圍、迴圈要求 ──
console.log("10. 等待不清除也不繞過預判；只拾取、只卸載的 RUN；完成條件（Stage 4.5C-1：預判不擋通關）");
for (const lv of ["3-1", "3-3"]) {
  const { ctx, pg } = await open(lv);
  await click(pg, "forward"); let u = await ui(pg);
  ok(u.run && !u.lockText, `${lv} RC3-B：不自動出題、RUN 不鎖（舊預期：第一次預判出現、RUN 鎖定）`);
  await pg.click("#btn-wait"); await pg.click("#wait-ok"); await pg.waitForFunction(() => !running, null, { timeout: 20000 });
  const w = await pg.evaluate(() => ({ turns: state.turns, waits: state.waitCount, preds: records.predictions.length, matched: records.predictions.filter(p => p.match).length, spec: __T.programSpec() }));
  ok(w.turns === 1 && w.waits === 1 && w.preds === 0 && w.matched === 0, `${lv} 等待一回合：算 1 回合，不產生預判紀錄、不算答對 ${J(w)}`);
  u = await ui(pg);
  ok(J(w.spec) === J(["forward"]) && u.run && !u.lockText, `${lv} 等待後程式保留（RC3-B：沒有預判鎖）`);
  const met = await pg.evaluate(() => { state.delivered = 99; state.deliveredByZone = { A: 9, B: 9 }; state.deliveredByKind = Object.fromEntries(Object.keys(LEVEL.goalKinds || {}).map(k => [k, 9])); return isLevelGoalMet(); });
  ok(met, `${lv} Stage 4.5C-1：沒有答對預判，送達足夠也會完成（預判是額外挑戰；舊預期：不會完成）`);
  await ctx.close();
}
{
  const { ctx, pg } = await open("3-2");
  await pg.evaluate(() => __T.setup({ faceWaste: 0 }));
  await click(pg, "pickup"); let u = await ui(pg); let cp = await pg.evaluate(() => currentPrediction());
  ok(u.run && cp === null, `只放拾取：沒有預判題、可以 RUN（第一次預判鎖不擋）${J({ run: u.run, pred: cp })}`);
  await run(pg);
  let r = await pg.evaluate(() => ({ st: records.runHistory.find(h => !h.wait).steps.map(s => s.status), cargo: state.cargo.length, turns: state.turns }));
  ok(J(r.st) === J(["ok"]) && r.cargo === 1 && r.turns === 1, `只拾取的 RUN 成功：${J(r)}`);
  const zone = await pg.evaluate(() => { for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) for (const dir of ["up", "right", "down", "left"]) { if (!isInsideMap(x, y)) continue;
    const c = getRightSideCell({ x, y, dir }); const z = getZoneAt(c.x, c.y); if (z && wasteLabelsForZone(z).length && !getZoneAt(x, y) && !isReef(x, y) && !state.bottles.some(w => w[0] === x && w[1] === y)) return { x, y, dir }; } return null; });
  ok(!!zone, `找到右側是可卸貨區的位置：${J(zone)}`);
  if (zone) {
    await pg.evaluate(z => __T.setup({ ship: z }), zone);
    await click(pg, "unload"); u = await ui(pg); cp = await pg.evaluate(() => currentPrediction()); ok(u.run && cp === null, "只放卸載：沒有預判題、可以 RUN");
    await run(pg);
    r = await pg.evaluate(() => ({ st: records.runHistory.find(h => !h.wait).steps.map(s => s.status), cargo: state.cargo.length, delivered: state.delivered }));
    ok(J(r.st) === J(["ok"]) && r.cargo === 0 && r.delivered === 1, `只卸載的 RUN 成功：${J(r)}`);
  }
  await ctx.close();
}
{
  const { ctx, pg } = await open("3-1");
  const d = await pg.evaluate(() => Object.fromEntries(LEVEL_ORDER.map(id => { const L = LEVELS[id]; return [id, { loop: !!L.requireLoop, unt: !!(L.editor && L.editor.untangle), reqUnt: !!L.requireUntangle }]; })));
  const l3 = ["3-1", "3-2", "3-3", "3-4", "3-5"];
  ok(l3.every(id => !d[id].loop), `Level 3 沒有「必須用合格迴圈」的完成條件 ${J(l3.map(id => d[id].loop))}`);
  ok(l3.every(id => d[id].unt === (id >= "3-4")) && Object.entries(d).filter(([id]) => !l3.includes(id)).every(([, v]) => !v.unt), `解纏按鈕只在 3-4、3-5 ${J(Object.entries(d).filter(([, v]) => v.unt).map(([id]) => id))}`);
  ok(!d["1-4"].loop && !d["1-5"].loop && !d["1-1"].loop, "RC2-B：沒有任何關卡把有效迴圈當通關條件（1-4、1-5 改為額外挑戰）");
  await ctx.close();
}

// ── 11. 階段 4.4B 修正：RUN 當下的預判必須依「這回合」的天氣判定，學生的答案不能被換題洗掉 ──
console.log("11. 預判紀錄：RUN 時不換題（下一回合風向不同）");
const build = (pg, spec) => pg.evaluate(x => __T.buildProgram(x), spec);
const predNow = pg => pg.evaluate(() => { if (!predOptIn) { predOptIn = true; renderCards(); }   /* RC3-B：學生按「我想預判」才出題 */ const p = currentPrediction(); return p && { id: p.targetId, label: p.targetLabel, answer: p.answer, runNo: p.runNo }; });
// 舊流程會選到的題目：回合數先 +1 再選（只用來證明這個情境確實會觸發原本的問題；選完還原）
const oldFlowTarget = pg => pg.evaluate(() => { state.turns++; clearSimCache(); const c = chooseCurrentTarget(); state.turns--; clearSimCache(); return c && c.id; });
async function runWatch(pg) {   // RUN，同時在執行中（寫入本回合紀錄之前）抽查題目有沒有被換掉
  const seen = new Set(); const n0 = await pg.evaluate(() => records.runCount); await pg.click("#btn-run");
  const t0 = Date.now(); while (Date.now() - t0 < 30000) { await pg.waitForTimeout(25);
    const r = await pg.evaluate(n0 => running && records.runCount === n0 ? (p => p ? String(p.targetId) : "none")(currentPrediction()) : null, n0); if (r != null) seen.add(r);
    if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  if (await pg.isVisible("#settle-free")) await pg.click("#settle-free");
  return [...seen];
}
const lastRec = pg => pg.evaluate(() => { const r = records.predictions.at(-1); return r && { no: r.no, id: r.targetId, label: r.targetLabel, status: r.status, predicted: r.predicted, actual: r.actual, match: r.match, fog: r.fog,
  turn: state.turns, runCount: records.runCount, envFog: !!environmentForTurn(state.turns).fog }; });
for (const mode of ["correct", "wrong", "none"]) {
  const { ctx, pg, errs } = await open("3-4");
  await build(pg, ["forward", "turnLeft", "pickup", "turnLeft", "backward"]);   // l3b-3-4-route 第 1 回合
  const env = await pg.evaluate(() => [environmentForTurn(1).wind.dir + environmentForTurn(1).wind.strength, environmentForTurn(2).wind.dir + environmentForTurn(2).wind.strength]);
  const before = await predNow(pg), oldId = await oldFlowTarget(pg);
  if (mode === "correct") ok(env[0] !== env[1] && before && oldId !== before.id, `前提：第 1、2 回合風不同（${env.join("→")}），舊流程會把題目從 ${before && before.id} 換成 ${oldId}`);
  const ans = mode === "correct" ? await pg.evaluate(() => __T.answerCorrect()) : mode === "wrong" ? (await pg.evaluate(() => answerPrediction("A8")), "A8") : null;
  const seen = await runWatch(pg);
  const r = await lastRec(pg);
  ok(J(seen) === J([String(before.id)]), `${mode}：執行中題目固定為 ${before.id}（看到 ${J(seen)}）`);
  ok(r && r.id === before.id && r.label === before.label && r.no === 1 && r.runCount === 1 && r.turn === 1, `${mode}：紀錄是按下 RUN 時那一題、第 1 次 RUN、第 1 回合 ${J(r)}`);
  if (mode === "correct") ok(r.status === "answered" && r.predicted === ans && r.actual === ans && r.match === true, `答對：記成已作答、答對（${ans}）`);
  if (mode === "wrong") ok(r.status === "answered" && r.predicted === "A8" && r.actual !== "A8" && r.match === false, `答錯：記成已作答、答錯（預測 A8，實際 ${r.actual}）`);
  if (mode === "none") ok(r.status === "unanswered" && r.predicted === null && r.match === null, "未作答：記成未作答，不會被當成已作答");
  ok(r.fog === r.envFog, `${mode}：霧的標記跟這回合的天氣一致（${r.fog}）`);
  const nxt = await pg.evaluate(() => (p => p && { runNo: p.runNo, answer: p.answer })(currentPrediction()));
  ok(!nxt || (nxt.runNo === 2 && nxt.answer === null), `${mode}：RUN 結束後下一題是第 2 次、尚未作答 ${J(nxt)}`);
  ok(errs.length === 0, `${mode}：沒有頁面錯誤`);
  await ctx.close();
}
// 3-1～3-3：第一次預判必答照常；答對第一題後正確記錄
for (const [lv, first] of [["3-1", ["forward", "forward", "turnLeft", "backward", "pickup"]], ["3-2", ["forward", "forward", "turnLeft", "pickup", "turnLeft"]], ["3-3", [{ loop: ["turnLeft", "backward", "backward", "backward"] }]]]) {
  const { ctx, pg } = await open(lv);
  await build(pg, first); let u = await ui(pg);
  ok(u.run && !u.lockText, `${lv} RC3-B：沒有作答也能 RUN（舊預期：第一次預判未作答時 RUN 鎖定）`);
  const ans = await pg.evaluate(() => __T.answerCorrect()); u = await ui(pg);
  ok(u.run, `${lv} 按「我想預判」作答後可以 RUN`);
  await runWatch(pg); const r = await lastRec(pg);
  ok(r.status === "answered" && r.predicted === ans && r.match === true && r.no === 1, `${lv} 第一題記成已作答、答對 ${J(r)}`);
  await ctx.close();
}
// 3-4、3-5：完整路線每一題都記成已作答、答對；霧天回合的紀錄帶霧
for (const lv of ["3-4", "3-5"]) {
  const { ctx, pg } = await open(lv);
  const R = lv === "3-4" ? [["forward", "turnLeft", "pickup", "turnLeft", "backward"], ["backward", "backward", "turnRight", "untangle", "pickup"], ["turnRight", { loop: ["turnRight", "backward", "backward"] }]]
    : [["forward", "pickup", "turnLeft", "pickup", "backward"], ["backward", "turnRight", "forward", "untangle", "pickup"], ["forward", { loop: ["forward", "forward"] }, "unload"]];
  const recs = [];
  for (const spec of R) { await build(pg, spec); await pg.evaluate(() => __T.answerCorrect()); await runWatch(pg); recs.push(await lastRec(pg)); }
  ok(recs.every((r, i) => r.no === i + 1 && r.status === "answered" && r.match === true && r.fog === r.envFog), `${lv} 前 3 回合（含強風、霧）每題都記成已作答、答對 ${J(recs.map(r => `${r.no}:${r.status}:${r.match}${r.fog ? "霧" : ""}`))}`);
  ok(recs[2].fog === true, `${lv} 第 3 回合是霧天，紀錄帶霧`);
  await ctx.close();
}
// Level 1：預判流程不受影響
{
  const { ctx, pg } = await open("1-4");
  const d = await pg.evaluate(() => LEVEL_ORDER.map(id => [id, LEVELS[id].predTrigger || "", !!LEVELS[id].noPrediction]));
  ok(d.every(([id, t, no]) => id.startsWith("3-") ? t === "currentEvent" : t !== "currentEvent") && d.filter(([id]) => id.startsWith("2-")).every(([, , no]) => no),
    `只有 Level 3 走「洋流事件」預判分支（這次修改的範圍）；Level 2 不出預判題；Level 1 的紀錄由 run.mjs 基準比對 ${J(d.map(x => x[0] + ":" + (x[1] || "-") + (x[2] ? "(無)" : "")))}`);
  await ctx.close();
}

// ── 9. 三種寬度版面 ──
console.log("9. 1366／1024／390 版面");
for (const [w, h, m] of [[1366, 768, false], [1024, 768, false], [390, 844, true]]) for (const lv of ["3-1", "3-4"]) {
  const o = await open(lv, { width: w, height: h }, m);
  await click(o.pg, "forward"); await click(o.pg, "loop"); await click(o.pg, "forward"); await click(o.pg, "turnLeft"); await click(o.pg, "forward");
  const g = await o.pg.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const run = r("#btn-run"), pred = document.querySelector("#pred-slot .pred-card"), track = r("#program"), l = r(".bloop");
    return { ov: document.documentElement.scrollWidth - innerWidth, predAboveRun: !pred || pred.getBoundingClientRect().bottom <= run.top + 1, runBottomGap: Math.round(innerHeight - run.bottom), loopIn: l.left >= track.left - 1 && l.right <= track.right + 1 && l.bottom <= track.bottom + 1 }; });
  ok(g.ov === 0 && g.predAboveRun && g.loopIn && (w < 1366 || g.runBottomGap >= 16), `${lv} ${w}：不溢出、預判卡在 RUN 上方、迴圈在程式區內${w >= 1366 ? "、RUN 底部留白 ≥16px" : ""} ${J(g)}`);
  if (SHOTS && w !== 1024 && lv === "3-4") { await o.pg.$eval("section.prog", e => e.scrollIntoView({ block: "center" })); await o.pg.waitForTimeout(150); await o.pg.screenshot({ path: path.join(SHOTS, `4.4a-3-4-${w}.png`) }); }
  if (w === 1024) {   // 階段 4.4B：1024 寬時 RUN 完整在畫面內（迴圈結束後；第一次預判鎖說明也顯示時）
    await o.pg.click('.loop-act[data-loopact="close"]');
    const r = await o.pg.evaluate(() => ({ gap: Math.round(innerHeight - document.getElementById("btn-run").getBoundingClientRect().bottom), card: Math.round(document.querySelector("#btn-cards .bcard").getBoundingClientRect().width) }));
    ok(r.gap >= 0 && r.card >= 70, `${lv} 1024：RUN 完整在畫面內（底部留白 ${r.gap}px）、指令卡 ${r.card}px 寬（與 1366 的 3-1 相同）`);
  }
  ok(o.errs.length === 0, `${lv} ${w} 沒有頁面錯誤`);
  await o.ctx.close();
}

await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("結果：失敗"); process.exit(1); } else console.log("結果：全部通過");
