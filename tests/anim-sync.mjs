// 真實瀏覽器逐影格量測 Level 2、3 的環境階段（洋流；Level 3 另有風的每一格）：每個物件（海廢 data-wid、小船）的畫面位置與透明度
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright"); import fs from "node:fs"; import http from "node:http"; import path from "node:path";
// 用法：node anim-sync.mjs [--root 專案路徑] [--levels 2-1,2-2] [--turns 8] [--retries 2] [--simulate-drop first|all]
// 4.5B-8：結果分三種
//   PASS          有足夠的影格證明動畫符合規格
//   FAIL          確認有看得見的瞬移（或其他同步問題）；任何一次取樣出現 FAIL 都算 FAIL，不會被重試蓋掉
//   INCONCLUSIVE  取樣間隔異常、資料不足 → 用同一個情境重新取樣（最多 --retries 次）；重試後仍無法判斷就明確回報，不算全部通過
//   --simulate-drop 只用來檢查這套流程：在每段洋流動畫中點附近故意不記錄影格（first：只有第一次取樣；all：每次取樣）
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const HERE = path.dirname(new URL(import.meta.url).pathname);
const root = arg("--root", path.resolve(HERE, ".."));
// Stage 4.5C-2：加上 Level 3（洋流＋風，小船也漂移）
const LEVELS = arg("--levels", "2-1,2-2,2-3,2-4,2-5,3-1,3-2,3-3,3-4,3-5").split(","), TURNS = +arg("--turns", 8);
const RETRIES = +arg("--retries", 2), SIM_DROP = arg("--simulate-drop", "");
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" }[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** 取樣一關（attempt 0 是第一次；重試時把亂數種子還原成同一關開始時的值，重現同一個情境） */
async function sampleLevel(lv, attempt) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const drop = SIM_DROP === "all" || (SIM_DROP === "first" && attempt === 0);
  await ctx.addInitScript({ content: 'window.__TEST_CONFIG={seed:5,speed:1};' + (drop ? "window.__ANIM_DROP_TEST={from:300,to:400};" : "") });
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
  const r = { phases: saved.concat(await pg.evaluate(() => window.__probe.report())), preds };
  await ctx.close();
  return r;
}
const verbose = process.env.VERBOSE;
function aggregate(lv, { phases, preds }) {
  const agg = { unsure: [], pageJumps: [], lv, turns: phases.length, kinds: new Set(), maxN: 0, startSpread: 0, endSpread: 0, durs: new Set(), jumps: 0, late: 0, visEndSpread: 0, lateObjs: [],
    arrowBad: [], arrowUnsure: [], windPhases: 0,
    cov: { 分散漂移: 0, 聚集: 0, 堆疊一起漂: 0, 跟進空格: 0, 礁石阻擋: 0, 處理區阻擋: 0, 跨邊界: 0, 小船漂移: 0, 小船受阻: 0 }, pred: `${preds.filter(Boolean).length}/${preds.length}` };
  for (const ph of phases) {
    const f = ph.flow || {}; (f.kinds || "").split("、").filter(Boolean).forEach(k => agg.kinds.add(k)); agg.maxN = Math.max(agg.maxN, f.n || 0);
    if (f.moves > 1) agg.cov.分散漂移++; if (f.clusters) agg.cov.聚集++; if (f.stackMoves) agg.cov.堆疊一起漂++; if (f.follow) agg.cov.跟進空格++;
    if (/reef/.test(f.blocks || "")) agg.cov.礁石阻擋++; if (/zone/.test(f.blocks || "")) agg.cov.處理區阻擋++; if (f.wrap) agg.cov.跨邊界++;
    if (f.ship === "drift") agg.cov.小船漂移++; else if (f.ship) agg.cov.小船受阻++;
    if (ph.pageJump > 1) agg.pageJumps.push(`回合${ph.turn} ${ph.pageJump}px`);
    // Stage 4.5C-2：背景箭頭方向＝這一段的實際方向（洋流或風）。移動量要超過 4px 才判斷；取樣不足記為無法判斷
    if (ph.type === "wind") agg.windPhases++;
    const want = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[ph.dir];
    if (want && ph.arrow) {
      const { dx, dy, n } = ph.arrow, along = dx * want[0] + dy * want[1], across = Math.abs(dx * want[1]) + Math.abs(dy * want[0]);
      if (n < 3) agg.arrowUnsure.push(`回合${ph.turn} ${ph.type} ${ph.dir}（取樣 ${n} 個）`);
      else if (!(along > 4 && across <= Math.max(2, along * 0.2))) agg.arrowBad.push(`回合${ph.turn} ${ph.type}${ph.flow && ph.flow.step ? ph.flow.step : ""} 應為 ${ph.dir}，實際 (${dx},${dy})`);
    }
    const o = ph.objs.filter(x => x.callStart != null);
    const ss = o.map(x => x.callStart), ee = o.map(x => x.callEnd);
    agg.startSpread = Math.max(agg.startSpread, Math.max(...ss) - Math.min(...ss));
    agg.endSpread = Math.max(agg.endSpread, Math.max(...ee) - Math.min(...ee));
    o.forEach(x => x.durs.forEach(d => agg.durs.add(d)));
    agg.jumps += ph.objs.reduce((n, x) => n + x.jumps, 0);
    ph.objs.forEach(x => (x.unsure || []).forEach(u => agg.unsure.push({ level: lv, turn: ph.turn, obj: x.who, kind: x.kind, ...u })));
    ph.objs.forEach(x => { if (x.late > 1) agg.lateObjs.push(`回合${ph.turn} ${x.kind} ${x.late}px`); agg.late = Math.max(agg.late, x.late); });
    if (verbose) { console.log(` ${lv} 回合${ph.turn} [${ph.tag}] 洋流${ph.dir} ${JSON.stringify(f)}`); ph.objs.forEach(x => console.log(`    ${x.who.padEnd(6)} ${x.kind.padEnd(6)} 呼叫 ${x.callStart}→${x.callEnd} 長度${x.durs} 畫面 ${x.start}→${x.end} 瞬移${x.jumps} 結束後位移${x.late}px`)); }
  }
  agg.arrowUnsure.forEach(u => agg.unsure.push({ level: lv, turn: "-", obj: "背景箭頭", kind: u, t: 0, gap: 0, medGap: 0, dp: 0, from: {}, to: {} }));
  return agg;
}
/** 一次取樣的確定問題（FAIL）；「無法判斷」另外看 agg.unsure */
function failsOf(a) {
  const FRAME = 17, f = [];
  if (a.startSpread > FRAME) f.push(`${a.lv}：同一批動畫啟動時間差 ${a.startSpread}ms（> ${FRAME}ms）`);
  if (a.endSpread > 2 * FRAME) f.push(`${a.lv}：動畫結束時間差 ${a.endSpread}ms（> ${2 * FRAME}ms），有物件比較晚到`);
  if (a.durs.size !== 1) f.push(`${a.lv}：預定動畫長度不一致（${[...a.durs].join("/")}ms）`);
  if (a.jumps) f.push(`${a.lv}：看得見的瞬移 ${a.jumps} 次（海廢跳開或跳回）`);
  if (a.lateObjs.length) f.push(`${a.lv}：動畫結束後才移動 ${a.lateObjs.length} 個（例如 ${a.lateObjs[0]}）`);
  const [ok, n] = a.pred.split("/").map(Number); if (ok !== n) f.push(`${a.lv}：預判與實際位置不一致 ${n - ok} 回合`);
  if (a.arrowBad.length) f.push(`${a.lv}：背景方向動畫和本段方向不同 ${a.arrowBad.length} 次（例如 ${a.arrowBad[0]}）`);
  if (a.lv.startsWith("3-") && !a.windPhases) f.push(`${a.lv}：沒有量到風的階段`);
  for (const k of ["分散漂移", "聚集", "堆疊一起漂", "跟進空格", "礁石阻擋", "處理區阻擋", "跨邊界", "小船漂移", "小船受阻"]) if (!a.cov[k]) f.push(`${a.lv}：沒有測到「${k}」`);
  return f;
}
const out = {}, rows = [], verdicts = {}, fails = [], unsureAll = [];
for (const lv of LEVELS) {
  const seed0 = seed, attempts = [];
  for (let at = 0; at <= RETRIES; at++) {
    if (at > 0) { seed = seed0; console.log(`  ${lv}：第 ${at} 次重新取樣（上一次有 ${attempts[at - 1].unsure.length} 處無法判斷）`); }
    const raw = await sampleLevel(lv, at), agg = aggregate(lv, raw);
    agg.attempt = at; attempts.push(agg); (out[lv] = out[lv] || []).push(raw);
    const f = failsOf(agg);
    if (f.length) { fails.push(...f.map(x => at ? `${x}（第 ${at} 次重新取樣）` : x)); break; }   // 確定的失敗不會被重試蓋掉
    if (!agg.unsure.length) break;                                                           // 資料足夠，這一關通過
  }
  const last = attempts[attempts.length - 1];
  verdicts[lv] = attempts.some(a => failsOf(a).length) ? "FAIL" : last.unsure.length ? "INCONCLUSIVE" : "PASS";
  attempts.forEach(a => a.unsure.forEach(u => unsureAll.push({ attempt: a.attempt, ...u })));
  rows.push(last);
}
await b.close(); srv.close();
fs.mkdirSync(path.join(HERE, "results"), { recursive: true });
fs.writeFileSync(path.join(HERE, "results/anim-sync.json"), JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v[v.length - 1]])), null, 1));
fs.writeFileSync(path.join(HERE, "results/anim-sync-verdict.json"), JSON.stringify({ verdicts, fails, unsure: unsureAll }, null, 1));
for (const a of rows) console.log(`\n#### ${a.lv}｜環境階段 ${a.turns} 次（其中風 ${a.windPhases}）｜背景方向錯誤 ${a.arrowBad.length} 次｜海廢最多 ${a.maxN} 個（${[...a.kinds].join("、")}）｜預判＝實際 ${a.pred}
  動畫啟動時間差最大 ${a.startSpread}ms｜動畫結束時間差最大 ${a.endSpread}ms｜預定長度 ${[...a.durs].join("/")}ms
  看得見的瞬移 ${a.jumps} 次｜無法判斷 ${a.unsure.length} 處${a.attempt ? `（第 ${a.attempt} 次重新取樣）` : ""}｜判定 ${verdicts[a.lv]}｜動畫結束後才移動 ${a.lateObjs.length ? a.lateObjs.slice(0, 6).join("；") + (a.lateObjs.length > 6 ? ` …共 ${a.lateObjs.length} 個` : "") : "無（≤1px）"}
  地圖整體跳動（頁面捲動，不算物件不同步）：${a.pageJumps.length ? a.pageJumps.join("；") : "無"}
  涵蓋：${Object.entries(a.cov).map(([k, v]) => `${k}${v}`).join("、")}`);

// ── 判定（容許瀏覽器影格誤差：60fps 一格約 16.7ms）──
const unsureLvs = Object.entries(verdicts).filter(([, v]) => v === "INCONCLUSIVE").map(([k]) => k);
if (unsureAll.length) {
  console.log("\n無法判斷的取樣（取樣間隔異常，位置與不透明度如下）：");
  unsureAll.forEach(u => console.log(`- ${u.level} 回合${u.turn} 第 ${u.attempt} 次取樣 ${u.obj}（${u.kind}）${u.t}ms：取樣間隔 ${u.gap}ms（正常約 ${u.medGap}ms），位移 ${u.dp}px，(${u.from.x},${u.from.y}) 不透明度 ${u.from.op} → (${u.to.x},${u.to.y}) 不透明度 ${u.to.op}`));
}
console.log("\n各關判定：" + Object.entries(verdicts).map(([k, v]) => `${k} ${v}`).join("、"));
if (fails.length) console.log("\n結果：失敗\n- " + fails.join("\n- "));
else if (unsureLvs.length) console.log(`\n結果：無法判斷（${unsureLvs.join("、")} 重新取樣 ${RETRIES} 次後仍然資料不足；不能算全部通過）`);
else console.log("\n結果：全部通過（所有物件同一批開始、同時結束、無瞬移、預判＝實際）");
process.exit(fails.length ? 1 : unsureLvs.length ? 2 : 0);
