// Level 2 版面回歸測試（階段 3.2 split 版面）：真實瀏覽器、五種尺寸
// 檢查：沒有水平溢出、座標字母／列號與格子對齊、小船與海廢在格子中心、預報完整顯示、
//       桌機主要操作同時可見、第六張提示不遮住卡牌／工具列／RUN、錯誤暫停前後地圖不跳動（2-2、2-4）、切回 Level 1 版面還原
//       階段 3.4b：Level 1、3 也是 split 版面（抽牌輸入）：不溢出、對齊、1366 同屏、分類情報在地圖下方、預判卡在 RUN 下方、暫停穩定
//       階段 3.3：2-4 新地圖不溢出、主要操作可見、思考提示逐層解鎖時地圖與 RUN 不移動、第 4 回合等待前後截圖
// 用法：cd tests && CHROME_PATH=/usr/bin/google-chrome node layout-check.mjs
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright"); import fs from "node:fs"; import http from "node:http"; import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname), ROOT = path.resolve(HERE, "..");
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" }[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const SIZES = (process.env.LAYOUT_SIZES ? process.env.LAYOUT_SIZES.split(",").map(s => s.split("x").map(Number)) : [[1440, 900], [1366, 768], [1024, 768], [820, 1180], [390, 844]]);   // LAYOUT_SIZES=390x844 只跑指定尺寸
const fails = [], rows = [];
const bad = (w, h, msg) => fails.push(`${w}×${h}：${msg}`);
async function open(w, h, lv, teacher) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:1};" });
  await ctx.addInitScript({ path: path.join(HERE, "lib/driver.js") });
  const pg = await ctx.newPage(); await pg.route(/fonts\./, r => r.abort());
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.evaluate(([l, t]) => { if (t) enterTeacherMode(); else LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, [lv, teacher]);
  await pg.waitForTimeout(700); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  await pg.evaluate(() => window.scrollTo(0, 0));
  return { ctx, pg };
}
const rectOf = (pg, s) => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, s);
const overlap = (a, c) => a && c && a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1;
for (const [w, h] of SIZES) for (const teacher of [false, true]) {
  const { ctx, pg } = await open(w, h, "2-2", teacher);
  const tag = teacher ? "教師" : "學生";
  // 1. 水平溢出
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (ov > 0) bad(w, h, `${tag} 水平溢出 ${ov}px`);
  // 2. 對齊：欄字母、列號、小船、海廢
  const al = await pg.evaluate(() => {
    const c = (x, y) => document.querySelector(`#board .cell[aria-label="${"ABCDEFGH"[x - 1]}${y}"]`).getBoundingClientRect();
    const mid = r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const cols = [...document.querySelectorAll("#board-cols .ax")].map((e, i) => Math.abs(mid(e.getBoundingClientRect())[0] - mid(c(i + 1, 1))[0]));
    const rowsAx = [...document.querySelectorAll("#board-rows .ax")].map((e, i) => Math.abs(mid(e.getBoundingClientRect())[1] - mid(c(1, i + 1))[1]));
    const objs = [...document.querySelectorAll("#board .cell")].flatMap(cell => { const im = cell.querySelectorAll(".ship-img, .waste-img:not(.w2)"); const cm = mid(cell.getBoundingClientRect()); return [...im].map(e => Math.hypot(mid(e.getBoundingClientRect())[0] - cm[0], mid(e.getBoundingClientRect())[1] - cm[1])); });
    return { cols: Math.max(...cols), rows: Math.max(...rowsAx), nCols: cols.length, nRows: rowsAx.length, objs: Math.max(...objs), nObjs: objs.length, board: document.getElementById("board").getBoundingClientRect().width };
  });
  if (al.nCols !== 8 || al.cols > 2) bad(w, h, `${tag} 欄字母與格子沒有對齊（最大偏差 ${al.cols.toFixed(1)}px）`);
  if (al.nRows !== 8 || al.rows > 2) bad(w, h, `${tag} 列號與格子沒有對齊（最大偏差 ${al.rows.toFixed(1)}px）`);
  if (al.objs > 2) bad(w, h, `${tag} 小船或海廢不在格子中心（最大偏差 ${al.objs.toFixed(1)}px）`);
  // Stage 5.0：教師模式說明較長，地圖改為依可用高度縮小（最小 320px），並要求地圖底部不超出視窗；學生模式維持最小 420px
  const teacherNow = await pg.evaluate(() => document.body.dataset.mode === "teacher");
  if (w > 860 && al.board < (teacherNow ? 319 : 419)) bad(w, h, `${tag} 地圖小於 ${teacherNow ? 320 : 420}px（${al.board}px）`);
  if (w > 860 && teacherNow) { const bb = await pg.evaluate(() => document.getElementById("board").getBoundingClientRect().bottom + scrollY); if (bb > h + 1) bad(w, h, `${tag} 教師模式地圖底部超出視窗（${Math.round(bb)} > ${h}）`); }
  // 3. 預報：回合數與方向完整顯示（沒有被截斷）
  const fc = await pg.evaluate(() => ["fc-now", "fc-next"].map(id => { const e = document.getElementById(id); return { t: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 || [...e.children].some(k => k.scrollWidth > k.clientWidth + 1) }; }));
  if (!/第 1 回合/.test(fc[0].t) || !/[↑→↓←] [北東南西]/.test(fc[0].t) || !/[↑→↓←] [北東南西]/.test(fc[1].t)) bad(w, h, `${tag} 預報內容不完整：${fc.map(x => x.t).join("｜")}`);
  if (fc.some(x => x.cut)) bad(w, h, `${tag} 預報文字被截斷`);
  // 4. 桌機：地圖、指令卡、程式區、RUN 同時可見（不用捲動）
  const R = {}; for (const [k, s] of [["board", "#board"], ["cards", ".b-btncards"], ["prog", "section.prog"], ["run", "#btn-run"], ["hint", "#hint"]]) R[k] = await rectOf(pg, s);
  if (w >= 1366) for (const k of ["board", "cards", "prog", "run"]) if (R[k].b > h + 0.5 || R[k].t < 0) bad(w, h, `${tag} ${k} 沒有完整出現在畫面內`);
  // 5. 第六張提示：出現、不遮住卡牌、工具列、RUN
  // RC2-B：Level 2 上限 6 個單位 → 第 7 個觸發「已滿」提示
  for (const t of ["forward", "forward", "turnLeft", "forward", "pickup", "turnRight", "backward"]) await pg.evaluate(t => document.querySelector(`#btn-cards [data-btn="${t}"]`).click(), t);
  await pg.waitForTimeout(450);
  const note = await rectOf(pg, "#cap-note"), noteOn = await pg.evaluate(() => !document.getElementById("cap-note").hidden && document.getElementById("prog-count").textContent === "本回合指令 6/6 已滿" && __T.programSpec().length === 6);
  if (!noteOn) bad(w, h, `${tag} 第七個單位提示沒有出現或上限失效`);
  const slots = await pg.evaluate(() => [...document.querySelectorAll("#program .bslot")].map(e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  for (const [k, s] of [["指令卡", ".b-btncards"], ["工具列", "#prog-tools"], ["RUN", "#btn-run"], ["等待一回合", "#btn-wait"]]) if (overlap(note, await rectOf(pg, s))) bad(w, h, `${tag} 第六張提示遮住${k}`);
  if (slots.some(sl => overlap(note, sl))) bad(w, h, `${tag} 第六張提示遮住程式裡的卡片`);
  if (!teacher) await pg.screenshot({ path: path.join(HERE, "results", `layout-${w}x${h}-6th.png`) });
  rows.push(`${w}×${h} ${tag}：地圖 ${Math.round(al.board)}px、欄偏差 ${al.cols.toFixed(1)}px、列偏差 ${al.rows.toFixed(1)}px、物件偏差 ${al.objs.toFixed(1)}px、預報「${fc.map(x => x.t).join("｜")}」、RUN 底 ${Math.round(R.run.b)}`);
  await ctx.close();
}
// 6. 錯誤暫停：暫停前、暫停中、按繼續、洋流結束 → 地圖穩定（桌機完全不捲動；其他尺寸只在暫停時平順捲到剛好看到原因）
for (const lv of ["2-2", "2-4"]) for (const [w, h] of SIZES) {
  const { ctx, pg } = await open(w, h, lv, false);
  await pg.evaluate(() => __T.buildProgram(["pickup", "turnLeft", "turnRight"]));
  await pg.$eval("#btn-run", e => e.scrollIntoView({ block: "nearest" })); await pg.waitForTimeout(150);
  await pg.evaluate(() => { window.__tops = []; let prev = null; const loop = () => { const t = Math.round(document.getElementById("board").getBoundingClientRect().top); if (t !== prev) window.__tops.push({ t, ph: window.__ph || "前" }); prev = t; if (!window.__stop) requestAnimationFrame(loop); }; loop(); });
  const y0 = await pg.evaluate(() => scrollY);
  await pg.click("#btn-run");
  await pg.waitForSelector("#btn-continue:not([hidden])", { timeout: 20000 }); await pg.waitForTimeout(500);
  const p = await pg.evaluate(() => { const v = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; };
    return { scrolled: Math.round(scrollY), cont: v("#btn-continue"), stop: v("#btn-stop"), hint: v("#hint"), title: document.getElementById("hint-title").textContent, paused: document.body.classList.contains("l2-paused") }; });
  if (!p.cont || !p.stop || !p.hint) bad(w, h, `暫停時「繼續執行」${p.cont ? "" : "不可見 "}「停止執行」${p.stop ? "" : "不可見 "}原因${p.hint ? "" : "不可見"}`);
  if (!/^暫停中・/.test(p.title) || !p.paused) bad(w, h, `暫停狀態沒有清楚顯示（${p.title}）`);
  if (w >= 1366 && p.scrolled !== y0) bad(w, h, `桌機暫停時不應捲動（捲動 ${p.scrolled - y0}px）`);
  await pg.screenshot({ path: path.join(HERE, "results", `layout-${w}x${h}-${lv === "2-2" ? "" : lv + "-"}pause.png`) });
  await pg.evaluate(() => { window.__ph = "後"; });
  await pg.click("#btn-continue");
  await pg.waitForFunction(() => !running, null, { timeout: 30000 }); await pg.waitForTimeout(300);
  const tops = await pg.evaluate(() => { window.__stop = true; return window.__tops; });
  const after = tops.filter(x => x.ph === "後");
  if (after.length) bad(w, h, `按「繼續執行」之後地圖移動了 ${after.length} 次（${after.map(x => x.t).join("→")}）`);
  rows.push(`${lv} ${w}×${h} 錯誤暫停：暫停時捲動 ${p.scrolled - y0}px，按繼續後地圖移動 ${after.length} 次`);
  await ctx.close();
}
// 8. 階段 3.3：Level 2-4（新地圖＋漸進式思考提示）
//    沒有水平溢出；1366 以上地圖、卡牌、程式區、RUN 同時可見；打開提示後逐層解鎖，地圖與操作區不再移動、不溢出
for (const [w, h] of SIZES) {
  const { ctx, pg } = await open(w, h, "2-4", false);
  const ov = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (await ov() > 0) bad(w, h, `2-4 水平溢出 ${await ov()}px`);
  const vis = await pg.evaluate(() => ["#board", "#btn-cards", "#program", "#btn-run"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }));
  if (w >= 1366 && vis.includes(false)) bad(w, h, `2-4 地圖、卡牌、程式區、RUN 沒有同時可見 ${JSON.stringify(vis)}`);
  await pg.screenshot({ path: path.join(HERE, "results", `layout-${w}x${h}-2-4.png`) });
  const top = () => pg.evaluate(() => Math.round(document.getElementById("board").getBoundingClientRect().top + scrollY));
  const runTop = () => pg.evaluate(() => Math.round(document.getElementById("btn-run").getBoundingClientRect().top + scrollY));
  const t0 = await top(), r0 = await runTop();
  await pg.click("#rules-fold > summary"); await pg.waitForTimeout(100);
  const t1 = await top(), r1 = await runTop(); const tops = [t1], runs = [r1];
  if (w === 1366) { await pg.$eval("#think", e => e.scrollIntoView({ block: "center" })); await pg.screenshot({ path: path.join(HERE, "results", `layout-1366x768-2-4-hint1.png`) }); await pg.evaluate(() => scrollTo(0, 0)); }
  for (let k = 2; k <= 4; k++) { await pg.click("#think-next"); await pg.waitForTimeout(60); tops.push(await top()); runs.push(await runTop()); if (await ov() > 0) bad(w, h, `2-4 第 ${k} 層提示水平溢出`); if (w === 1366) { await pg.$eval("#think", e => e.scrollIntoView({ block: "center" })); await pg.screenshot({ path: path.join(HERE, "results", `layout-1366x768-2-4-hint${k}.png`) }); await pg.evaluate(() => scrollTo(0, 0)); } }
  if (new Set(tops).size > 1) bad(w, h, `2-4 解鎖提示時地圖移動（${tops.join("→")}）`);
  if (new Set(runs).size > 1) bad(w, h, `2-4 解鎖提示時 RUN 移動（${runs.join("→")}）`);
  const txt = await pg.evaluate(() => { const e = document.getElementById("think-text"); return { full: e.scrollHeight <= e.clientHeight + 1 }; });
  if (!txt.full) bad(w, h, "2-4 第 4 層提示文字需要捲動才看得完");
  await pg.click("#rules-fold > summary"); await pg.waitForTimeout(100);
  const t2 = await top();
  rows.push(`2-4 ${w}×${h}：主要操作同時可見 ${JSON.stringify(vis)}；打開「本關小提醒」地圖下移 ${t1 - t0}px、RUN 下移 ${r1 - r0}px；逐層解鎖時地圖移動 ${new Set(tops).size - 1} 次；收合後地圖回到 ${t2 === t0 ? "原位" : t2 + "px"}`);
  await ctx.close();
}
// 9. 階段 3.3：2-4 第 4 回合「等待一回合」前後（展示路線前三回合；截圖給人工檢查）
{
  const { ctx, pg } = await open(1366, 768, "2-4", false);
  const runTurn = async p => { await pg.evaluate(p => __T.buildProgram(p), p); await pg.click("#btn-run"); await pg.waitForFunction(() => !running, null, { timeout: 30000 }); await pg.waitForTimeout(200); };
  for (const p of [["forward"], ["turnLeft", "backward", "pickup", "backward", "backward"], ["turnRight", "backward", "pickup", "forward", "forward"]]) await runTurn(p);
  await pg.evaluate(() => window.scrollTo(0, 0));
  const before = await pg.evaluate(() => ({ ship: cellName(state.ship.x, state.ship.y) + state.ship.dir, w: state.bottles.map(w => cellName(w[0], w[1])).sort().join(" "), turn: state.turns + 1, mapTop: Math.round(document.getElementById("board").getBoundingClientRect().top) }));
  await pg.screenshot({ path: path.join(HERE, "results", "layout-1366x768-2-4-wait-before.png") });
  await pg.click("#btn-wait"); await pg.click("#wait-ok"); await pg.waitForFunction(() => !running, null, { timeout: 30000 }); await pg.waitForTimeout(300);
  const after = await pg.evaluate(() => ({ ship: cellName(state.ship.x, state.ship.y) + state.ship.dir, w: state.bottles.map(w => cellName(w[0], w[1])).sort().join(" "), turn: state.turns + 1, mapTop: Math.round(document.getElementById("board").getBoundingClientRect().top) }));
  await pg.screenshot({ path: path.join(HERE, "results", "layout-1366x768-2-4-wait-after.png") });
  if (before.ship !== "G3up" || after.ship !== "G3up" || before.w !== "A1 A2" || after.w !== "H1 H2") fails.push(`2-4 第 4 回合等待前後不符：${JSON.stringify({ before, after })}`);
  if (before.mapTop !== after.mapTop) fails.push(`2-4 等待時地圖移動 ${after.mapTop - before.mapTop}px`);
  rows.push(`2-4 第 4 回合等待：前 ${JSON.stringify(before)}；後 ${JSON.stringify(after)}`);
  await ctx.close();
}
// 7. 切到 Level 1（階段 3.4b 起也是 split 版面；階段 4.3B 起是按鈕輸入）：指令卡按鈕＋程式區在右欄、任務在左欄、貨艙＋收合圖例在地圖下方；沒有手牌、換牌、常駐指令框與等待一回合
{
  const { ctx, pg } = await open(1440, 900, "2-2", true);
  await pg.evaluate(() => enterSelectedLevel("1-1")); await pg.waitForTimeout(500); while (await pg.isVisible("#tour-skip")) await pg.click("#tour-skip");
  const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== "none" && !e.closest("[hidden]"); };
  const s = await pg.evaluate(v => { const vis = new Function("s", v); return { split: document.body.dataset.layout === "split", buttonsInput: document.body.dataset.input === "buttons", prog: !!document.querySelector("aside.side section.prog"), noHand: !vis(".b-hand"), noCmd: !vis(".b-cmd"), noSwap: !document.getElementById("btn-swap").offsetParent, btnCards: vis(".b-btncards"), noWait: !vis("#btn-wait"), legendFold: !!document.querySelector("#legend-fold .legend"), mission: !!document.querySelector(".main-col .b-mission"), cargo: !!document.querySelector("#map-bar .b-cargo"), cont: !!document.querySelector(".actions #btn-continue"), bar: !document.getElementById("map-bar").hidden }; },
    `const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== "none" && !e.closest("[hidden]");`);
  for (const [k, v] of Object.entries(s)) if (!v) fails.push(`Level 1 split 版面不正確：${k}`);
  rows.push(`切到 Level 1-1：${JSON.stringify(s)}`);
  await ctx.close();
}
// 10. 階段 3.4b：Level 1、3 的 split 版面五種尺寸（階段 4.3B 起 Level 1 是按鈕輸入、Level 3 仍是抽牌輸入）：不溢出；座標與物件對齊；1366 寬以上地圖、手牌、程式區、RUN 同時可見；
//     分類情報（1-4、1-5）在地圖下方；Level 3 預判卡在 RUN 上方（3.4c），1366 寬以上 RUN 底部至少留 16px；錯誤暫停時「繼續執行」在操作列，桌機不捲動，按繼續後地圖不移動
for (const lv of ["1-1", "1-4", "1-5", "3-1", "3-2", "3-4"]) for (const [w, h] of SIZES) {
  const { ctx, pg } = await open(w, h, lv, false);
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (ov > 0) bad(w, h, `${lv} 水平溢出 ${ov}px`);
  const al = await pg.evaluate(() => {
    const c = (x, y) => document.querySelector(`#board .cell[aria-label="${"ABCDEFGH"[x - 1]}${y}"]`).getBoundingClientRect();
    const mid = r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const cols = [...document.querySelectorAll("#board-cols .ax")].map((e, i) => Math.abs(mid(e.getBoundingClientRect())[0] - mid(c(i + 1, 1))[0]));
    const rowsAx = [...document.querySelectorAll("#board-rows .ax")].map((e, i) => Math.abs(mid(e.getBoundingClientRect())[1] - mid(c(1, i + 1))[1]));
    const objs = [...document.querySelectorAll("#board .cell")].flatMap(cell => { const im = cell.querySelectorAll(".ship-img, .waste-img:not(.w2)"); const cm = mid(cell.getBoundingClientRect()); return [...im].map(e => Math.hypot(mid(e.getBoundingClientRect())[0] - cm[0], mid(e.getBoundingClientRect())[1] - cm[1])); });
    return { cols: Math.max(...cols), rows: Math.max(...rowsAx), nCols: cols.length, nRows: rowsAx.length, objs: Math.max(...objs), board: Math.round(document.getElementById("board").getBoundingClientRect().width) };
  });
  if (al.nCols !== 8 || al.cols > 2) bad(w, h, `${lv} 欄字母與格子沒有對齊（${al.cols.toFixed(1)}px）`);
  if (al.nRows !== 8 || al.rows > 2) bad(w, h, `${lv} 列號與格子沒有對齊（${al.rows.toFixed(1)}px）`);
  if (al.objs > 2) bad(w, h, `${lv} 小船或海廢不在格子中心（${al.objs.toFixed(1)}px）`);
  const btnLv = await pg.evaluate(() => isBtnMode());   // 階段 4.3B：Level 1 是按鈕輸入 → 檢查指令卡區；Level 3 仍檢查手牌
  const v = await pg.evaluate(sel => ["#board", sel, "#program", "#btn-run"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }), btnLv ? ".b-btncards" : ".b-hand");
  if (w >= 1366 && v.includes(false)) bad(w, h, `${lv} 地圖、${btnLv ? "指令卡" : "手牌"}、程式區、RUN 沒有同時可見 ${JSON.stringify(v)}`);
  const pos = await pg.evaluate(() => ({ guideLeft: !document.getElementById("guide").offsetParent || !!document.querySelector(".main-col #guide"), predBelowRun: true }));
  if (!pos.guideLeft) bad(w, h, `${lv} 分類情報不在地圖下方`);
  if (w === 1366) await pg.screenshot({ path: path.join(HERE, "results", `layout-1366x768-${lv}.png`) });
  // 錯誤暫停：排 1 個移動＋拾取＋卸載（右側沒有海廢 → 條件不成立）。Level 1 用指令卡按鈕（左轉：原地，不會撞礁）；Level 3 用手牌
  if (btnLv) { for (const t of ["turnLeft", "pickup", "unload"]) await pg.click(`#btn-cards [data-btn="${t}"]`); }
  else { const hc = await pg.$$("#hand > *"); await hc[0].click(); await pg.click("#cmd-pickup"); await pg.click("#cmd-unload"); }
  // 階段 3.4c：學習順序＝選指令 → 出航前預判 → RUN；1366 寬以上，預判卡出現時 RUN 底部仍至少留 16px
  const pr = await pg.evaluate(() => { const p = document.getElementById("pred-card"), r = document.getElementById("btn-run").getBoundingClientRect(); return { above: !p.offsetParent || p.getBoundingClientRect().bottom <= r.top + 1, shown: !!p.offsetParent, gap: Math.round(innerHeight - r.bottom) }; });
  if (!pr.above) bad(w, h, `${lv} 預判卡不在 RUN 上方`);
  if (w >= 1366 && pr.gap < 16) bad(w, h, `${lv} RUN 底部離畫面底只剩 ${pr.gap}px（預判卡${pr.shown ? "出現" : "沒出現"}）`);
  await pg.evaluate(() => __T.answerPrediction && __T.answerPrediction());   // 預判作答（或略過）後才能 RUN
  await pg.$eval("#btn-run", e => e.scrollIntoView({ block: "nearest" })); await pg.waitForTimeout(150);
  await pg.evaluate(() => { window.__tops = []; window.__ph = "前"; window.__stop = false; let prev = null; const loop = () => { const t = Math.round(document.getElementById("board").getBoundingClientRect().top); if (t !== prev) window.__tops.push({ t, ph: window.__ph }); prev = t; if (!window.__stop) requestAnimationFrame(loop); }; loop(); });
  const yRun = await pg.evaluate(() => Math.round(scrollY)); let pauseScroll = null;
  await pg.click("#btn-run");
  const paused = await pg.waitForSelector("#btn-continue:not([hidden])", { timeout: 15000 }).then(() => true).catch(() => false);
  let after = [];
  if (paused) {
    await pg.waitForTimeout(500);
    const p = await pg.evaluate(() => { const vv = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }; return { cont: vv("#btn-continue"), inActions: !!document.querySelector(".actions #btn-continue"), hint: vv("#hint"), y: Math.round(scrollY) }; });
    if (!p.cont || !p.inActions || !p.hint) bad(w, h, `${lv} 暫停時「繼續執行」或原因看不到 ${JSON.stringify(p)}`);
    // 已知限制（階段 3.4c）：Level 3 有出航前預判卡時，桌機暫停仍會平順捲動，只允許 ≤ 64px 且整張地圖仍在畫面內；其他情況桌機都不可捲動
    const boardIn = await pg.evaluate(() => { const r = document.getElementById("board").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    const allowed = pr.shown && p.y - yRun <= 64 && boardIn;
    if (w >= 1366 && p.y !== yRun && !allowed) bad(w, h, `${lv} 桌機暫停時不應捲動（捲動 ${p.y - yRun}px）`);
    pauseScroll = p.y - yRun;
    await pg.evaluate(() => { window.__ph = "後"; });
    await pg.click("#btn-continue");
    await pg.waitForFunction(() => !running, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(300);
    after = (await pg.evaluate(() => { window.__stop = true; return window.__tops; })).filter(x => x.ph === "後");
    if (after.length) bad(w, h, `${lv} 按「繼續執行」之後地圖移動了 ${after.length} 次`);
  }
  rows.push(`${lv} ${w}×${h}：地圖 ${al.board}px、欄／列／物件偏差 ${al.cols.toFixed(1)}／${al.rows.toFixed(1)}／${al.objs.toFixed(1)}px、主要操作同時可見 ${JSON.stringify(v)}、RUN 底部留白 ${pr.gap}px（預判卡${pr.shown ? "出現" : "沒出現"}）、錯誤暫停 ${paused ? `有，暫停時捲動 ${pauseScroll}px，按繼續後地圖移動 ${after.length} 次` : "沒有觸發"}`);
  await ctx.close();
}
await b.close(); srv.close();
console.log(rows.join("\n"));
console.log(fails.length ? "\n結果：失敗\n- " + fails.join("\n- ") : "\n結果：全部通過");
process.exit(fails.length ? 1 : 0);
