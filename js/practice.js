// RC2-C：三個獨立的互動練習（1-4 迴圈、2-1 洋流、3-1 天氣）
// ・和正式關卡完全分開：只用自己的小地圖與變數，不改 state、program、records、回合、統計或教師紀錄
// ・規則和正式引擎一致：迴圈固定執行兩次；回合結束先洋流再風；弱風 1 格、強風 2 格（逐格）；漂移不改變船頭方向；
//   碰到礁石或地圖邊界就停在原格
// ・可以跳過、重新練習；關卡任務欄的「🎓 練習」按鈕可以隨時重播
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const DIRV = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
  const BOAT = { up: "north", right: "east", down: "south", left: "west" };
  const ARROW = { up: "↑", right: "→", down: "↓", left: "←" };
  const DIRZH = { up: "北", right: "東", down: "南", left: "西" };
  const reduce = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = ms => new Promise(r => setTimeout(r, reduce() ? Math.min(ms, 120) : ms));
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const done = new Set();   // 這次網頁已經完成（或跳過）的練習
  let cur = null;           // 目前的練習
  let busy = false;

  const PRACTICES = {
    loop: { level: "1-4", title: "迴圈練習", cols: 5, rows: 4 },
    current: { level: "2-1", title: "洋流練習", cols: 5, rows: 4 },
    weather: { level: "3-1", title: "天氣練習", cols: 5, rows: 5 },
  };
  const forLevel = id => Object.keys(PRACTICES).find(k => PRACTICES[k].level === id) || null;

  function build() {
    if ($("practice-dlg")) return;
    const d = document.createElement("div");
    d.className = "dlg-back practice-back"; d.id = "practice-dlg"; d.hidden = true;
    d.innerHTML = `<div class="dlg practice" role="dialog" aria-modal="true" aria-labelledby="pr-title">
      <div class="pr-head"><img class="pr-captain" id="pr-captain" src="assets/stage5/captain/explain.webp" alt="" width="256" height="256" onerror="this.hidden=true">
        <div><p class="pr-tag">🎓 互動練習・不影響正式任務</p><h2 id="pr-title"></h2><p class="pr-say" id="pr-say" aria-live="polite"></p></div>
        <button type="button" class="pr-x" id="pr-x" aria-label="跳過練習，回到關卡">✕</button></div>
      <div class="pr-body"><div class="pr-board" id="pr-board" aria-label="練習用小地圖"></div><div class="pr-side" id="pr-side"></div></div>
      <div class="pr-actions"><button type="button" class="dlg-cancel" id="pr-skip">跳過練習</button><button type="button" class="dlg-cancel" id="pr-again">重新練習</button><button type="button" class="dlg-ok" id="pr-done" hidden>回到關卡</button></div>
    </div>`;
    document.body.appendChild(d);
    $("pr-x").addEventListener("click", () => close("skip"));
    $("pr-skip").addEventListener("click", () => close("skip"));
    $("pr-done").addEventListener("click", () => close("done"));
    $("pr-again").addEventListener("click", () => { if (!busy && cur) start(cur.kind); });
    d.addEventListener("keydown", e => { if (e.key === "Escape" && !busy) close("skip"); });
  }
  function pose(p) { const im = $("pr-captain"); if (im) { im.hidden = false; im.src = `assets/stage5/captain/${p}.webp`; } }
  function say(t, p) { $("pr-say").innerHTML = t; if (p) pose(p); }

  // ----- 小地圖 -----
  function render(m, marks) {
    const b = $("pr-board"); const cw = 100 / m.cols, ch = 100 / m.rows;
    b.style.setProperty("--pc", m.cols); b.style.setProperty("--pr", m.rows);
    let h = "";
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) h += `<div class="pr-cell${m.reefs.some(r => r[0] === x && r[1] === y) ? " reef" : ""}"></div>`;
    m.reefs.forEach(([x, y]) => { h += `<img class="pr-obj pr-reef" src="assets/reef/reef_large.webp" alt="礁石" style="left:${x * cw}%;top:${y * ch}%;width:${cw}%;height:${ch}%">`; });
    m.wastes.forEach((w, i) => { h += `<img class="pr-obj pr-waste" data-i="${i}" src="assets/waste/${w.img}.webp" alt="海廢" style="left:${w.x * cw}%;top:${w.y * ch}%;width:${cw}%;height:${ch}%">`; });
    h += `<img class="pr-obj pr-ship" id="pr-ship" src="assets/stage5/boat/${BOAT[m.ship.dir]}.webp" alt="小船，船頭朝${DIRZH[m.ship.dir]}" style="left:${m.ship.x * cw}%;top:${m.ship.y * ch}%;width:${cw}%;height:${ch}%" onerror="this.src='assets/ship/ship.webp'">`;
    (marks || []).forEach(k => { h += `<div class="pr-mark" style="left:${k.x * cw}%;top:${k.y * ch}%;width:${cw}%;height:${ch}%">${k.t}</div>`; });
    if (m.flow) h += `<div class="pr-flow pr-flow-${m.flow.kind}" data-dir="${m.flow.dir}"><span>${m.flow.label}</span></div>`;
    b.innerHTML = h;
  }
  const inside = (m, x, y) => x >= 0 && y >= 0 && x < m.cols && y < m.rows;
  const blockedAt = (m, x, y) => !inside(m, x, y) || m.reefs.some(r => r[0] === x && r[1] === y);
  /** 船移動一格（指令）：船頭方向不變 */
  function moveShip(m, steps) { const v = DIRV[m.ship.dir]; const nx = m.ship.x + v[0] * steps, ny = m.ship.y + v[1] * steps; if (blockedAt(m, nx, ny)) return false; m.ship.x = nx; m.ship.y = ny; return true; }
  /** 環境推一格：小船與海廢同時，以推之前的位置計算；船頭方向不變；被礁石或邊界擋住就停住 */
  function push(m, dir) {
    const v = DIRV[dir]; const res = { ship: true, wastes: [] };
    const sx = m.ship.x + v[0], sy = m.ship.y + v[1];
    if (blockedAt(m, sx, sy)) res.ship = false;
    m.wastes.forEach(w => { const wx = w.x + v[0], wy = w.y + v[1]; const ok = !blockedAt(m, wx, wy) && !(wx === m.ship.x && wy === m.ship.y && !res.ship); res.wastes.push(ok); if (ok) { w.x = wx; w.y = wy; } });
    if (res.ship) { m.ship.x = sx; m.ship.y = sy; }
    return res;
  }
  async function step(m, ms) { render(m); await wait(ms || 650); }

  // ----- 1-4 迴圈 -----
  function loopPractice() {
    const m = { cols: 5, rows: 4, ship: { x: 2, y: 3, dir: "up" }, wastes: [], reefs: [] };
    let prog = { loop: false, body: [] };
    render(m);
    say("迴圈 ×2 會把裡面的指令<b>重複做兩次</b>。試試看：先按「迴圈 ×2」，再把一個「前進」放進去，然後按「執行」。", "explain");
    const side = $("pr-side");
    const draw = () => {
      side.innerHTML = `<p class="pr-h">指令</p><div class="pr-cards">
          <button type="button" class="pr-card" id="pr-c-loop"><img src="assets/cards/SEA_SAVER_loop_x2_poster_button.webp" alt="">迴圈 ×2</button>
          <button type="button" class="pr-card" id="pr-c-fwd"><img src="assets/cards/SEA_SAVER_forward_poster_button.webp" alt="">前進</button></div>
        <p class="pr-h">你的程式</p><div class="pr-prog" id="pr-prog">${prog.loop ? `<div class="pr-loop"><b>迴圈 ×2</b>${prog.body.map(() => `<span class="pr-chip">前進</span>`).join("") || `<span class="pr-empty">放一個指令進來</span>`}</div>` : `<span class="pr-empty">還沒有指令</span>`}</div>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run" ${prog.loop && prog.body.length ? "" : "disabled"}>▶ 執行</button><button type="button" class="pr-clear" id="pr-clear">清除</button></div>
        <p class="pr-pass" id="pr-pass" aria-live="polite"></p>`;
      $("pr-c-loop").onclick = () => { if (busy) return; if (!prog.loop) { prog.loop = true; say("很好！現在把「前進」放進迴圈裡。", "think"); } draw(); };
      $("pr-c-fwd").onclick = () => { if (busy) return; if (!prog.loop) { say("先按「迴圈 ×2」打開迴圈，再放「前進」。", "think"); return; } if (prog.body.length < 1) prog.body.push("forward"); say("迴圈裡只放了<b>一個前進</b>。按「執行」，看看小船會走幾格？", "observe"); draw(); };
      $("pr-clear").onclick = () => { if (busy) return; prog = { loop: false, body: [] }; m.ship = { x: 2, y: 3, dir: "up" }; render(m); draw(); };
      $("pr-run").onclick = async () => {
        if (busy) return; busy = true; m.ship = { x: 2, y: 3, dir: "up" }; render(m);
        for (let pass = 1; pass <= 2; pass++) {
          $("pr-pass").innerHTML = `🔁 <b>第 ${pass} 輪</b>：前進`;
          moveShip(m, 1); render(m, [{ x: m.ship.x, y: m.ship.y + 1, t: `第${pass}輪` }]); await wait(800);
        }
        busy = false;
        $("pr-pass").innerHTML = "✅ 只排了<b>一次</b>前進，迴圈幫你重複執行了<b>兩次</b>，小船前進了 2 格！";
        say("迴圈幫你重複執行了這段指令！在正式關卡裡，用不用迴圈由你決定。", "cheer");
        finish();
      };
    };
    draw();
  }

  // ----- 2-1 洋流 -----
  function currentPractice() {
    const m = { cols: 5, rows: 4, ship: { x: 1, y: 2, dir: "up" }, wastes: [{ x: 2, y: 1, img: "bottle" }], reefs: [] };
    let stage = 0;
    const side = $("pr-side");
    const stages = [
      { dir: "right", text: "先看<b>洋流預報</b>：這一回合洋流往<b>東 →</b>。按「洋流推一回合」，觀察小船和海廢怎麼移動。" },
      { dir: "down", reef: true, text: "再試一次：這回洋流往<b>南 ↓</b>，而海廢的下方有<b>礁石</b>。猜猜看：海廢會怎麼樣？" },
    ];
    const draw = () => {
      const s = stages[stage];
      m.flow = { kind: "current", dir: s.dir, label: `🌊 洋流 ${ARROW[s.dir]} 往${DIRZH[s.dir]}` };
      render(m);
      say(s.text, stage ? "think" : "observe");
      side.innerHTML = `<div class="pr-forecast"><p class="pr-h">🌊 洋流預報</p><p class="pr-fc">本回合：<b>${ARROW[s.dir]} 往${DIRZH[s.dir]}</b></p></div>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run">🌊 洋流推一回合</button></div><p class="pr-pass" id="pr-pass" aria-live="polite"></p>`;
      $("pr-run").onclick = async () => {
        if (busy) return; busy = true;
        const before = m.ship.dir;
        const r = push(m, s.dir); render(m); await wait(700);
        busy = false;
        if (stage === 0) {
          $("pr-pass").innerHTML = `小船和海廢都往東移動了 1 格。<br>⛵ 船頭還是朝<b>${DIRZH[before]}</b>：洋流只推動位置，<b>不改變船頭方向</b>。`;
          say("看到了嗎？洋流會同時推動小船和海廢。排指令之前，先看預報！", "explain");
          const nb = document.createElement("button"); nb.type = "button"; nb.className = "pr-run"; nb.textContent = "下一個示範 →"; nb.onclick = () => { stage = 1; m.ship = { x: 0, y: 1, dir: "up" }; m.wastes = [{ x: 3, y: 1, img: "bottle" }]; m.reefs = [[3, 2]]; draw(); };
          $("pr-pass").after(nb);
        } else {
          $("pr-pass").innerHTML = `${r.wastes[0] ? "" : "🪨 海廢被<b>礁石擋住</b>，留在原來的格子。"}小船往南漂了 1 格，船頭仍然朝<b>北</b>。`;
          say("被擋住的東西會停在原格，不會消失。先觀察預報，再安排指令吧！", "cheer");
          finish();
        }
      };
    };
    draw();
  }

  // ----- 3-1 天氣（分階段：指令 → 洋流 → 風；弱風 1 格、強風 2 格） -----
  function weatherPractice() {
    const m = { cols: 5, rows: 5, ship: { x: 1, y: 3, dir: "up" }, wastes: [{ x: 3, y: 3, img: "cup" }], reefs: [] };
    let round = 0;
    const rounds = [{ cur: "right", wind: "up", strong: false }, { cur: "right", wind: "up", strong: true }];
    const side = $("pr-side");
    const PH = ["① 指令執行", "② 洋流", "③ 風"];
    const draw = () => {
      const R = rounds[round];
      m.flow = null; render(m);
      say(round === 0 ? "Level 3 的回合分成<b>三段</b>：先執行你的指令，再受到洋流影響，最後受到風影響。一段一段看！" : "這回是<b>強風</b>：風會分成<b>兩格</b>，一格一格推動。", "explain");
      side.innerHTML = `<div class="pr-forecast"><p class="pr-h">本回合預報</p><p class="pr-fc">🌊 洋流 <b>${ARROW[R.cur]} 往${DIRZH[R.cur]}</b></p><p class="pr-fc">💨 風 <b>${ARROW[R.wind]} 往${DIRZH[R.wind]}・${R.strong ? "強風（2 格）" : "弱風（1 格）"}</b></p>
        <p class="pr-fc">指令：<b>前進</b></p></div>
        <ol class="pr-phases" id="pr-phases">${PH.map((p, i) => `<li data-ph="${i}">${p}</li>`).join("")}</ol>
        <div class="pr-run-row"><button type="button" class="pr-run" id="pr-run">▶ ${PH[0]}</button></div><p class="pr-pass" id="pr-pass" aria-live="polite"></p>`;
      let ph = 0;
      const mark = i => document.querySelectorAll("#pr-phases li").forEach((li, k) => { li.classList.toggle("now", k === i); li.classList.toggle("done", k < i); });
      $("pr-run").onclick = async () => {
        if (busy) return; busy = true; mark(ph);
        const dir0 = m.ship.dir;
        if (ph === 0) { m.flow = null; moveShip(m, 1); await step(m); $("pr-pass").innerHTML = "① 小船照指令<b>前進</b> 1 格。海廢還沒有動。"; }
        else if (ph === 1) { m.flow = { kind: "current", dir: R.cur, label: `🌊 洋流 ${ARROW[R.cur]}` }; push(m, R.cur); await step(m, 800); $("pr-pass").innerHTML = `② <b>洋流</b>把小船和海廢都往${DIRZH[R.cur]}推 1 格。`; }
        else {
          const n = R.strong ? 2 : 1;
          for (let k = 1; k <= n; k++) { m.flow = { kind: "wind", dir: R.wind, label: `💨 風 ${ARROW[R.wind]}${n > 1 ? `（第 ${k} 格）` : ""}` }; push(m, R.wind); await step(m, 800); }
          $("pr-pass").innerHTML = `③ <b>${R.strong ? "強風" : "弱風"}</b>把小船和海廢往${DIRZH[R.wind]}推 ${n} 格${n > 1 ? "（一格一格）" : ""}。<br>⛵ 船頭一直朝<b>${DIRZH[dir0]}</b>：漂移<b>不改變船頭方向</b>。`;
        }
        ph++; mark(ph); busy = false;
        if (ph < 3) $("pr-run").textContent = `▶ ${PH[ph]}`;
        else if (round === 0) { $("pr-run").textContent = "下一個示範：強風 →"; $("pr-run").onclick = () => { round = 1; m.ship = { x: 1, y: 3, dir: "up" }; m.wastes = [{ x: 3, y: 3, img: "cup" }]; draw(); }; say("分開看就清楚了：指令 → 洋流 → 風。", "cheer"); }
        else { $("pr-run").remove(); say("你已經會看天氣了！排指令前，先想想洋流和風會把小船推到哪裡。", "cheer"); finish(); }
      };
    };
    draw();
  }

  function finish() { $("pr-done").hidden = false; done.add(cur.kind); }
  function start(kind) {
    build(); cur = { kind }; busy = false;
    $("pr-title").textContent = PRACTICES[kind].title;
    $("pr-done").hidden = true;
    $("pr-side").innerHTML = "";
    ({ loop: loopPractice, current: currentPractice, weather: weatherPractice })[kind]();
  }
  function open(kind) {
    if (!PRACTICES[kind]) return false;
    build(); start(kind);
    $("practice-dlg").hidden = false;
    setTimeout(() => { const f = $("pr-run") || $("pr-c-loop") || $("pr-skip"); if (f) f.focus(); }, 0);
    return true;
  }
  function close(how) {
    if (busy) return;
    if (cur) done.add(cur.kind);
    $("practice-dlg").hidden = true;
    const b = $("mission-practice"); if (b) b.focus();
    if (typeof tutEmit === "function") tutEmit("practiceClosed", { kind: cur && cur.kind, how });
  }
  /** 進入 1-4、2-1、3-1：任務欄顯示「🎓 練習」；這次網頁第一次進入時自動開啟（測試中不自動開啟） */
  function onLevel(id, opts) {
    const kind = forLevel(id), b = $("mission-practice");
    if (b) { b.hidden = !kind; b.dataset.kind = kind || ""; }
    const auto = kind && !done.has(kind) && !(TEST && !(window.__TEST_CONFIG.practice)) && !(opts && opts.noAuto);
    if (auto) setTimeout(() => { if (!document.getElementById("game-screen").hidden && LEVEL.id === id) open(kind); }, 400);
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#mission-practice"); if (b && b.dataset.kind) open(b.dataset.kind); });
  window.SeaPractice = { open, close, onLevel, forLevel, isOpen: () => !!($("practice-dlg") && !$("practice-dlg").hidden), done: () => [...done] };
})();
