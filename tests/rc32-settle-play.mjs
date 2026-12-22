// RC3.2-A1：用「正常遊玩」驗證結算紀錄一致（RUN、等待、回合、航行紀錄、冒險筆記、繼續清理不覆蓋正式成績）
// 用法：cd tests && node rc32-settle-play.mjs [--shots 目錄]
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import { fileURLToPath } from "node:url";
import { RC2_ROUTES } from "./lib/rc2-routes.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const SHOTS = (i => i > 0 ? path.resolve(process.argv[i + 1]) : null)(process.argv.indexOf("--shots"));
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fails.push(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms)); const J = v => JSON.stringify(v);
// 2-3：先等待一回合，再 6 次 RUN——路線由 route-search.mjs --prefix '[[]]' 找到（Level 2 沒有迴圈指令）
const ROUTE_23 = [[], ["forward", "turnLeft", "forward", "turnLeft", "backward"], ["backward", "pickup", "turnRight", "backward", "pickup"],
  ["backward", "backward", "turnRight", "backward"], ["pickup", "forward", "forward", "turnLeft", "unload"], ["forward", "forward", "turnLeft", "backward", "backward"], ["pickup", "turnLeft", "turnLeft", "unload"]];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:20,progress:true};" });
await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
await pg.goto("file://" + path.join(root, "index.html")); await sleep(300);
const B = t => pg.click(`#btn-cards [data-btn="${t}"]`);
const idle = async () => { const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(40); if (await pg.isVisible("#btn-continue")) await pg.evaluate(() => document.getElementById("btn-continue").click()); if (!(await pg.evaluate(() => running))) break; } await sleep(250); };
const turn = async cmds => {
  if (!cmds.length) { await pg.click("#btn-wait"); await sleep(60); await pg.click("#wait-ok"); await idle(); return; }
  for (const c of cmds) { if (typeof c === "string") await B(c); else { await B("loop"); for (const x of c.loop) await B(x); await pg.click('.loop-act[data-loopact="close"]'); } }
  await pg.click("#btn-run"); await idle();
};
const settle = () => pg.evaluate(() => ({ open: !document.getElementById("settle-dlg").hidden, run: document.getElementById("settle-run").innerText, turns: document.getElementById("stat-turns").textContent, l2: document.getElementById("settle-l2").innerText,
  notes: [...document.querySelectorAll("#settle-notes li")].map(e => e.textContent), stats: JSON.stringify(state.completedStats), level: LEVEL.id }));
const enter = async id => { await pg.evaluate(l => { onboardingShown = true; enterSelectedLevel(l); }, id); await sleep(500); await pg.evaluate(() => { try { endTour(); } catch (e) {} if (window.SeaPractice && SeaPractice.isOpen()) SeaPractice.close("t"); }); };
// 正常學生進度：依序玩 Level 1、Level 2 前面幾關（解鎖靠通關）
await pg.evaluate(() => { SeaProgress.clear(); });
for (const id of ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2"]) {
  await enter(id);
  for (const t of RC2_ROUTES[id]) { if (await pg.evaluate(() => state.completed)) break; await turn(t); }
  const s = await settle();
  ok(s.open && s.level === id, `${id} 正常遊玩通關`);
  await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; });
}
// 2-3：等待＋迴圈
await enter("2-3");
for (const t of ROUTE_23) { if (await pg.evaluate(() => state.completed)) break; await turn(t); }
const s = await settle();
const m = s.run.match(/第 (\d+) 次 RUN 完成（共 (\d+) 回合＝RUN (\d+) 次＋等待 (\d+) 次）/);
const l2 = s.l2.match(/RUN (\d+) 次・等待 (\d+) 次.*迴圈 完整成功 (\d+)／未完整 (\d+)/);
console.log("  上方：" + s.run.replace(/\s+/g, " ")); console.log("  航行紀錄：" + s.l2.split("\n")[0]); console.log("  冒險筆記：" + s.notes.join("／"));
ok(!!m && !!l2, "結算有上方摘要與航行紀錄");
if (m && l2) {
  const [, atRun, T, R, W] = m.map(Number), [, R2, W2, L] = l2.map(Number);
  ok(R === R2 && R === 6 && atRun === 6, `RUN 次數一致：上方 ${R}、航行紀錄 ${R2}（實際 6）`);
  ok(W === W2 && W === 1, `等待次數一致：上方 ${W}、航行紀錄 ${W2}（實際 1）`);
  ok(T === R + W && +s.turns === T, `完成回合 ${T}＝RUN ${R}＋等待 ${W}（統計欄 ${s.turns}）`);
  ok(L === 0, `航行紀錄：迴圈 ${L} 次（Level 2 沒有迴圈指令）`);
}
ok(s.notes.length === 2 && s.notes.some(n => /等待/.test(n)) && !s.notes.some(n => /迴圈|預判|纏繞/.test(n)), `冒險筆記只寫真的發生的事（完成＋等待；沒有迴圈、預判、解纏） ${J(s.notes)}`);
if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, "settle-2-3-real.png") });
// 繼續清理：多做一次 RUN 和等待，正式成績不變；本機最佳紀錄不被覆蓋
const before = await pg.evaluate(() => ({ stats: JSON.stringify(state.completedStats), best: JSON.stringify(SeaProgress.data.best["2-3"]), turns: state.turns }));
await pg.click("#settle-free"); await sleep(200);
await turn(["forward"]); await turn([]);
const after = await pg.evaluate(() => ({ stats: JSON.stringify(state.completedStats), best: JSON.stringify(SeaProgress.data.best["2-3"]), turns: state.turns }));
ok(after.turns === before.turns + 2 && after.stats === before.stats && after.best === before.best, `繼續清理（再 RUN 一次、等待一次，回合 ${before.turns}→${after.turns}）：正式成績與最佳紀錄不變 ${before.stats}`);
// 下一關（2-4）的紀錄不混入 2-3
await enter("2-4");
const fresh = await pg.evaluate(() => ({ runs: records.runCount, waits: state.waitCount, loops: state.loopsValid, turns: state.turns, stats: state.completedStats }));
ok(fresh.runs === 0 && fresh.waits === 0 && fresh.loops === 0 && fresh.turns === 0 && !fresh.stats, `進入下一關時紀錄全部歸零，不混入前一關 ${J(fresh)}`);
for (const t of RC2_ROUTES["2-4"]) { if (await pg.evaluate(() => state.completed)) break; await turn(t); }
const s4 = await settle();
ok(!s4.notes.some(n => /迴圈|等待/.test(n)) && /RUN \d+ 次・等待 0 次/.test(s4.l2), `2-4（沒有迴圈、沒有等待）：筆記與航行紀錄都不帶入 2-3 的事件 ${J(s4.notes)}`);
// Level 3：用一個真的「迴圈 ×2：前進」（3-1 第 1 回合的前進、前進、前進＝迴圈＋前進）
await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; });
for (const id of ["2-5"]) { await enter(id); for (const t of RC2_ROUTES[id]) { if (await pg.evaluate(() => state.completed)) break; await turn(t); } await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; }); }
await enter("3-1");
const r31 = RC2_ROUTES["3-1"].map((t, i) => i === 0 ? [{ loop: ["forward"] }, ...t.slice(2)] : t);
for (const t of r31) { if (await pg.evaluate(() => state.completed)) break; await turn(t); }
const s31 = await settle();
const m31 = s31.run.match(/RUN (\d+) 次＋等待 (\d+) 次/);
const rec31 = await pg.evaluate(() => ({ runs: records.runCount, waits: state.waitCount, loops: state.loopsValid, turns: state.turns }));
console.log("  3-1：" + s31.run.replace(/\s+/g, " ") + "｜筆記：" + s31.notes.join("／"));
ok(s31.open && m31 && +m31[1] === rec31.runs && +m31[2] === rec31.waits && +s31.turns === rec31.turns, `3-1 結算的 RUN／等待／回合和實際紀錄一致 ${J(rec31)}`);
ok(rec31.loops >= 1 && s31.notes.some(n => /迴圈/.test(n)), "3-1 真的用了有效迴圈：冒險筆記寫迴圈");
if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, "settle-3-1-real.png") });
// 重新開始同一關也歸零
await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; restartLevel(); }); await sleep(200);
ok(await pg.evaluate(() => records.runCount === 0 && state.waitCount === 0 && state.loopsValid === 0 && !state.completed), "重新開始本關：紀錄歸零");
ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
process.exit(fails.length ? 1 : 0);
