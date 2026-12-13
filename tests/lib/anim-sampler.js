(() => {
  const P = window.__probe = { phases: [], cur: null };
  const origAnimate = Element.prototype.animate;
  Element.prototype.animate = function (k, o) {
    const a = origAnimate.call(this, k, o);
    if (P.cur || (document.getElementById("board") || {classList:{contains:()=>false}}).classList.contains("flowing")) {
      const c = { who: this.dataset && this.dataset.wid ? "w" + this.dataset.wid : this.classList.contains("ship-img") ? "ship" : "?", t: performance.now(), dur: (o && o.duration) || o, fin: null };
      (P.cur ? P.cur.calls : (P.pending = P.pending || [])).push(c);
      a.finished.then(() => { c.fin = performance.now(); }).catch(() => {});
    }
    return a;
  };
  const snap = () => {
    const board = document.getElementById("board"); if (!board) return null;
    const m = {};
    const br = board.getBoundingClientRect();   // 以地圖為基準：頁面捲動不算物件移動（另外記錄在 __page）
    board.querySelectorAll("[data-wid], .ship-img").forEach(el => {
      const r = el.getBoundingClientRect(); const id = el.dataset.wid ? "w" + el.dataset.wid : "ship";
      m[id] = { x: r.left + r.width / 2 - br.left, y: r.top + r.height / 2 - br.top, op: +getComputedStyle(el).opacity, kind: el.dataset.wid ? (el.getAttribute("alt") || "") : "小船" };
    });
    m.__page = { x: br.left, y: br.top };   // 地圖本身在畫面上的位置（頁面捲動或版面高度改變時會跳）
    return m;
  };
  const loop = () => {
    const board = document.getElementById("board");
    const flowing = board && board.classList.contains("flowing");
    if (flowing && !P.cur) P.cur = { tag: P.tag, flow: P.lastFlow, calls0: (P.pending = []), t0: performance.now(), frames: [], calls: P.pending, turn: typeof playingTurn === "function" ? playingTurn() : null, dir: (P.boundary && P.boundary.dir) || (P.lastFlow && P.lastFlow.dir) || (() => { try { return currentForTurn(playingTurn()).dir; } catch (e) { return "?"; } })(), type: (P.boundary && P.boundary.type) || (P.lastFlow && P.lastFlow.type) || "current", arrow: [] };
    // 4.5B-8：測試用的「模擬掉影格」（只有 anim-sync --simulate-drop 會設定；正常測試不會跳過任何影格）
    const D = window.__ANIM_DROP_TEST, now = performance.now();
    const base = P.cur && P.cur.calls.length ? Math.min(...P.cur.calls.map(c => c.t)) : null;   // 以第一個動畫呼叫為起點（跨邊界在 700ms 的中點換位置）
    const dropNow = !!(D && base != null && (now - base) >= D.from && (now - base) <= D.to);
    if (P.cur && !dropNow) P.cur.frames.push({ t: now, m: snap() });
    // Stage 4.5C-2：背景箭頭的實際動畫位移（::after 的 translate 計算值），用來驗證方向；不看 data-flow 或旋轉角度
    if (P.cur && !dropNow) { const c = board.querySelector(".cell"); if (c) { const tr = getComputedStyle(c, "::after").translate; const m2 = String(tr).match(/(-?[\d.]+)(?:px|%)(?:\s+(-?[\d.]+)(?:px|%))?/); P.cur.arrow.push({ t: now, x: m2 ? +m2[1] : 0, y: m2 && m2[2] ? +m2[2] : 0, raw: String(tr) }); } }
    if (!flowing && P.cur) { P.phases.push(P.cur); P.cur = null; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // 記錄這一次洋流的情況（漂移／受阻原因／聚集／跨邊界／跟進空格／小船事件），用來統計涵蓋範圍
  addEventListener("load", () => {
    // Stage 4.5C-2：Level 3 的洋流與風的每一格是連續的幾段（中間沒有任何一個影格不在 flowing），
    // 所以在每一段環境更新開始時切開，並記下這一段的種類與方向
    for (const name of ["applyCurrentUpdate", "applyWindStep"]) {
      const o = window[name]; if (typeof o !== "function") continue;
      window[name] = function (ph) { if (P.cur) { P.phases.push(P.cur); P.cur = null; } P.boundary = { type: ph.type, dir: ph.dir, step: ph.step || null }; return o.apply(this, arguments); };
    }
    const orig = window.computePhase;
    window.computePhase = function (ph) {
      const f = orig.apply(this, arguments);
      if (ph && (ph.type === "current" || ph.type === "wind")) {   // Stage 4.5C-2：風的每一格也記錄
        const startPos = new Map(state.bottles.map(w => [w[0] + "," + w[1], w.id]));
        P.lastFlow = {
          moves: f.moves.reduce((n, m) => n + m.ids.length, 0),
          wrap: f.moves.filter(m => m.wrapped).reduce((n, m) => n + m.ids.length, 0),
          follow: f.moves.filter(m => startPos.has(m.to[0] + "," + m.to[1]) || (state.ship.x === m.to[0] && state.ship.y === m.to[1])).length,
          blocks: f.blocks.map(b => b.reason + "×" + b.ids.length).join(" "),
          clusters: f.clusters.length, stackMoves: f.moves.filter(m => m.ids.length > 1).length,
          ship: f.ship ? f.ship.event : null, type: ph.type, dir: ph.dir, step: ph.step || null,
          kinds: [...new Set(state.bottles.map(w => (WASTE_TYPES[w[2]] || {}).label || w[2]))].join("、"), n: state.bottles.length };
      }
      return f;
    };
  });
  /** 4.5B-8：相鄰兩個取樣影格的判定（判斷標準與原本相同：移動 > 0.3 格、兩個影格的不透明度都 > 0.05）
   *  - 取樣間隔正常（≤ 正常間隔的 1.5 倍）→ 確認是看得見的瞬移（FAIL）
   *  - 取樣間隔異常（> 1.5 倍）→ 資料不足、無法判斷（INCONCLUSIVE）：間隔太長時，正常移動一格的海廢也會超過 0.3 格，
   *    分不出是瞬移還是正常移動；由 anim-sync.mjs 用同一個情境重新取樣，真正的瞬移在正常取樣中仍會判為 FAIL
   *  回傳 "ok"／"jump"／"unsure" */
  const classify = window.__animClassify = (a, b, gap, medGap, cell) => {
    const dp = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(dp > cell * .3 && b.op > .05 && a.op > .05)) return "ok";
    if (gap > medGap * 1.5) return "unsure";
    return "jump";
  };
  P.report = () => P.phases.map(ph => {
    const T0 = ph.calls.length ? Math.min(...ph.calls.map(c => c.t)) : ph.t0;
    const ids = new Set(); ph.frames.forEach(f => f.m && Object.keys(f.m).forEach(k => k !== "__page" && ids.add(k)));
    // 地圖整體在畫面上的跳動（頁面捲動／版面高度改變），和物件同步與否分開記錄
    const pg = ph.frames.filter(f => f.m && f.m.__page).map(f => f.m.__page);
    let pageJump = 0; for (let i = 1; i < pg.length; i++) pageJump = Math.max(pageJump, Math.round(Math.hypot(pg[i].x - pg[i - 1].x, pg[i].y - pg[i - 1].y)));
    const cell = (() => { const c = document.querySelectorAll("#board .cell"); return c.length > 1 ? c[1].getBoundingClientRect().left - c[0].getBoundingClientRect().left : 60; })();
    // 這一段洋流動畫的正常取樣間隔（中位數）
    const gaps = []; for (let i = 1; i < ph.frames.length; i++) gaps.push(ph.frames[i].t - ph.frames[i - 1].t);
    const medGap = gaps.length ? gaps.slice().sort((x, y) => x - y)[Math.floor(gaps.length / 2)] : 16.7;
    const objs = [...ids].map(id => {
      const fr = ph.frames.filter(f => f.m && f.m[id]).map(f => ({ t: f.t, ...f.m[id] }));
      const p0 = fr[0]; let start = null, end = null, jumps = [], unsure = [];
      for (let i = 1; i < fr.length; i++) {
        const d0 = Math.hypot(fr[i].x - p0.x, fr[i].y - p0.y), dp = Math.hypot(fr[i].x - fr[i - 1].x, fr[i].y - fr[i - 1].y);
        const dop = Math.abs(fr[i].op - fr[i - 1].op);
        if (start == null && (d0 > 1 || Math.abs(fr[i].op - p0.op) > .03)) start = fr[i - 1].t;
        if (dp > 1 || dop > .03) end = fr[i].t;
        const gap = fr[i].t - fr[i - 1].t, cls = classify(fr[i - 1], fr[i], gap, medGap, cell);
        if (cls === "jump") jumps.push(`${Math.round(fr[i].t - T0)}ms 瞬移 ${Math.round(dp)}px（取樣間隔 ${Math.round(gap)}ms，不透明度 ${fr[i - 1].op.toFixed(2)}→${fr[i].op.toFixed(2)}）`);
        else if (cls === "unsure") unsure.push({ t: Math.round(fr[i].t - T0), gap: Math.round(gap), medGap: Math.round(medGap * 10) / 10, dp: Math.round(dp),
          from: { x: Math.round(fr[i - 1].x), y: Math.round(fr[i - 1].y), op: +fr[i - 1].op.toFixed(2) }, to: { x: Math.round(fr[i].x), y: Math.round(fr[i].y), op: +fr[i].op.toFixed(2) } });
      }
      const myc = ph.calls.filter(c => c.who === id);
      const calls = myc.map(c => `${Math.round(c.t - T0)}+${c.dur}→${c.fin == null ? "?" : Math.round(c.fin - T0)}`);
      const final = fr[fr.length - 1];
      const lastCall = ph.calls.filter(c => c.who === id).reduce((m, c) => Math.max(m, c.t + c.dur), T0);
      const atEnd = fr.filter(f => f.t <= lastCall + 17).pop() || p0;
      const late = Math.round(Math.hypot(final.x - atEnd.x, final.y - atEnd.y) * 10) / 10;
      return { who: id, kind: p0.kind, callStart: myc.length ? Math.round(Math.min(...myc.map(c => c.t)) - T0) : null, callEnd: myc.length ? Math.round(Math.max(...myc.map(c => c.fin || 0)) - T0) : null, durs: myc.map(c => c.dur), jumps: jumps.length, jumpNotes: jumps, unsure, start: start == null ? null : Math.round(start - T0), end: end == null ? null : Math.round(end - T0),
        late, note: `結束後再位移 ${late}px 動畫呼叫[${calls.join(",")}] 位移 ${Math.round(Math.hypot(final.x - p0.x, final.y - p0.y))}px ${jumps.join(" ")}` };
    });
    const cs = ph.calls.filter(c => c.who !== "?").map(c => c.t);
    // 背景箭頭：取這一段開始後 60～650ms 內的取樣，最後減最初＝實際移動方向（CSS 動畫 0.7 秒，之後回到原位）
    const ar = (ph.arrow || []).filter(a => a.t - ph.t0 >= 60 && a.t - ph.t0 <= 650);
    const arrow = ar.length >= 2 ? { dx: Math.round(ar[ar.length - 1].x - ar[0].x), dy: Math.round(ar[ar.length - 1].y - ar[0].y), n: ar.length } : { dx: 0, dy: 0, n: ar.length };
    return { turn: ph.turn, dir: ph.dir, type: ph.type, arrow, flow: ph.flow, tag: ph.tag, batchSpread: cs.length ? Math.round(Math.max(...cs) - Math.min(...cs)) : null, cell: Math.round(cell), pageJump, objs };
  });
})();
// 依本回合洋流方向擺放測試情境（只在測試中使用，不影響遊戲）
window.__forceLayout = k => {
  const v = DIR_VEC[currentForTurn(playingTurn()).dir];
  const used = new Set(); const key = (x, y) => x + "," + y;
  const free = (x, y) => isInsideMap(x, y) && !isReef(x, y) && !getZoneAt(x, y) && !used.has(key(x, y));
  const take = (...c) => c.forEach(([x, y]) => used.add(key(x, y)));
  const W = []; const kinds = ["cup", "bottle", "cup", "bottle", "cup", "bottle", "cup", "bottle"]; let ki = k;
  const add = (x, y) => { W.push([x, y, kinds[ki++ % kinds.length]]); take([x, y]); };
  const all = []; for (let y = 1; y <= 8; y++) for (let x = 1; x <= 8; x++) all.push([x, y]);
  // 1) 礁石阻擋＋聚集：A 在礁石前，B 在 A 後面
  for (const [rx, ry] of LEVEL.reefs) { const a = [rx - v.dx, ry - v.dy], b = [rx - 2 * v.dx, ry - 2 * v.dy];
    if (free(...a) && free(...b)) { add(...a); add(...b); break; } }
  // 2) 處理區阻擋
  for (const z of [LEVEL.zoneA, LEVEL.zoneB].filter(Boolean)) { const a = [z[0] - v.dx, z[1] - v.dy]; if (free(...a) && free(a[0] - v.dx, a[1] - v.dy)) { add(...a); take([a[0] - v.dx, a[1] - v.dy]); break; } }
  // 3) 跟進空格：C、D 前後相鄰，C 前方空著
  for (const [x, y] of all) { const c = [x + v.dx, y + v.dy], n = [x + 2 * v.dx, y + 2 * v.dy];
    if (free(x, y) && free(...c) && free(...n) && free(x - v.dx, y - v.dy)) { add(x, y); add(...c); take(n, [x - v.dx, y - v.dy]); break; } }
  // 4) 跨邊界（兩個：一個單獨、k=1 時改成「跨邊界後跟進」）
  for (const [x, y] of all) { const tx = x + v.dx, ty = y + v.dy; if (isInsideMap(tx, ty) || !free(x, y)) continue;
    const wx = ((tx - 1 + 8) % 8) + 1, wy = ((ty - 1 + 8) % 8) + 1; if (!free(wx, wy) || isReef(wx, wy)) continue; add(x, y); take([wx, wy]); break; }
  // 4b) 已聚集的一格（2 個）整體漂移
  for (const [x, y] of all) { const c = [x + v.dx, y + v.dy]; if (free(x, y) && free(...c) && free(x - v.dx, y - v.dy) && (x * 7 + y + k) % 3 === 0) { add(x, y); W.push([x, y, kinds[ki++ % kinds.length]]); take(c, [x - v.dx, y - v.dy]); break; } }
  // 5) 小船：k=0 自由漂移；k=1 被礁石擋住
  let ship = null;
  if (k === 1) for (const [rx, ry] of LEVEL.reefs) { const s = [rx - v.dx, ry - v.dy]; if (free(...s)) { ship = s; break; } }
  if (!ship) for (const [x, y] of all) if (free(x, y) && free(x + v.dx, y + v.dy) && free(x - v.dx, y - v.dy)) { ship = [x, y]; take([x + v.dx, y + v.dy]); break; }
  // 6) 小船空出的格子由海廢跟進（k=0）
  if (k === 0 && free(ship[0] - v.dx, ship[1] - v.dy)) add(ship[0] - v.dx, ship[1] - v.dy);
  // 7) 散落的海廢
  for (const [x, y] of all) { if (W.length >= 9) break; if ((x * 3 + y * 5 + k) % 7 === 0 && free(x, y) && free(x + v.dx, y + v.dy) && free(x - v.dx, y - v.dy)) { add(x, y); take([x + v.dx, y + v.dy]); } }
  __T.setup({ ship: { x: ship[0], y: ship[1], dir: "up" }, wastes: W });
  return true;
};
