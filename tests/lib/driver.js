// SEA SAVER 測試驅動程式：在遊戲頁面載入前注入（addInitScript）。
// 只放在 window.__T 底下，不宣告任何全域名稱，避免和遊戲程式衝突。
// 遊戲的全域變數（state、cards、program、LEVEL…）在呼叫時才查找，所以可以先定義再載入遊戲。
(() => {
  const cfg = window.__TEST_CONFIG || { seed: 1, speed: 20 };

  // 1) 固定亂數：洗牌結果可重現
  let s = cfg.seed >>> 0;
  Math.random = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 2) 加速：所有計時器等比例縮短（不改變先後順序）
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => st(fn, Math.max(0, (ms || 0) / cfg.speed), ...a);

  const T = {};
  const isObj = t => t && typeof t === "object";
  // Level 2（目前版本）的解纏是「卡牌」；Level 3 的解纏是常駐指令
  const untangleIsCard = () => !!(LEVEL.deck && LEVEL.deck.untangle);
  const isCmd = t => typeof t === "string" && Object.prototype.hasOwnProperty.call(CMD_LABEL, t) && !(t === "untangle" && untangleIsCard());

  /** 把抽象的指令序列（spec）輸入成遊戲的程式。目前是卡牌模式：把需要的卡放進手牌再依序點選 */
  T.buildProgram = spec => {
    // Level 2（階段 3 起）：指令卡按鈕輸入 → 真的點畫面上的指令卡按鈕。
    // 迴圈（階段 4 才開放給學生）：只為了延續已驗收的引擎規則測試，直接放進程式，不經過畫面。
    if (typeof isBtnMode === "function" && isBtnMode()) {
      program = []; openLoop = null; selIdx = null; renderCards();
      T.refused = 0;   // 階段 3.1：超過每回合上限而沒有加入的張數（和學生在畫面上點第 6 張的結果相同）
      for (const t of spec) {
        if (isObj(t)) {
          if (typeof cardCount === "function" && (cardCount(program) + 1 > cmdLimit() || t.loop.length > (typeof LOOP_MAX_INNER === "number" ? LOOP_MAX_INNER : 99))) { T.refused += 1 + t.loop.length; continue; }   /* RC3-B：迴圈整組 1 個外部單位、裡面最多 5 個 */
          const id = btnSeq++; btnCards.set(id, { id, type: "loop" });
          program.push({ kind: "loop", id, body: t.loop.map(x => makeBtnItem(x)) });
          continue;
        }
        const n0 = program.length;
        const b = document.querySelector(`#btn-cards [data-btn="${t}"]`);
        if (b) b.click();
        if (program.length === n0) T.refused++;
      }
      clearSimCache(); renderCards();
      return T.programSpec();
    }
    const need = [];
    spec.forEach(t => { if (isObj(t)) { need.push("loop"); t.loop.forEach(x => need.push(x)); } else if (!isCmd(t)) need.push(t); });
    let nid = T.nid || 100000;
    cards.hand = need.map(type => ({ id: nid++, type }));
    while (cards.hand.length < HAND_SIZE) cards.hand.push({ id: nid++, type: "turnLeft" });
    T.nid = nid;
    program = []; openLoop = null; renderCards();
    let k = 0;
    for (const t of spec) {
      if (isObj(t)) { addToProgram(cards.hand[k++].id); for (let j = 0; j < t.loop.length; j++) addToProgram(cards.hand[k++].id); closeLoop(); }
      else if (isCmd(t)) addCommandToProgram(t);
      else addToProgram(cards.hand[k++].id);
    }
    return T.programSpec();
  };
  /** 目前程式列轉回 spec（確認輸入成功） */
  T.programSpec = () => program.map(it => it.kind === "cmd" ? it.type
    : it.kind === "loop" ? { loop: it.body.map(b => findCard(b.id).type) } : findCard(it.id).type);

  /** 階段 4.4B：Level 3 完整路線用——依遊戲自己的回合模擬（simulateTurn，和預判判定同一套）回答正確位置 */
  T.answerCorrect = () => {
    if (typeof currentPrediction !== "function") return null;
    // RC2-B：預判降頻後，第一次之後的題目要學生按「我想預判」；測試要作答時就像學生一樣先按它
    if (typeof predOfferable !== "undefined" && predOfferable && !running) { const b = document.getElementById("pred-optin"); if (b) b.click(); }
    const p = currentPrediction();
    if (!p || p.answer != null || LEVEL.prediction !== "wasteAfter") return null;
    const fin = simulateTurn().final;
    const w = p.targetId === "ship" ? [null, fin.ship.x, fin.ship.y] : fin.bottles.find(b => b[0] === p.targetId);
    if (!w) return null;
    const ans = cellName(w[1], w[2]);
    answerPrediction(ans);
    return ans;
  };
  /** 有預判題就用固定規則作答，回傳作答內容 */
  T.answerPrediction = () => {
    if (typeof currentPrediction !== "function") return null;
    // RC2-B：預判降頻後，第一次之後的題目要學生按「我想預判」；測試要作答時就像學生一樣先按它
    if (typeof predOfferable !== "undefined" && predOfferable && !running) { const b = document.getElementById("pred-optin"); if (b) b.click(); }
    const p = currentPrediction();
    if (!p || p.answer != null) return null;
    const cell = (x, y) => cellName(x, y);
    const ship = state.ship;
    let ans = null;
    switch (LEVEL.prediction) {
      case "direction": ans = "up"; break;
      case "firstZone": ans = "A"; break;
      case "firstFull": ans = PRED_TYPES.firstFull.options[0]; break;
      case "loopEnd": ans = cell(ship.x, ship.y); break;
      case "endPose": ans = `${cell(ship.x, ship.y)}:${ship.dir}`; break;
      case "wasteAfter": {
        if (p.targetId === "ship") ans = cell(ship.x, ship.y);
        else { const w = state.bottles.find(b => b.id === p.targetId); ans = w ? cell(w[0], w[1]) : null; }
        break;
      }
    }
    if (ans != null) answerPrediction(ans);
    return ans;
  };

  /**
   * 預判模擬的完整結果（不改遊戲程式）：複製 simulateTurnRaw 的原始碼，只把回傳值多加上「模擬結束時的狀態」。
   * 之後執行引擎抽出來時，這裡改成直接呼叫引擎。
   */
  T.simulateFull = () => {
    // 階段 1 起：預判模擬在 engine.js（simulateTurnCore），直接呼叫並取回模擬結束時的狀態
    if (typeof simulateTurnCore === "function") {
      const r = simulateTurnCore(program, id => findCard(id).type, state.turns + 1);
      return { remaining: [...r.remaining].sort((a, b) => a - b), final: r.final };
    }
    if (typeof simulateTurnRaw !== "function") return null;
    if (!T._probe) {
      const src = simulateTurnRaw.toString();
      const marker = "return { remaining, events, env, ship };";
      if (!src.includes(marker)) return { error: "simulateTurnRaw 的回傳格式改變，請更新測試" };
      const patched = src.replace("function simulateTurnRaw", "function __simProbe").replace(marker,
        "return { remaining, events, env, ship, final: { ship: { ...state.ship }, snagged: state.shipSnagged, bottles: state.bottles.map(w => [w.id, w[0], w[1], !!w.entangled]), cargo: state.cargo.map(c => c.label || c.kind), delivered: state.delivered } };");
      T._probe = (0, eval)(`(${patched})`);
    }
    const r = T._probe();
    return { remaining: [...r.remaining].sort((a, b) => a - b), final: r.final };
  };

  /** 記錄目前遊戲結果（與輸入方式無關的部分） */
  T.outcome = () => ({
    turn: state.turns,
    ship: `${cellName(state.ship.x, state.ship.y)}:${state.ship.dir}`,
    shipSnagged: !!state.shipSnagged,
    bottles: state.bottles.map(w => [w.id, cellName(w[0], w[1]), w[2], w[3] || null, !!w.entangled]).sort((a, b) => a[0] - b[0]),
    cargo: state.cargo.map(c => c.label || c.kind),
    delivered: state.delivered,
    byZone: state.deliveredByZone,
    byKind: state.deliveredByKind,
    loopsUsed: state.loopsUsed,
    untangles: state.untangles,
    shipUntangles: state.shipUntangles || 0,
    execCount: state.execCount,
    swapCount: state.swapCount,
    completed: state.completed,
    completedStats: state.completedStats,
    hintTitle: document.getElementById("hint-title").textContent,
    ...(LEVEL.inputMode === "buttons" && LEVEL.current ? { waitCount: state.waitCount } : {}),   // 階段 4.3B：只有能「等待一回合」的關卡（有洋流）才記錄
    ...(LEVEL.reefBlock ? { reefHits: state.reefHits, currentReefBlocks: state.currentReefBlocks, warnCount: state.warnCount, loopsIncomplete: state.loopsIncomplete } : {}),   // 只在 Level 2 記錄，不影響 Level 1、3 的基準
    // 舊版 Level 2（v2）的欄位，用來跑歷史比較（--legacy v2）
    ...(LEVEL.reefSnag ? { reefHits: state.reefHits, snagCount: state.snagCount, loopsIncomplete: state.loopsIncomplete } : {}),
  });
  /** 卡牌相關（只在卡牌模式比對；改成按鈕輸入後這部分會退場） */
  T.cardsState = () => ({ hand: cards.hand.map(c => c.type), draw: cards.drawPile.length, discard: cards.discardPile.length });

  /** 上一次 RUN 的步驟紀錄 */
  T.lastSteps = () => (records.runHistory[0] ? records.runHistory[0].steps.map(st => [st.label, st.status]) : []);
  T.lastPrediction = () => {
    const p = records.predictions[records.predictions.length - 1];
    return p ? { no: p.no, kind: p.kind, status: p.status, predicted: p.predicted ?? null, actual: p.actual ?? null, match: p.match ?? null, targetId: p.targetId ?? null } : null;
  };

  /** 自動玩家：找最短路線去撿最近的海廢，或把貨物送到對應處理區（最多 5 張移動卡） */
  T.botSpec = r => {   // r：由測試程式傳入的亂數（不可用頁面的 Math.random，否則會改變洗牌結果）
    const ship = state.ship;
    const cap = typeof cargoCapacity === "function" ? cargoCapacity() : 2;
    const free = (x, y) => isInsideMap(x, y) && !isReef(x, y) && !isWaste(x, y) && !getZoneAt(x, y);
    const turnR = d => ({ up: "right", right: "down", down: "left", left: "up" })[d];
    const turnL = d => ({ up: "left", left: "down", down: "right", right: "up" })[d];
    const rightOf = (x, y, d) => { const v = DIR_VEC[turnR(d)]; return [x + v.dx, y + v.dy]; };
    const zoneOfCargo = c => c.zone;
    let goal, finalCmd, needUntangle = false;
    if (state.cargo.length && (state.cargo.length >= cap || state.bottles.length === 0 || r < 0.35)) {
      const z = zoneOfCargo(state.cargo[0]);
      const zc = z === "A" ? LEVEL.zoneA : LEVEL.zoneB;
      goal = (x, y, d) => { const [rx, ry] = rightOf(x, y, d); return rx === zc[0] && ry === zc[1]; };
      finalCmd = "unload";
    } else {
      const targets = new Set(state.bottles.filter(w => !w.entangled || LEVEL.untangleTool).map(w => `${w[0]},${w[1]}`));
      if (!targets.size) return null;
      goal = (x, y, d) => targets.has(rightOf(x, y, d).join(","));
      finalCmd = "pickup";
    }
    const key = (x, y, d) => `${x},${y},${d}`;
    const start = { x: ship.x, y: ship.y, d: ship.dir, path: [] };
    const seen = new Set([key(start.x, start.y, start.d)]);
    const q = [start];
    while (q.length) {
      const n = q.shift();
      if (goal(n.x, n.y, n.d)) {
        const lim = typeof cmdLimit === "function" ? cmdLimit() : Infinity;   // Level 2（階段 3.1）：每回合上限內（移動卡＋最後的拾取／卸載）
        const maxMoves = Math.min(state.shipSnagged ? 4 : 5, lim - 1);
        const moves = n.path.slice(0, maxMoves);
        const spec = moves.slice();
        if (n.path.length <= maxMoves) {   // 走得到才接拾取／卸載（Level 1、3：maxMoves = 5，和原本相同）
          if (finalCmd === "pickup") {
            const [rx, ry] = rightOf(n.x, n.y, n.d);
            needUntangle = state.bottles.some(w => w[0] === rx && w[1] === ry && w.entangled);
            if (needUntangle) spec.push("untangle");
          }
          spec.push(finalCmd);
        }
        if (state.shipSnagged) spec.unshift("untangle");   // Level 2：纏住時先解纏
        return spec.length ? spec : [finalCmd];
      }
      const v = DIR_VEC[n.d];
      const nexts = [
        ["forward", n.x + v.dx, n.y + v.dy, n.d],
        ["backward", n.x - v.dx, n.y - v.dy, n.d],
        ["turnLeft", n.x, n.y, turnL(n.d)],
        ["turnRight", n.x, n.y, turnR(n.d)],
      ];
      for (const [a, x, y, d] of nexts) {
        if ((a === "forward" || a === "backward") && !free(x, y)) continue;
        const k = key(x, y, d);
        if (seen.has(k)) continue;
        seen.add(k); q.push({ x, y, d, path: [...n.path, a] });
      }
    }
    return null;
  };

  /** 規則測試用：直接把船放到指定位置，或放到「右側正好是某個海廢」的空格 */
  T.setup = su => {
    if (su.ship) state.ship = { ...su.ship };
    if (su.snag != null) state.shipSnagged = !!su.snag;
    if (su.wastes) {   // 直接指定海廢（規則測試用），例如 [[5,7,"bottle"]]
      state.bottles = su.wastes.map((w, i) => { const a = w.slice(); a.id = 900 + i; return a; });
    }
    if (su.faceWaste != null) {
      const w = state.bottles.find(b => b.id === su.faceWaste);
      if (!w) return { error: `找不到海廢 ${su.faceWaste}` };
      // 船在 (x,y) 朝 d 時，右側＝(x,y)+DIR_VEC[右轉(d)]；反推船的位置
      for (const d of ["up", "right", "down", "left"]) {
        const v = DIR_VEC[{ up: "right", right: "down", down: "left", left: "up" }[d]];
        const x = w[0] - v.dx, y = w[1] - v.dy;
        if (isInsideMap(x, y) && !isReef(x, y) && !isWaste(x, y) && !getZoneAt(x, y)) { state.ship = { x, y, dir: d }; break; }
      }
    }
    if (typeof clearSimCache === "function") clearSimCache();
    renderBoard();
    return `${cellName(state.ship.x, state.ship.y)}:${state.ship.dir}`;
  };

  window.__T = T;
})();
