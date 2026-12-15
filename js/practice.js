// RC3-C：四個獨立的 4×4 互動練習（1-4 迴圈、2-1 洋流、3-1 天氣、3-4 解纏）
// ・和正式關卡完全分開：不改正式的 state、program、records、回合、成績、貨艙、教師紀錄或進度
// ・規則就是正式引擎：練習在「沙盒」裡暫時把 LEVEL／state 換成練習用的小地圖，呼叫同一個 executeProgram、
//   endOfTurnPhases、computePhase、commitPhase（js/engine.js；LEVEL.mapSize＝4），跑完立刻換回來（同步執行，中間沒有等待）
//   → 指令→洋流→風的順序、強風逐格、漂移不改船頭、撞礁／邊界、解纏與拾取都和正式遊戲一致；動畫只是播放引擎記下的每一格
// ・棋盤：assets/rc3/practice/board_4x4.webp（已畫好格線，不再疊一層格線）；物件放在實際量到的 16 格中心
// ・動畫：從原格中心連續滑到下一格中心（一格一格）；動畫中按鈕停用、防連點；關閉或重來時取消所有計時與動畫
// ・學生要真的操作（排指令、等待、選格子）；失敗給具體線索，可以重試或看示範，不強迫答對才能離開
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const BOAT = { up: "north", right: "east", down: "south", left: "west" };
  const ARROW = { up: "↑", right: "→", down: "↓", left: "←" };
  const DIRZH = { up: "北", right: "東", down: "南", left: "西" };
  const FX_CUR = { up: "current_north", right: "current_east", down: "current_south", left: "current_west" };
  const COLS = "ABCD";
  // board_4x4.webp（1024×1018）實際量到的格線：x 11／270／510／754／1013、y 10／258／509／749／1007 → 每格中心（%）
  const CX = [13.72, 38.09, 61.72, 86.28], CY = [13.16, 37.67, 61.79, 86.25], CELL_W = 24.4, CELL_H = 24.4;
  const OBJ = 0.64;   // 船與海廢約為格子的 64%
  const reduce = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const STEP_MS = () => (reduce() ? 60 : TEST ? 160 : 560);   // RC3.1-D17：每一格滑動稍微放慢，平板上看得清楚
  const done = new Set();   // 這次網頁已經完成（或跳過）的練習
  let cur = null, busy = false, token = 0;
  const CANCEL = { cancel: true };
  const wait = ms => { const t = token; return new Promise((res, rej) => { const h = setTimeout(() => (t === token ? res() : rej(CANCEL)), ms); timers.add(h); }); };
  const timers = new Set();
  const cancelAll = () => { token++; timers.forEach(clearTimeout); timers.clear(); busy = false; };

  const PRACTICES = {
    loop: { level: "1-4", title: "迴圈練習：用兩個單位拾取寶特瓶" },
    current: { level: "2-1", title: "洋流練習：大家一起漂" },
    weather: { level: "3-1", title: "天氣練習：指令 → 洋流 → 風" },
    untangle: { level: "3-4", title: "解纏練習：先解開，再拾取" },
  };
  const forLevel = id => Object.keys(PRACTICES).find(k => PRACTICES[k].level === id) || null;
  const BASE = { mapSize: 4, reefs: [], zoneA: [90, 90], zoneB: [91, 91], zoneNames: { A: "回收區", B: "垃圾區" }, cargoCapacity: 4, stackLimit: 2, wasteWord: "海廢" };

  // ===== 沙盒：用正式引擎跑練習（同步；結束一定把 LEVEL、state 換回正式遊戲） =====
  // turns：[{ prog, env }]，每一回合＝程式（空的＝等待）＋（env 時）回合結束的洋流與風；回傳每一回合的 frames
  function simulateSeq(PL, setup, turns) {
    const savedLevel = LEVEL, saved = Object.assign({}, state);
    const outs = [];
    try {
      LEVEL = Object.assign({}, BASE, PL);
      const fresh = createInitialState();
      Object.assign(state, fresh, { turns: 0 });
      if (setup) setup(state);
      for (const T of turns) {
        const frames = [];
        const snap = (kind, extra) => frames.push(Object.assign({ kind, ship: { ...state.ship }, bottles: state.bottles.map(w => ({ id: w.id, x: w[0], y: w[1], ent: !!w.entangled, img: wasteImg(w) })), cargo: state.cargo.length }, extra || {}));
        snap("start");
        const cards = new Map(); let nid = 1;
        const card = t => { const id = nid++; cards.set(id, t); return { kind: "card", id }; };
        const items = T.prog.map(it => it.kind === "loop" ? { kind: "loop", id: nid++, body: it.body.map(card) }
          : ["pickup", "unload", "untangle"].includes(it.type) ? { kind: "cmd", type: it.type } : card(it.type));
        const gen = executeProgram(items, id => cards.get(id));
        let st = gen.next(), pass = null;
        while (!st.done) {
          const e = st.value;
          if (e.ev === "loopPass") pass = e.pass;
          if (e.ev === "loopEnd") pass = null;
          if (e.ev === "move") snap("cmd", { type: e.type, status: e.status, code: e.code || (e.res && e.res.error) || null, pass });
          if (e.ev === "cmd") snap("cmd", { type: e.type, status: e.r.ok ? "ok" : "warn", code: e.r.code || null, pass: null });
          st = gen.next();
        }
        const run = st.value;
        if (T.env) for (const ph of endOfTurnPhases(state.turns + 1)) { const r = computePhase(ph); commitPhase(ph, r); snap(ph.type, { dir: ph.dir, step: ph.step || 1, of: ph.of || 1, shipEvent: r.ship ? r.ship.event : null }); }
        state.turns++;
        outs.push({ frames, fatal: run.fatal ? (run.fatal.error || "fatal") : null, end: frames[frames.length - 1] });
      }
    } finally {
      LEVEL = savedLevel;
      Object.keys(state).forEach(k => { if (!(k in saved)) delete state[k]; });
      Object.assign(state, saved);
    }
    return outs;
  }
  const simulate = (PL, setup, prog, env) => simulateSeq(PL, setup, [{ prog, env }])[0];
  const IMG_OF = { bottle: "bottle", cup: "cup", snack_bag: "snack_bag" };
  function wasteImg(w) { if (w[2] === "plastic") return w[3] === "dirty" ? "plastic_dirty" : "plastic_clean"; if (w[2] === "foam") return w[3] === "dirty" ? "foam_dirty" : "foam_clean"; return IMG_OF[w[2]] || "bottle"; }

  // ===== 視窗 =====
  function build() {
    if ($("practice-dlg")) return;
    const d = document.createElement("div");
    d.className = "dlg-back practice-back"; d.id = "practice-dlg"; d.hidden = true;
    d.innerHTML = `<div class="dlg practice" role="dialog" aria-modal="true" aria-labelledby="pr-title">
      <div class="pr-head"><img class="pr-captain" id="pr-captain" src="assets/stage5/captain/explain.webp" alt="" width="256" height="256" onerror="this.hidden=true">
        <div><p class="pr-tag">🎓 互動練習・不影響正式任務</p><h2 id="pr-title"></h2><p class="pr-say" id="pr-say" aria-live="polite"></p></div>
        <button type="button" class="pr-x" id="pr-x" aria-label="關閉練習，回到關卡">✕</button></div>
      <div class="pr-body">
        <div class="pr-board-wrap"><div class="pr-board4" id="pr-board" role="img" aria-label="練習用 4×4 小地圖">
          <img class="pr-bg" src="assets/rc3/practice/board_4x4.webp" alt="" draggable="false"><div class="pr-layer" id="pr-layer"></div>
          <div class="pr-raxis" aria-hidden="true">${[1, 2, 3, 4].map(n => `<span style="top:${CY[n - 1]}%">${n}</span>`).join("")}</div></div>
          <div class="pr-axis" aria-hidden="true">${COLS.split("").map(c => `<span>${c}</span>`).join("")}</div></div>
        <div class="pr-side" id="pr-side"></div></div>
      <div class="pr-actions"><button type="button" class="dlg-cancel" id="pr-skip">跳過練習</button><button type="button" class="dlg-cancel" id="pr-again">重新練習</button><button type="button" class="dlg-ok" id="pr-done" hidden>回到關卡</button></div>
    </div>`;
    document.body.appendChild(d);
    $("pr-x").addEventListener("click", () => close("x"));
    $("pr-skip").addEventListener("click", () => close("skip"));
    $("pr-done").addEventListener("click", () => close("done"));
    $("pr-again").addEventListener("click", () => { if (cur) start(cur.kind); });
    d.addEventListener("keydown", e => { if (e.key === "Escape") close("esc"); });
  }
  function pose(p) { const im = $("pr-captain"); if (im) { im.hidden = false; im.src = `assets/stage5/captain/${p}.webp`; } }
  function say(t, p) { $("pr-say").innerHTML = t; if (p) pose(p); }
  const cellName = (x, y) => COLS[x - 1] + y;

  // ===== 小地圖：一個圖層，物件用 left／top（%）放在格子中心；換位置時 CSS 連續滑動 =====
  const pos = (x, y, scale = OBJ) => `left:${CX[x - 1] - CELL_W * scale / 2}%;top:${CY[y - 1] - CELL_H * scale / 2}%;width:${CELL_W * scale}%;height:${CELL_H * scale}%`;
  function drawScene(m, opts = {}) {
    const L = $("pr-layer"); if (!L) return;
    $("pr-board").style.setProperty("--pr-dur", Math.round(STEP_MS() * 0.92) + "ms");   // 每一格的滑動時間＝播放節奏（不會在下一格開始前還沒滑完）
    let h = "";
    (m.reefs || []).forEach(([x, y]) => { h += `<img class="pr-obj pr-reef" src="assets/reef/reef_large.webp" alt="礁石 ${cellName(x, y)}" style="${pos(x, y, 0.86)}">`; });
    m.frame.bottles.forEach(b => { h += `<img class="pr-obj pr-waste${b.ent ? " ent" : ""}" data-id="${b.id}" src="assets/waste/${b.img}.webp" alt="海廢 ${cellName(b.x, b.y)}${b.ent ? "（纏在礁石上）" : ""}" style="${pos(b.x, b.y, 0.56)}">`; });
    const s = m.frame.ship;
    h += `<img class="pr-obj pr-ship" id="pr-ship" data-dir="${s.dir}" src="assets/stage5/boat/${BOAT[s.dir]}.webp" alt="小船 ${cellName(s.x, s.y)}，船頭朝${DIRZH[s.dir]}" style="${pos(s.x, s.y)}" onerror="this.onerror=null;this.src='assets/ship/ship.webp'">`;
    const r = rightCell(s);
    if (r) h += `<div class="pr-work" id="pr-work" title="作業格（船的右側）" style="${pos(r.x, r.y, 0.92)}"></div>`;
    (opts.marks || []).forEach(k => { h += `<div class="pr-mark ${k.cls || ""}" style="${pos(k.x, k.y, 0.92)}">${k.t || ""}</div>`; });
    if (opts.pick) for (let y = 1; y <= 4; y++) for (let x = 1; x <= 4; x++) h += `<button type="button" class="pr-pick" data-x="${x}" data-y="${y}" aria-label="選 ${cellName(x, y)}" style="${pos(x, y, 0.98)}"></button>`;
    h += `<div class="pr-fx" id="pr-fx" aria-hidden="true"></div>`;
    L.innerHTML = h;
  }
  const DV = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
  function rightCell(s) { const d = { up: "right", right: "down", down: "left", left: "up" }[s.dir], v = DV[d]; const x = s.x + v[0], y = s.y + v[1]; return x >= 1 && x <= 4 && y >= 1 && y <= 4 ? { x, y } : null; }
  /** 把畫面移到下一個 frame（只改位置／方向，讓 CSS 連續滑動） */
  function applyFrame(f) {
    const sh = $("pr-ship"); if (!sh) return;
    sh.style.cssText = pos(f.ship.x, f.ship.y);
    if (sh.dataset.dir !== f.ship.dir) { sh.dataset.dir = f.ship.dir; sh.src = `assets/stage5/boat/${BOAT[f.ship.dir]}.webp`; }
    sh.alt = `小船 ${cellName(f.ship.x, f.ship.y)}，船頭朝${DIRZH[f.ship.dir]}`;
    const w = $("pr-work"), r = rightCell(f.ship);
    if (w) { w.hidden = !r; if (r) w.style.cssText = pos(r.x, r.y, 0.92); }
    document.querySelectorAll("#pr-layer .pr-waste").forEach(el => {
      const b = f.bottles.find(q => q.id === +el.dataset.id);
      if (!b) { el.classList.add("picked"); return; }
      el.style.cssText = pos(b.x, b.y, 0.56); el.classList.toggle("ent", b.ent);
    });
  }
  function fx(kind, dir, label) {
    const el = $("pr-fx"); if (!el) return;
    if (!kind) { el.innerHTML = ""; return; }
    const src = kind === "current" ? `assets/rc3/effects/${FX_CUR[dir]}.webp` : kind === "strong" ? "assets/rc3/effects/wind_strong.webp" : "assets/rc3/effects/wind_weak.webp";
    const rot = kind === "current" ? 0 : { right: 0, down: 90, left: 180, up: -90 }[dir];
    el.innerHTML = `<img class="pr-fx-img" src="${src}" alt="" style="transform:rotate(${rot}deg)"><span class="pr-fx-label">${label}</span>`;
  }
  /** 播放引擎記下的 frames：每一格一個 frame，連續滑動 */
  // RC3.1-D17：剛重畫的圖層要先讓瀏覽器算出起點，再改位置，否則第一格會直接跳過去（沒有滑動）；
  //   每一格滑完才換下一格；強風的第 2 格前多停一下（看得出是兩段）
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function play(frames, onFrame) {
    const L = $("pr-layer"); if (L) void L.offsetWidth;
    await nextFrame();
    for (let i = 1; i < frames.length; i++) {
      const f = frames[i];
      if (f.kind === "wind" && f.step > 1) await wait(Math.round(STEP_MS() * 0.5));
      if (onFrame) onFrame(f, i);
      applyFrame(f);
      await wait(STEP_MS() + (f.kind === "cmd" && f.status !== "ok" ? 260 : 0));
    }
  }
  /** 一個按鈕區（一次只出現一個「下一步」按鈕；每次重畫都整個換掉，不會累積） */
  function setNext(label, fn) {
    const box = $("pr-next"); if (!box) return;
    box.innerHTML = label ? `<button type="button" class="pr-run pr-nextbtn" id="pr-nextbtn">${label}</button>` : "";
    if (label) $("pr-nextbtn").onclick = () => { if (!busy) fn(); };
  }
  async function guard(fn) {
    if (busy) return; busy = true; syncBusy();
    try { await fn(); } catch (e) { if (e !== CANCEL) throw e; } finally { busy = false; syncBusy(); }
  }
  function syncBusy() { document.querySelectorAll("#pr-side button, #pr-layer .pr-pick").forEach(b => { if (busy) { b.dataset.wasDisabled = b.disabled ? "1" : ""; b.disabled = true; } else if (b.dataset.wasDisabled !== undefined) { b.disabled = b.dataset.wasDisabled === "1"; delete b.dataset.wasDisabled; } }); }

  // ===== 程式排列（迴圈、解纏練習共用） =====
  const CARD_IMG = { forward: "forward", turnLeft: "turn_left", turnRight: "turn_right", pickup: "pickup", untangle: "untangle", loop: "loop_x2" };
  const LABEL = { forward: "前進", turnLeft: "左轉", turnRight: "右轉", pickup: "拾取", untangle: "解纏", loop: "迴圈 ×2" };
  // RC3.1-C10：程式排列區和正式關卡一樣：指令卡圖示＋編號、迴圈紫色框（編輯中虛線）、框裡的「結束迴圈」；不再用文字膠囊
  const imgOf = t => (typeof cardImg === "function" ? cardImg(t) : `assets/cards/SEA_SAVER_${CARD_IMG[t]}_poster_button.webp`);
  const slotHtml = (t, no, cls) => `<span class="bslot filled${cls || ""}" role="img" aria-label="第 ${no} 個：${LABEL[t]}"><span class="bno">${no}</span><img src="${imgOf(t)}" alt="" draggable="false"></span>`;
  function progHtml(prog, openLoop, full) {
    const html = prog.map((it, i) => {
      if (it.kind !== "loop") return slotHtml(it.type, i + 1);
      const open = it === openLoop;
      const inner = it.body.map((t, j) => slotHtml(t, `${i + 1}-${j + 1}`, " inloop")).join("");
      const hole = open && it.body.length < 5 ? `<span class="bslot next inloop" aria-hidden="true"><span class="bno">${i + 1}-${it.body.length + 1}</span></span>` : "";
      const act = open ? `<button type="button" class="loop-act" data-loopact="close" ${it.body.length ? "" : "disabled"}>結束迴圈</button>` : "";
      return `<div class="bloop${open ? " open" : ""}" role="group" aria-label="第 ${i + 1} 個：迴圈 ×2，裡面有 ${it.body.length} 個指令${open ? "（編輯中）" : ""}">${slotHtml("loop", i + 1, " loophead")}${inner}${hole}${act}</div>`;
    }).join("");
    const next = openLoop || full ? "" : `<span class="bslot next" aria-hidden="true"><span class="bno">${prog.length + 1}</span></span>`;
    return html + next;
  }
  /** 指令卡按鈕：卡片圖上已經有文字，不再重複寫名稱（保留無障礙名稱） */
  const cardBtn = (t, attrs, aria) => `<button type="button" class="pr-card" ${attrs} aria-label="${aria || LABEL[t]}" title="${aria || LABEL[t]}"><img src="${imgOf(t)}" alt="" draggable="false"></button>`;
  /** 復原紀錄（和正式關卡的「↶ 復原」一樣：退回上一步編輯） */
  const history = () => { const h = []; return { push: v => h.push(JSON.stringify(v)), pop: () => (h.length ? JSON.parse(h.pop()) : null), clear: () => { h.length = 0; }, get size() { return h.length; } }; };

  // ----- C2 迴圈（1-4）：B4 朝北、寶特瓶 C2；外部上限 2 個單位 -----
  function loopPractice() {
    const PL = { ship: { x: 2, y: 4, dir: "up" }, wastes: [[3, 2, "bottle"]] };
    const LIMIT = 2;
    let prog = [], openIdx = -1, tries = 0;
    const H = history();
    const openLoopOf = () => (openIdx >= 0 ? prog[openIdx] : null);
    const save = () => H.push({ prog, openIdx });
    const m = { reefs: [], frame: simulate(PL, null, [], false).frames[0] };
    drawScene(m);
    say("任務：<b>只用 2 個指令單位</b>，把 C2 的寶特瓶撿起來。<br>小船在 B4、船頭朝北，右邊的黃色虛線框是作業格。", "explain");
    const side = $("pr-side");
    const units = () => prog.length;   // 整個迴圈只算 1 個單位
    const draw = () => {
      const openLoop = openLoopOf();
      side.innerHTML = `<p class="pr-h">指令卡</p><div class="pr-cards">
          ${["forward", "loop", "pickup"].map(t => cardBtn(t, `data-add="${t}"`)).join("")}</div>
        <p class="pr-h">你的程式 <small class="pr-units">外部單位 ${units()}/${LIMIT}${openLoop ? `・迴圈裡 ${openLoop.body.length}/5` : ""}</small></p>
        <div class="pr-prog pr-track" id="pr-prog">${progHtml(prog, openLoop, units() >= LIMIT)}</div>
        <div class="pr-tools"><button type="button" class="pr-clear" id="pr-undo" ${H.size ? "" : "disabled"}>↶ 復原</button><button type="button" class="pr-clear" id="pr-clear" ${prog.length ? "" : "disabled"}>清除全部</button></div>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run" ${prog.length && !(openLoop && !openLoop.body.length) ? "" : "disabled"}>▶ 執行</button><button type="button" class="pr-clear" id="pr-demo">看示範</button></div>
        <p class="pr-pass" id="pr-pass" aria-live="polite"></p><div id="pr-next"></div>`;
      side.querySelectorAll("[data-add]").forEach(b => { b.onclick = () => add(b.dataset.add); });
      const lc = side.querySelector('[data-loopact="close"]'); if (lc) lc.onclick = () => add("end");
      $("pr-undo").onclick = () => { if (busy) return; const u = H.pop(); if (!u) return; prog = u.prog; openIdx = u.openIdx; draw(); };
      $("pr-clear").onclick = () => { if (busy || !prog.length) return; save(); prog = []; openIdx = -1; m.frame = simulate(PL, null, [], false).frames[0]; drawScene(m); draw(); };
      $("pr-run").onclick = () => runIt(prog);
      $("pr-demo").onclick = () => { if (busy) return; save(); prog = [{ kind: "loop", body: ["forward"] }, { kind: "t", type: "pickup" }]; openIdx = -1; draw(); say("示範：迴圈 ×2 裡放 <b>1 個前進</b>，結束迴圈，再放「拾取」。按「執行」看看。", "explain"); };
    };
    function add(t) {
      if (busy) return;
      const note = msg => { $("pr-pass").innerHTML = msg; };
      const openLoop = openLoopOf();
      if (t === "end") { if (openLoop && openLoop.body.length) { save(); openIdx = -1; draw(); say("迴圈結束了。後面加入的指令會放在迴圈外面。", "observe"); } return; }
      if (openLoop) {
        if (t === "forward") { if (openLoop.body.length >= 5) return note("迴圈裡最多放 5 個指令。"); save(); openLoop.body.push("forward"); draw(); say(`迴圈裡放了 ${openLoop.body.length} 個前進：會<b>做兩次</b>。放好就按「結束迴圈」。`, "observe"); return; }
        return note(t === "loop" ? "迴圈裡不能再放迴圈。先按「結束迴圈」。" : "「拾取」不能放進迴圈，先按「結束迴圈」。");
      }
      if (units() >= LIMIT) { draw(); $("pr-pass").innerHTML = `⚠️ 這個任務只能用 <b>${LIMIT} 個單位</b>，已經用完了。<br>想想看：哪一段是重複的？可以按「↶ 復原」或「清除全部」重來。`; say("單位用完了！重複的「前進」可以放進迴圈裡，只算 1 個單位。", "think"); return; }
      save();
      if (t === "loop") { prog.push({ kind: "loop", body: [] }); openIdx = prog.length - 1; draw(); say("迴圈打開了！把「前進」放進去，再按迴圈框裡的「結束迴圈」。", "think"); return; }
      prog.push({ kind: "t", type: t }); draw();
    }
    async function runIt(p) {
      await guard(async () => {
        tries++;
        const r = simulate(PL, null, p, false);
        m.frame = r.frames[0]; drawScene(m);
        await play(r.frames, f => { if (f.kind === "cmd") $("pr-pass").innerHTML = f.pass ? `🔁 迴圈第 <b>${f.pass}</b> 次：${LABEL[f.type]}` : `${LABEL[f.type] || f.type}${f.status === "ok" ? "" : "（沒有成功）"}`; });
        const ok = r.end.cargo > 0;
        if (ok) {
          $("pr-pass").innerHTML = "✅ 寶特瓶撿到了！<br>一個迴圈重複兩次前進：<b>省的是指令空間，不是實際航行距離</b>——小船還是走了 2 格（B4 → B3 → B2）。";
          say("太棒了！在正式關卡裡，用不用迴圈由你決定；用迴圈完成重複的路線是額外挑戰。", "cheer");
          finish();
        } else {
          const where = cellName(r.end.ship.x, r.end.ship.y);
          const hint = r.fatal ? "小船開出地圖了。" : !p.some(it => it.kind === "loop") ? "沒有用迴圈：兩個前進就用完 2 個單位，沒有空間放「拾取」。" : r.end.ship.y !== 2 ? `小船停在 ${where}，寶特瓶還不在右邊的作業格。` : "寶特瓶在作業格裡了，別忘了「拾取」。";
          $("pr-pass").innerHTML = `再試一次：${hint}<br><small>可以按「↶ 復原」修改、「清除全部」重來，或按「看示範」。</small>`;
          say("差一點！看看小船停在哪裡，黃色虛線框有沒有框住寶特瓶？", "think");
          setNext("重新放好小船", () => { m.frame = simulate(PL, null, [], false).frames[0]; drawScene(m); setNext(""); });
        }
      });
    }
    draw();
  }

  // ----- C3 洋流（2-1）：示範「船和海廢一起漂、距離不變」＋可以驗證的小任務 -----
  function currentPractice() {
    const CUR = { dir: "right", label: "→ 往右（東）" };
    const DEMO = { ship: { x: 3, y: 3, dir: "up" }, wastes: [[1, 3, "bottle"]], current: CUR, shipDrift: true, reefBlock: true };
    const TASK = { ship: { x: 4, y: 3, dir: "down" }, wastes: [[1, 3, "bottle"]], current: CUR, shipDrift: true, reefBlock: true };
    const side = $("pr-side");
    let m, taskState = null;
    function demo() {
      m = { reefs: [], frame: simulate(DEMO, null, [], false).frames[0] };
      drawScene(m); fx("current", "right", "🌊 洋流 → 東");
      say("先看<b>洋流預報</b>：這一回合洋流往<b>東 →</b>。按「等待一回合」，看看小船和寶特瓶怎麼動。", "observe");
      side.innerHTML = `<div class="pr-forecast"><p class="pr-h">🌊 洋流預報</p><p class="pr-fc">本回合：<b>→ 往東</b></p></div>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run">⏳ 等待一回合</button></div><p class="pr-pass" id="pr-pass" aria-live="polite"></p><div id="pr-next"></div>`;
      $("pr-run").onclick = () => guard(async () => {
        const r = simulate(DEMO, null, [], true);
        m.frame = r.frames[0]; drawScene(m, { marks: [{ x: 3, y: 3, cls: "from" }, { x: 1, y: 3, cls: "from" }] }); fx("current", "right", "🌊 洋流 → 東");
        await play(r.frames);
        $("pr-run").disabled = true; $("pr-run").dataset.wasDisabled = "1";
        $("pr-pass").innerHTML = `小船 C3 → <b>D3</b>，寶特瓶 A3 → <b>B3</b>：<b>兩個都往東 1 格</b>，彼此的距離<b>沒有變</b>。<br>⛵ 船頭還是朝北：洋流只推動位置，<b>不改變船頭方向</b>。`;
        say("洋流會同時推動小船和海廢。光是等待，不會讓兩個一起漂的東西變近！", "explain");
        setNext("下一步：小任務 →", task);
      });
    }
    function task() {
      taskState = { waits: 0, prog: [] };
      const base = () => simulate(TASK, null, [], false).frames[0];
      m = { reefs: [], frame: base() }; drawScene(m); fx("current", "right", "🌊 洋流 → 東");
      say("小任務：小船停在 <b>D3（東邊邊界）</b>、船頭朝南，作業格是 <b>C3</b>。寶特瓶在 A3。<br>洋流往東，小船被邊界擋住不會動，寶特瓶會漂過來。想辦法把它撿起來！", "think");
      const draw = () => {
        side.innerHTML = `<div class="pr-forecast"><p class="pr-h">🌊 洋流預報</p><p class="pr-fc">每一回合：<b>→ 往東</b></p><p class="pr-fc">已經過 <b>${taskState.waits}</b> 回合</p></div>
          <p class="pr-h">指令卡 <small class="pr-units">按一下＝執行一回合</small></p><div class="pr-cards">${cardBtn("pickup", 'id="pr-c-pick"', "拾取（執行一回合）")}</div>
          <div class="pr-run-row"><button type="button" class="pr-run" id="pr-wait">⏳ 等待一回合</button><button type="button" class="pr-clear" id="pr-reset">重來</button></div>
          <p class="pr-pass" id="pr-pass" aria-live="polite"></p><div id="pr-next"></div>`;
        $("pr-wait").onclick = () => turn([]);
        $("pr-c-pick").onclick = () => turn([{ kind: "t", type: "pickup" }]);
        $("pr-reset").onclick = () => { if (busy) return; taskState = { waits: 0, prog: [] }; m.frame = base(); drawScene(m); fx("current", "right", "🌊 洋流 → 東"); draw(); };
      };
      async function turn(p) {
        await guard(async () => {
          // 每一回合＝程式（可以是空的＝等待）＋回合結束的洋流；從頭重播前面的回合，得到現在的狀態
          const hist = taskState.prog.concat([p]);
          const all = simulateSeq(TASK, null, hist.map(prog => ({ prog, env: true })));   // 用正式引擎從初始狀態依序重播每一回合
          const last = all[all.length - 1];
          m.frame = last.frames[0]; drawScene(m); fx("current", "right", "🌊 洋流 → 東");
          await play(last.frames, f => { if (f.kind === "cmd") $("pr-pass").innerHTML = f.status === "ok" ? "✅ 拾取成功！" : "拾取沒有成功：作業格（C3）裡還沒有寶特瓶。"; });
          taskState.prog = hist; if (!p.length) taskState.waits++;
          const got = last.frames.some(f => f.kind === "cmd" && f.status === "ok");
          if (got) {
            draw(); $("pr-pass").innerHTML = `✅ 撿到了！小船在邊界被擋住、留在 D3；寶特瓶每回合往東漂 1 格（A3 → B3 → C3），漂進了作業格。<br>這次會變近，是因為<b>小船被邊界擋住</b>，不是因為等待本身。`;
            say("你利用了預報和邊界！正式關卡裡，也可以看預報決定先等待還是先移動。", "cheer"); finish();
            ["pr-wait", "pr-c-pick"].forEach(id => { $(id).disabled = true; $(id).dataset.wasDisabled = "1"; });
          } else {
            const b = last.end.bottles[0];
            draw();
            $("pr-pass").innerHTML = p.length ? `拾取沒有成功：寶特瓶在 ${b ? cellName(b.x, b.y) : "?"}，還沒有進到作業格 C3。洋流已經把它往東推了。` : `寶特瓶漂到 <b>${b ? cellName(b.x, b.y) : "?"}</b>；小船被邊界擋住，留在 D3、船頭仍朝南。`;
            if (b && b.x === 3 && b.y === 3) say("寶特瓶在作業格裡了！現在按「拾取」。", "observe");
          }
        });
      }
      draw();
    }
    demo();
  }
  // ----- C4 天氣（3-1）：弱風 1 格、強風 2 格；學生按前進、逐步執行洋流與風，並選出最後的位置 -----
  function weatherPractice() {
    const ROUNDS = [
      { wind: { dir: "up", strength: 1, label: "↑ 往北・弱風（1 格）" }, name: "弱風" },
      { wind: { dir: "up", strength: 2, label: "↑ 往北・強風（2 格）" }, name: "強風" },
    ];
    const mk = R => ({ ship: { x: 2, y: 4, dir: "up" }, wastes: [[1, 4, "cup"]], current: { dir: "right", label: "→ 往右（東）" }, wind: R.wind, shipDrift: true });
    const side = $("pr-side");
    let round = 0;
    const draw = () => {
      const R = ROUNDS[round], PL = mk(R);
      const m = { reefs: [], frame: simulate(PL, null, [], false).frames[0] };
      drawScene(m); fx(null);
      say(round === 0 ? "Level 3 的一回合分成<b>三段</b>：① 你的指令 → ② 洋流 → ③ 風。先按「前進」排好指令，再一段一段執行。" : "這回是<b>強風</b>：風要推<b>兩格</b>，一格一格推。同樣的起點，終點會不一樣嗎？", "explain");
      side.innerHTML = `<div class="pr-forecast"><p class="pr-h">本回合預報</p><p class="pr-fc">🌊 洋流 <b>→ 往東</b></p><p class="pr-fc">💨 風 <b>${R.wind.label}</b></p></div>
        <p class="pr-h">指令卡</p><div class="pr-cards">${cardBtn("forward", 'id="pr-c-fwd"')}</div>
        <p class="pr-h">你的程式</p><div class="pr-prog pr-track" id="pr-prog">${progHtml([], null)}</div>
        <ol class="pr-phases" id="pr-phases"><li data-ph="0">① 指令</li><li data-ph="1">② 洋流</li><li data-ph="2">③ 風</li></ol>
        <p class="pr-pass" id="pr-pass" aria-live="polite"></p><div id="pr-next"></div>`;
      const mark = i => document.querySelectorAll("#pr-phases li").forEach((li, k) => { li.classList.toggle("now", k === i); li.classList.toggle("done", k < i); });
      let prog = [];
      $("pr-c-fwd").onclick = () => {
        if (busy || prog.length) return;
        prog = [{ kind: "t", type: "forward" }]; $("pr-prog").innerHTML = progHtml(prog, null, true); $("pr-c-fwd").disabled = true;
        const r = simulate(PL, null, prog, true);
        const cmdF = r.frames.filter(f => f.kind === "cmd"), curF = r.frames.filter(f => f.kind === "current"), windF = r.frames.filter(f => f.kind === "wind");
        setNext("▶ ① 執行指令", () => guard(async () => {
          mark(0); await play([r.frames[0], ...cmdF]);
          $("pr-pass").innerHTML = `① 小船照指令<b>前進</b> 1 格到 <b>${cellName(cmdF[cmdF.length - 1].ship.x, cmdF[cmdF.length - 1].ship.y)}</b>。洋流和風還沒來。`;
          mark(1);
          setNext("▶ ② 洋流", () => guard(async () => {
            fx("current", "right", "🌊 洋流 → 東"); await play([cmdF[cmdF.length - 1], ...curF]);
            const c = curF[curF.length - 1];
            $("pr-pass").innerHTML = `② <b>洋流</b>把小船和杯子一起往東推 1 格：小船到 <b>${cellName(c.ship.x, c.ship.y)}</b>。<br>接下來是 ${R.name}。<b>點一格</b>：風吹完之後，小船會在哪裡？`;
            mark(2); setNext("");
            drawScene({ reefs: [], frame: c }, { pick: true }); fx(R.wind.strength > 1 ? "strong" : "weak", "up", `💨 ${R.wind.label}`);
            document.querySelectorAll("#pr-layer .pr-pick").forEach(b => { b.onclick = () => choose(+b.dataset.x, +b.dataset.y); });
            async function choose(x, y) {
              if (busy) return;
              await guard(async () => {
                drawScene({ reefs: [], frame: c }, { marks: [{ x, y, cls: "guess", t: "你選的" }] }); fx(R.wind.strength > 1 ? "strong" : "weak", "up", `💨 ${R.wind.label}`);
                await play([c, ...windF], (f, i) => { $("pr-pass").innerHTML = `③ 風推第 <b>${f.step}</b> 格${f.of > 1 ? `／共 ${f.of} 格` : ""}…`; });
                const e = windF[windF.length - 1], right = e.ship.x === x && e.ship.y === y;
                mark(3);
                $("pr-pass").innerHTML = `${right ? "✅ 選對了！" : `你選的是 ${cellName(x, y)}；`}小船最後在 <b>${cellName(e.ship.x, e.ship.y)}</b>（${R.name}推 ${R.wind.strength} 格，${R.wind.strength > 1 ? "一格一格" : "1 格"}）。<br>⛵ 船頭一直朝<b>北</b>：漂移<b>不改變船頭方向</b>。`;
                say(right ? "完全正確！指令 → 洋流 → 風，一段一段想就清楚了。" : "沒關係！再看一次：先洋流往東，再風往北。可以按「重新練習」再試。", right ? "cheer" : "think");
                if (round === 0) setNext("下一個示範：強風 →", () => { round = 1; draw(); });
                else { setNext(""); finish(); }
              });
            }
          }));
        }));
        say("程式排好了。按「▶ ① 執行指令」。", "observe");
      };
    };
    draw();
  }

  // ----- C5 解纏（3-4）：船 B3 朝北、塑膠袋纏在 C3 礁石上（右側作業格） -----
  function untanglePractice() {
    const PL = { ship: { x: 2, y: 3, dir: "up" }, wastes: [[3, 3, "plastic", "clean"]], reefs: [[3, 3]], untangleTool: true, allowEntangle: true };
    const setup = s => { s.bottles.forEach(w => { w.entangled = true; }); };
    const m = { reefs: PL.reefs, frame: simulate(PL, setup, [], false).frames[0] };
    drawScene(m);
    say("任務：<b>先解開卡住的塑膠袋，再拾取</b>。塑膠袋纏在 C3 的礁石上，剛好在小船右邊的作業格。", "explain");
    const side = $("pr-side");
    let prog = [];
    const H = history();
    const draw = () => {
      side.innerHTML = `<p class="pr-h">指令卡</p><div class="pr-cards">
          ${["untangle", "pickup"].map(t => cardBtn(t, `data-add="${t}"`)).join("")}</div>
        <p class="pr-h">你的程式 <small class="pr-units">${prog.length}/3</small></p><div class="pr-prog pr-track" id="pr-prog">${progHtml(prog, null, prog.length >= 3)}</div>
        <div class="pr-tools"><button type="button" class="pr-clear" id="pr-undo" ${H.size ? "" : "disabled"}>↶ 復原</button><button type="button" class="pr-clear" id="pr-clear" ${prog.length ? "" : "disabled"}>清除全部</button></div>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run" ${prog.length ? "" : "disabled"}>▶ 執行</button></div>
        <p class="pr-pass" id="pr-pass" aria-live="polite"></p><div id="pr-next"></div>`;
      side.querySelectorAll("[data-add]").forEach(b => { b.onclick = () => { if (busy || prog.length >= 3) return; H.push(prog); prog.push({ kind: "t", type: b.dataset.add }); draw(); }; });
      $("pr-undo").onclick = () => { if (busy) return; const u = H.pop(); if (u) { prog = u; draw(); } };
      $("pr-clear").onclick = () => { if (busy || !prog.length) return; H.push(prog); prog = []; m.frame = simulate(PL, setup, [], false).frames[0]; drawScene(m); draw(); };
      $("pr-run").onclick = () => guard(async () => {
        const r = simulate(PL, setup, prog, false);
        m.frame = r.frames[0]; drawScene(m);
        let msg = "";
        await play(r.frames, f => {
          if (f.type === "untangle" && f.status === "ok") { const el = document.querySelector("#pr-layer .pr-waste"); if (el) { el.classList.add("freed"); } msg = "✨ 解開了！"; $("pr-pass").innerHTML = msg; }
          if (f.type === "pickup") $("pr-pass").innerHTML = f.status === "ok" ? "📦 拾取成功，塑膠袋進了貨艙！" : f.code === "PICKUP_ENTANGLED" ? "🪢 塑膠袋被礁石卡住了，<b>先解纏，再拾取</b>。" : "拾取沒有成功。";
        });
        const ok = r.end.cargo > 0;
        if (ok) { $("pr-pass").innerHTML = "✅ 先「解纏」再「拾取」，同一回合就把塑膠袋撿走了！<br><small>正式關卡裡，解開後如果沒有撿走，回合結束時它可能又被推回礁石纏住。</small>"; say("做得好！在正式關卡，也可以趁塑膠袋還沒纏住前先撿走——解纏是額外挑戰。", "cheer"); finish(); }
        else { say(r.frames.some(f => f.code === "PICKUP_ENTANGLED") ? "塑膠袋被礁石卡住了，先解纏，再拾取。按「↶ 復原」或「清除全部」再排一次。" : "解開了，但還沒有撿走。再加一個「拾取」試試！", "think"); setNext("重新放好", () => { prog = []; m.frame = simulate(PL, setup, [], false).frames[0]; drawScene(m); draw(); }); }
      });
    };
    draw();
  }

  function finish() { $("pr-done").hidden = false; if (cur) done.add(cur.kind); if (typeof tutEmit === "function") tutEmit("practiceDone", { kind: cur && cur.kind }); }
  function start(kind) {
    build(); cancelAll(); cur = { kind };
    $("pr-title").textContent = PRACTICES[kind].title;
    $("pr-done").hidden = true;
    $("pr-side").innerHTML = ""; $("pr-layer").innerHTML = "";
    ({ loop: loopPractice, current: currentPractice, weather: weatherPractice, untangle: untanglePractice })[kind]();
  }
  function open(kind) {
    if (!PRACTICES[kind]) return false;
    build(); start(kind);
    $("practice-dlg").hidden = false;
    setTimeout(() => { const f = document.querySelector("#pr-side button:not([disabled])") || $("pr-skip"); if (f) f.focus({ preventScroll: true }); const d = document.querySelector("#practice-dlg .dlg"); if (d) d.scrollTop = 0; }, 0);
    return true;
  }
  /** 關閉：動畫中也可以關（取消所有計時與動畫，不留背景動作）；正式遊戲狀態從來沒有被改過 */
  function close(how) {
    if (!$("practice-dlg") || $("practice-dlg").hidden) return;
    cancelAll();
    if (cur) done.add(cur.kind);
    $("practice-dlg").hidden = true;
    $("pr-layer").innerHTML = ""; $("pr-side").innerHTML = "";
    const b = $("mission-practice"); if (b && !b.hidden) b.focus();
    if (typeof tutEmit === "function") tutEmit("practiceClosed", { kind: cur && cur.kind, how });
  }
  /** 進入 1-4、2-1、3-1、3-4：任務欄顯示「🎓 練習」；這次網頁第一次進入時自動開啟一次（測試中不自動開啟） */
  function onLevel(id, opts) {
    const kind = forLevel(id), b = $("mission-practice");
    if (b) { b.hidden = !kind; b.dataset.kind = kind || ""; }
    const auto = kind && !done.has(kind) && !(TEST && !(window.__TEST_CONFIG.practice)) && !(opts && opts.noAuto);
    if (auto) { const t = setTimeout(() => { if (!document.getElementById("game-screen").hidden && LEVEL.id === id && !running) open(kind); }, 400); void t; }
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#mission-practice"); if (b && b.dataset.kind) open(b.dataset.kind); });
  window.SeaPractice = { open, close, onLevel, forLevel, isOpen: () => !!($("practice-dlg") && !$("practice-dlg").hidden), done: () => [...done], _simulate: simulate, _busy: () => busy };
})();
