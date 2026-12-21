// 階段 4.2：共用按鈕編輯器擴充（迴圈 ×2、解纏）的獨立測試
// 正式關卡都沒有開啟這些功能，所以測試在頁面記憶體裡替 Level 2-1 加上 LEVEL.editor（不修改 js/levels.js），
// 全部用真實點擊操作畫面上的按鈕。另外確認沒有設定時 Level 2 完全不受影響。
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node editor-check.mjs [--shots 目錄]
import { chromium } from "playwright";
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const args = process.argv.slice(2), SHOTS = args.includes("--shots") ? path.resolve(args[args.indexOf("--shots") + 1]) : null;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails.push(msg); console.log("  ✗ " + msg); } };
async function open(level = "2-1", vp = { width: 1366, height: 768 }, mobile = false) {
  const ctx = await browser.newContext({ viewport: vp, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:20};" });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html"));
  await pg.evaluate(l => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, level);
  await pg.waitForTimeout(500); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  // RC2-B：Level 2 的正式上限改成 6。這份測試檢查的是「編輯器本身的單位規則」（和上限是幾無關），
  //   為了沿用原本以 5 個單位寫好的案例，這裡固定用 5；各關正式上限另外在下面第 0 節與 run.mjs 檢查。
  const natural = await pg.evaluate(() => LEVEL.cmdLimit);
  await pg.evaluate(() => { LEVEL.cmdLimit = 5; renderCards(); });
  return { ctx, pg, errs, natural };
}
const enable = pg => pg.evaluate(() => { LEVEL.editor = { loop: true, untangle: true }; renderCards(); });
const click = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
const tool = (pg, t) => pg.click(`#pt-${t}`);
const st = pg => pg.evaluate(() => ({
  spec: __T.programSpec(), units: cardCount(program), count: document.getElementById("prog-count").textContent,
  open: openLoop ? program.indexOf(openLoop) : -1, sel: selIdx, run: !document.getElementById("btn-run").disabled,
  lock: !document.getElementById("loop-lock").hidden, note: document.getElementById("cap-note").hidden ? "" : document.getElementById("cap-note").textContent,
  hint: document.getElementById("hint-title").textContent }));
const reset = pg => pg.evaluate(() => { program = []; openLoop = null; selIdx = null; undoStack.length = 0; renderCards(); document.getElementById("cap-note").hidden = true; });
const J = v => JSON.stringify(v);

// ── 1. 沒有設定時：Level 2 不受影響 ──
console.log("1. 沒有 LEVEL.editor：Level 2 不變");
{
  const { ctx, pg, errs, natural } = await open("2-1");
  ok(natural === 6, `RC2-B：2-1 正式上限是 6 個單位（${natural}）`);
  const s = await pg.evaluate(() => ({ loop: !document.querySelector('[data-btn="loop"]'), unt: !document.querySelector('[data-btn="untangle"]'),
    imgs: [...document.querySelectorAll("#btn-cards img")].map(i => i.getAttribute("src").replace(/.*SEA_SAVER_|_poster.*|_RC2\.webp|_RC3\.2\.webp/g, "")),
    visible: [...document.querySelectorAll("#btn-cards .bcard")].filter(b => b.offsetParent).map(b => b.dataset.btn), ext: document.getElementById("btn-cards").classList.contains("ext"),
    count: document.getElementById("prog-count").textContent, lock: document.getElementById("loop-lock").hidden }));
  ok(s.loop && s.unt, "沒有設定時，畫面上沒有迴圈、解纏按鈕");
  ok(J(s.imgs) === J(["forward", "backward", "turn_left", "turn_right", "pickup", "unload"]), `指令卡區只有原本 6 張圖：${J(s.imgs)}`);
  ok(J(s.visible) === J(["forward", "backward", "turnLeft", "turnRight", "pickup", "unload"]), `可見按鈕仍是 6 張：${J(s.visible)}`);
  ok(!s.ext && s.count === "本回合指令 0/5" && s.lock, `計數文字與版面不變：${s.count}`);
  await pg.evaluate(() => { addButtonCard("loop"); addButtonCard("untangle"); });
  ok((await st(pg)).spec.length === 0, "沒有設定時，直接呼叫也不能加入迴圈或解纏");
  for (const t of ["forward", "turnLeft", "forward", "pickup", "unload"]) await click(pg, t);
  await click(pg, "backward");
  const f = await st(pg);
  ok(f.units === 5 && f.count === "本回合指令 5/5 已滿" && f.spec.length === 5, `五張上限與文字不變：${f.count}`);
  ok(errs.length === 0, "沒有頁面錯誤 " + errs.join(" "));
  await ctx.close();
}

const { ctx, pg, errs } = await open("2-1");
await enable(pg);

// ── 2. 按鈕出現、計數（RC3-B：整個迴圈只算 1 個外部單位，裡面 1～5 個不另計，結束迴圈不計） ──
console.log("2. RC3-B 計數：迴圈整組 1、裡面不另計、結束迴圈不計");
{
  const vis = await pg.evaluate(() => [...document.querySelectorAll("#btn-cards .bcard")].filter(b => b.offsetParent).map(b => b.dataset.btn));
  ok(J(vis) === J(["forward", "backward", "turnLeft", "turnRight", "pickup", "unload", "untangle", "loop"]), `開啟後 8 個按鈕：${J(vis)}`);
  await click(pg, "loop"); let s = await st(pg);
  ok(s.units === 1 && s.open === 0 && /1\/5・剩 4/.test(s.count), `迴圈佔 1 個單位：${s.count}`);
  ok(/放入 1～5 個移動指令/.test(s.count), `開啟後提示下一步：${s.count}`);
  await click(pg, "forward"); s = await st(pg);
  ok(s.units === 1 && /迴圈裡 1\/5/.test(s.count), `裡面第 1 個指令不佔外部單位：${s.count}`);
  await click(pg, "turnLeft"); s = await st(pg);
  ok(s.units === 1 && J(s.spec) === J([{ loop: ["forward", "turnLeft"] }]), `裡面第 2 個指令也不佔：${s.count}`);
  await pg.click('[data-loopact="close"]'); const s2 = await st(pg);
  ok(s2.units === 1 && s2.open === -1, "按「結束迴圈」不佔單位、迴圈已結束");
}

// ── 3. 外部 5 單位上限；迴圈裡最多 5 個 ──
console.log("3. 外部上限與迴圈內 5 個上限");
{
  await click(pg, "forward"); await click(pg, "pickup"); await click(pg, "forward"); await click(pg, "turnLeft"); let s = await st(pg);
  ok(s.units === 5 && /5\/5 已滿/.test(s.count), `迴圈＋4 個外部指令＝5 個單位：${s.count}`);
  await click(pg, "backward"); s = await st(pg);
  ok(s.units === 5 && s.spec.length === 5 && s.note, "第 6 個外部單位不加入，並顯示原因");
  await reset(pg); await click(pg, "loop"); for (const t of ["forward", "forward", "forward", "forward", "forward"]) await click(pg, t);
  s = await st(pg); ok(s.units === 1 && /迴圈裡 5\/5：請按「結束迴圈」/.test(s.count), `迴圈裡加滿 5 個（外部仍是 1）：${s.count}`);
  await click(pg, "turnRight"); s = await st(pg);
  ok(J(s.spec) === J([{ loop: ["forward", "forward", "forward", "forward", "forward"] }]) && /最多放 5 個/.test(s.note), `迴圈裡第 6 個指令不加入，並說明：${s.note}`);
}

// ── 4. 外部只剩 1 個也能開迴圈；外部滿了仍可編輯未滿的迴圈 ──
console.log("4. 剩 1 個單位也能開迴圈；外部滿了仍可在迴圈裡加入、結束");
{
  await reset(pg); for (const t of ["forward", "forward", "forward", "forward"]) await click(pg, t);
  await click(pg, "loop"); let s = await st(pg);
  ok(s.open === 4 && s.units === 5, `剩 1 個：可以開迴圈（整個迴圈 1 個單位）${s.count}`);
  await click(pg, "forward"); await click(pg, "forward"); s = await st(pg);
  ok(s.units === 5 && J(s.spec[4]) === J({ loop: ["forward", "forward"] }), `外部已滿，迴圈裡仍可加入：${J(s.spec)}`);
  await pg.click('[data-loopact="close"]'); s = await st(pg);
  ok(s.units === 5 && s.open === -1, "外部已滿仍可結束迴圈（結束迴圈不算單位）");
  await click(pg, "backward"); s = await st(pg);
  ok(s.units === 5 && s.spec.length === 5, "外部滿了：不能再加外部指令");
  await click(pg, "loop"); s = await st(pg);
  ok(s.spec.length === 5 && s.open === -1 && /最多 5 個指令單位/.test(s.note), `外部滿了：不能再開新迴圈「${s.note}」`);
  await pg.click('[data-loopact="open"]'); s = await st(pg);
  ok(s.open === 4, "外部滿了仍可按「＋」重新打開未滿的迴圈");
  await click(pg, "turnLeft"); s = await st(pg);
  ok(J(s.spec[4]) === J({ loop: ["forward", "forward", "turnLeft"] }) && s.units === 5, "重新打開後加入的指令放進迴圈");
  await pg.click('[data-loopact="close"]');
}

// ── 5. 迴圈裡不能放拾取、卸載、解纏；不能巢狀 ──
console.log("5. 迴圈內容限制");
{
  await reset(pg); await click(pg, "loop");
  for (const t of ["pickup", "unload", "untangle"]) {
    await click(pg, t); const s = await st(pg);
    ok(J(s.spec) === J([{ loop: [] }]) && /不能放進迴圈/.test(s.hint), `「${t}」不能放進迴圈（${s.hint}）`);
  }
  const dim = await pg.evaluate(() => [...document.querySelectorAll("#btn-cards .bcard.not-in-loop")].map(b => b.dataset.btn));
  ok(J(dim) === J(["pickup", "unload", "untangle", "loop"]), `迴圈編輯中，不能放的指令變淡：${J(dim)}`);
  await click(pg, "loop"); const s = await st(pg);
  ok(s.spec.length === 1 && /不能放進迴圈/.test(s.hint), "不能巢狀迴圈");
}

// ── 6. 空迴圈不能 RUN ──
console.log("6. 空迴圈");
{
  let s = await st(pg);
  ok(!s.run && s.lock, "空迴圈：RUN 停用並顯示原因");
  await pg.click('[data-loopact="close"]'); s = await st(pg);
  ok(s.open === 0 && /迴圈還是空的/.test(s.hint), "空迴圈不能按「結束迴圈」，提示放入指令或刪除");
  await pg.click('#program [data-path="0"]'); await tool(pg, "del"); s = await st(pg);
  ok(s.spec.length === 0 && s.open === -1 && !s.lock, "刪除空迴圈後提示消失");
  await click(pg, "forward"); s = await st(pg); ok(s.run, "沒有空迴圈時可以 RUN");
  // 迴圈裡的指令全部刪掉 → 又變成空迴圈
  await reset(pg); await click(pg, "loop"); await click(pg, "forward"); await click(pg, "forward"); await pg.click('[data-loopact="close"]');
  await pg.click('#program [data-path="0.0"]'); await tool(pg, "del"); await tool(pg, "del"); s = await st(pg);
  ok(J(s.spec) === J([{ loop: [] }]) && !s.run && s.lock, "迴圈裡的指令刪光後也不能 RUN");
}

// ── 7. 新增、刪除、編輯 ──
console.log("7. 迴圈區塊的編輯");
{
  await reset(pg);
  await click(pg, "forward"); await click(pg, "loop"); await click(pg, "forward"); await click(pg, "turnLeft"); await pg.click('[data-loopact="close"]');
  // 迴圈裡的指令：往後、往前
  await pg.click('#program [data-path="1.0"]'); let s = await st(pg); ok(s.sel === "1.0", "可以選取迴圈裡的指令");
  await tool(pg, "down"); s = await st(pg); ok(J(s.spec[1]) === J({ loop: ["turnLeft", "forward"] }) && s.sel === "1.1", "迴圈裡往後移");
  ok(await pg.isDisabled("#pt-down"), "迴圈裡最後一個不能再往後（不會跑出迴圈）");
  await tool(pg, "up"); s = await st(pg); ok(J(s.spec[1]) === J({ loop: ["forward", "turnLeft"] }), "迴圈裡往前移");
  // 迴圈整塊移動
  await pg.click('#program [data-path="1"]'); await tool(pg, "up"); s = await st(pg);
  ok(J(s.spec) === J([{ loop: ["forward", "turnLeft"] }, "forward"]) && s.sel === 0, "迴圈整塊往前移");
  // 「＋」繼續加入
  await pg.click('[data-loopact="open"]'); s = await st(pg); ok(s.open === 0, "按「＋」重新打開迴圈");
  await click(pg, "backward"); s = await st(pg); ok(J(s.spec[0]) === J({ loop: ["forward", "turnLeft", "backward"] }) && s.units === 2, "打開後加入的指令放進迴圈（外部仍是 2 個單位）");
  await pg.click('[data-loopact="close"]');
  // 刪除迴圈裡的一個（RC3.1：「↶ 復原」退回上一步編輯）
  await pg.click('#program [data-path="0.2"]'); await tool(pg, "del"); s = await st(pg);
  ok(J(s.spec[0]) === J({ loop: ["forward", "turnLeft"] }) && s.units === 2, "刪除迴圈裡的一個指令（外部單位不變）");
  await tool(pg, "undo"); s = await st(pg);
  ok(J(s.spec[0]) === J({ loop: ["forward", "turnLeft", "backward"] }), "復原：刪掉的迴圈指令回來（RC3.1）");
  ok(s.sel === "0.2", "復原也恢復當時的選取");
  await tool(pg, "del"); s = await st(pg);
  ok(J(s.spec[0]) === J({ loop: ["forward", "turnLeft"] }), "再刪一次");
  // 刪除整個迴圈
  await pg.click('#program [data-path="0"]'); await tool(pg, "del"); s = await st(pg);
  ok(J(s.spec) === J(["forward"]), "刪除整個迴圈（連同裡面的指令）");
  await tool(pg, "clear"); s = await st(pg); ok(s.spec.length === 0 && s.open === -1, "清除全部");
}

// ── 8. RUN：迴圈執行 2 次、RUN 自動結束迴圈、RUN 後清除編輯紀錄（RC3.1） ──
console.log("8. RUN 與迴圈");
{
  await reset(pg); await click(pg, "loop"); await click(pg, "turnLeft"); await click(pg, "turnRight");   // 不按結束迴圈就 RUN
  await pg.click("#btn-run");
  const t0 = Date.now(); while (Date.now() - t0 < 20000) { await pg.waitForTimeout(40); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  const r = await pg.evaluate(() => ({ steps: records.runHistory[0].steps.map(s => `${s.n}:${s.status}`), prog: program.length, open: !!openLoop }));
  ok(J(r.steps) === J(["1-1:ok", "1-2:ok", "1-1:ok", "1-2:ok", "1:ok"]), `迴圈裡的指令執行 2 次：${J(r.steps)}`);
  ok(r.prog === 0 && !r.open, "RUN 後程式清空，迴圈不跨 RUN");
  ok(await pg.isDisabled("#pt-undo") && await pg.evaluate(() => undoStack.length === 0), "RUN 後清除這一輪的編輯紀錄：復原不能按（RC3.1）");
}

// ── 9. 解纏 ──
console.log("9. 解纏按鈕");
{
  await reset(pg); await click(pg, "untangle"); let s = await st(pg);
  const it = await pg.evaluate(() => program[0]);
  ok(J(it) === J({ kind: "cmd", type: "untangle" }) && s.units === 1, `產生常駐指令 ${J(it)}，佔 1 個單位`);
  await pg.evaluate(() => { LEVEL.untangleTool = true; });   // 只在記憶體中：讓引擎真的執行解纏判定
  await pg.click("#btn-run");
  const t0 = Date.now(); while (Date.now() - t0 < 20000) { await pg.waitForTimeout(40); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); if (!(await pg.evaluate(() => running))) break; }
  const r = await pg.evaluate(() => records.runHistory[0].steps[0]);
  ok(r.label === "解纏" && /沒有需要解纏的海廢/.test(r.reason || ""), `引擎執行解纏：${r.label}／${r.reason}`);
}
ok(errs.length === 0, "沒有頁面錯誤 " + errs.join(" "));
await ctx.close();

// ── 9b. 關掉設定 → 按鈕移除 ──
{
  const o = await open("2-1"); await enable(o.pg);
  const a = await o.pg.evaluate(() => [...document.querySelectorAll("#btn-cards .bcard")].length);
  await o.pg.evaluate(() => { delete LEVEL.editor; renderCards(); });
  const b2 = await o.pg.evaluate(() => ({ n: document.querySelectorAll("#btn-cards .bcard").length, ext: document.getElementById("btn-cards").classList.contains("ext") }));
  ok(a === 8 && b2.n === 6 && !b2.ext, `開啟 8 張，關閉設定後回到 6 張：${a}→${b2.n}`);
  await o.ctx.close();
}

// ── 10. 三種寬度：迴圈區塊不溢出、RUN 看得到 ──
console.log("10. 1366／1024／390 版面");
for (const [w, h, m] of [[1366, 768, false], [1024, 768, false], [390, 844, true]]) {
  const o = await open("2-1", { width: w, height: h }, m); await enable(o.pg);
  await click(o.pg, "forward"); await click(o.pg, "loop"); await click(o.pg, "forward"); await click(o.pg, "turnLeft");
  await o.pg.$eval("section.prog", e => e.scrollIntoView({ block: "center" })); await o.pg.waitForTimeout(200);
  const g = await o.pg.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect();
    const loop = r(".bloop"), track = r("#program"), close = r('[data-loopact="close"]');
    return { ov: document.documentElement.scrollWidth - innerWidth, inTrack: loop.left >= track.left - 1 && loop.right <= track.right + 1, closeIn: close.right <= track.right + 1 && close.bottom <= track.bottom + 1,
      overlapTools: r("#prog-tools").top >= track.bottom - 1, cards: [...document.querySelectorAll("#btn-cards .bcard")].filter(b => b.offsetParent).every(b => b.getBoundingClientRect().width >= 40) }; });
  ok(g.ov === 0 && g.inTrack && g.closeIn && g.overlapTools && g.cards, `${w}：不溢出、迴圈區塊與「結束迴圈」在程式區內、不蓋住工具列、8 張卡都看得到 ${J(g)}`);
  if (SHOTS) await o.pg.screenshot({ path: path.join(SHOTS, `4.2-editor-loop-${w}.png`) });
  ok(o.errs.length === 0, `${w} 沒有頁面錯誤`);
  await o.ctx.close();
}

await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("結果：失敗"); process.exit(1); } else console.log("結果：全部通過");
