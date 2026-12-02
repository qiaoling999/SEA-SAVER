// 真實瀏覽器逐影格量測 Level 2 洋流階段：每個物件（海廢 data-wid、小船）的畫面位置與透明度
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright"); import fs from "node:fs"; import http from "node:http"; import path from "node:path";
// 用法：node anim-sync.mjs [--root 專案路徑] [--levels 2-1,2-2] [--turns 8]
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const HERE = path.dirname(new URL(import.meta.url).pathname);
const root = arg("--root", path.resolve(HERE, ".."));
const LEVELS = arg("--levels", "2-1,2-2,2-3,2-4,2-5").split(","), TURNS = +arg("--turns", 8);
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" }[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const out = {};
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const lv of LEVELS) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  await ctx.addInitScript({ content: 'window.__TEST_CONFIG={seed:5,speed:1};' });
  await ctx.addInitScript({ path: path.join(HERE, "lib/driver.js") });
  await ctx.addInitScript({ path: path.join(HERE, "lib/anim-sampler.js") });
  const pg = await ctx.newPage(); await pg.route(/fonts\./, r => r.abort());
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.evaluate(l => { enterTeacherMode(); enterSelectedLevel(l); }, lv); await pg.waitForTimeout(800);
  if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  const preds = []; let saved = [];
  for (let t = 0; t < TURNS + 2; t++) {
    const forced = t >= TURNS;   // 最後 2 回合：依本回合洋流方向擺放「跟進、聚集、礁石阻擋、處理區阻擋、跨邊界、小船」
    if (!forced && await pg.evaluate(() => typeof isLevelComplete === "function" && isLevelComplete())) break;
    if (forced && t === TURNS) {   // 強制情境前重新進入關卡（避免已結算）
      saved = saved.concat(await pg.evaluate(() => window.__probe.report()));
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
      await pg.evaluate(l => { enterTeacherMode(); enterSelectedLevel(l); }, lv); await pg.waitForTimeout(800);
      if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    }
    if (!forced && await pg.isVisible("#settle-dlg")) {   // 已結算：重新開始同一關，繼續測
      saved = saved.concat(await pg.evaluate(() => window.__probe.report()));
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
      await pg.evaluate(l => { enterTeacherMode(); enterSelectedLevel(l); }, lv); await pg.waitForTimeout(800);
      if (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
    }
    if (forced) { const ok = await pg.evaluate(k => window.__forceLayout(k), t - TURNS); if (!ok) { console.log("  （無法擺放強制情境）"); continue; } }
    const spec = forced ? ["turnLeft", "turnRight"] : (await pg.evaluate(v => __T.botSpec(v), rnd())) || ["turnLeft", "turnRight"];
    await pg.evaluate(s => { __T.buildProgram(s); __T.answerPrediction(); }, spec);
    const pred = await pg.evaluate(() => __T.simulateFull().final);
    await pg.evaluate(f => { window.__probe.tag = f ? "強制情境" : "一般"; }, forced);
    if (!(await pg.isEnabled("#btn-run"))) { await pg.evaluate(() => { __T.buildProgram(["turnLeft", "turnRight"]); __T.answerPrediction(); }); }
    if (!(await pg.isEnabled("#btn-run"))) { console.log(`  ${lv} 第 ${t} 次：RUN 無法按，略過`); continue; }
    await pg.click("#btn-run");
    for (let k = 0; k < 600; k++) { await pg.waitForTimeout(40); if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue"); if (!(await pg.evaluate(() => running))) break; }
    await pg.waitForTimeout(150);
    const act = await pg.evaluate(() => ({ ship: [state.ship.x, state.ship.y], bottles: state.bottles.map(w => [w.id, w[0], w[1]]).sort((a, b) => a[0] - b[0]) }));
    const pb = pred.bottles.map(w => [w[0], w[1], w[2]]).sort((a, b) => a[0] - b[0]);
    preds.push(JSON.stringify(pb) === JSON.stringify(act.bottles) && pred.ship.x === act.ship[0] && pred.ship.y === act.ship[1]);

  }
  out[lv] = { phases: saved.concat(await pg.evaluate(() => window.__probe.report())), preds };
  await ctx.close();
}
await b.close(); srv.close();
fs.mkdirSync(path.join(HERE, "results"), { recursive: true }); fs.writeFileSync(path.join(HERE, "results/anim-sync.json"), JSON.stringify(out, null, 1));
const verbose = process.env.VERBOSE;
const rows = [];
for (const [lv, { phases, preds }] of Object.entries(out)) {
  const agg = { pageJumps: [], lv, turns: phases.length, kinds: new Set(), maxN: 0, startSpread: 0, endSpread: 0, durs: new Set(), jumps: 0, late: 0, visEndSpread: 0, lateObjs: [],
    cov: { 分散漂移: 0, 聚集: 0, 堆疊一起漂: 0, 跟進空格: 0, 礁石阻擋: 0, 處理區阻擋: 0, 跨邊界: 0, 小船漂移: 0, 小船受阻: 0 }, pred: `${preds.filter(Boolean).length}/${preds.length}` };
  for (const ph of phases) {
    const f = ph.flow || {}; (f.kinds || "").split("、").filter(Boolean).forEach(k => agg.kinds.add(k)); agg.maxN = Math.max(agg.maxN, f.n || 0);
    if (f.moves > 1) agg.cov.分散漂移++; if (f.clusters) agg.cov.聚集++; if (f.stackMoves) agg.cov.堆疊一起漂++; if (f.follow) agg.cov.跟進空格++;
    if (/reef/.test(f.blocks || "")) agg.cov.礁石阻擋++; if (/zone/.test(f.blocks || "")) agg.cov.處理區阻擋++; if (f.wrap) agg.cov.跨邊界++;
    if (f.ship === "drift") agg.cov.小船漂移++; else if (f.ship) agg.cov.小船受阻++;
    if (ph.pageJump > 1) agg.pageJumps.push(`回合${ph.turn} ${ph.pageJump}px`);
    const o = ph.objs.filter(x => x.callStart != null);
    const ss = o.map(x => x.callStart), ee = o.map(x => x.callEnd);
    agg.startSpread = Math.max(agg.startSpread, Math.max(...ss) - Math.min(...ss));
    agg.endSpread = Math.max(agg.endSpread, Math.max(...ee) - Math.min(...ee));
    o.forEach(x => x.durs.forEach(d => agg.durs.add(d)));
    agg.jumps += ph.objs.reduce((n, x) => n + x.jumps, 0);
    ph.objs.forEach(x => { if (x.late > 1) agg.lateObjs.push(`回合${ph.turn} ${x.kind} ${x.late}px`); agg.late = Math.max(agg.late, x.late); });
    if (verbose) { console.log(` ${lv} 回合${ph.turn} [${ph.tag}] 洋流${ph.dir} ${JSON.stringify(f)}`); ph.objs.forEach(x => console.log(`    ${x.who.padEnd(6)} ${x.kind.padEnd(6)} 呼叫 ${x.callStart}→${x.callEnd} 長度${x.durs} 畫面 ${x.start}→${x.end} 瞬移${x.jumps} 結束後位移${x.late}px`)); }
  }
  rows.push(agg);
}
for (const a of rows) console.log(`\n#### ${a.lv}｜洋流階段 ${a.turns} 次｜海廢最多 ${a.maxN} 個（${[...a.kinds].join("、")}）｜預判＝實際 ${a.pred}
  動畫啟動時間差最大 ${a.startSpread}ms｜動畫結束時間差最大 ${a.endSpread}ms｜預定長度 ${[...a.durs].join("/")}ms
  看得見的瞬移 ${a.jumps} 次｜動畫結束後才移動 ${a.lateObjs.length ? a.lateObjs.slice(0, 6).join("；") + (a.lateObjs.length > 6 ? ` …共 ${a.lateObjs.length} 個` : "") : "無（≤1px）"}
  地圖整體跳動（頁面捲動，不算物件不同步）：${a.pageJumps.length ? a.pageJumps.join("；") : "無"}
  涵蓋：${Object.entries(a.cov).map(([k, v]) => `${k}${v}`).join("、")}`);

// ── 判定（容許瀏覽器影格誤差：60fps 一格約 16.7ms）──
const FRAME = 17, fails = [];
for (const a of rows) {
  if (a.startSpread > FRAME) fails.push(`${a.lv}：同一批動畫啟動時間差 ${a.startSpread}ms（> ${FRAME}ms）`);
  if (a.endSpread > 2 * FRAME) fails.push(`${a.lv}：動畫結束時間差 ${a.endSpread}ms（> ${2 * FRAME}ms），有物件比較晚到`);
  if (a.durs.size !== 1) fails.push(`${a.lv}：預定動畫長度不一致（${[...a.durs].join("/")}ms）`);
  if (a.jumps) fails.push(`${a.lv}：看得見的瞬移 ${a.jumps} 次（海廢跳開或跳回）`);
  if (a.lateObjs.length) fails.push(`${a.lv}：動畫結束後才移動 ${a.lateObjs.length} 個（例如 ${a.lateObjs[0]}）`);
  const [ok, n] = a.pred.split("/").map(Number); if (ok !== n) fails.push(`${a.lv}：預判與實際位置不一致 ${n - ok} 回合`);
  for (const k of ["分散漂移", "聚集", "堆疊一起漂", "跟進空格", "礁石阻擋", "處理區阻擋", "跨邊界", "小船漂移", "小船受阻"]) if (!a.cov[k]) fails.push(`${a.lv}：沒有測到「${k}」`);
}
console.log(fails.length ? "\n結果：失敗\n- " + fails.join("\n- ") : "\n結果：全部通過（所有物件同一批開始、同時結束、無瞬移、預判＝實際）");
process.exit(fails.length ? 1 : 0);
