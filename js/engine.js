// SEA SAVER 遊戲規則與執行引擎
// ─────────────────────────────────────────────────────────────
// 這個檔案只放「規則」：地圖、移動、碰撞、拾取／卸載／解纏、洋流、小船漂移、
// 以及「依序執行程式」與「回合結束環境更新」的流程。
// 實際 RUN（js/script.js 的 runProgram／confirmSwap）和預判模擬（simulateTurnRaw）
// 都呼叫這裡的同一套規則，所以兩邊的結果一定一致。
// 這裡不碰畫面（不操作 DOM、不顯示提示、不等待動畫）。
// 規則直接作用在全域 state 上；預判模擬會先備份 state、跑完再還原。
// Level 2 規則由關卡設定 LEVEL.reefBlock 開啟（Level 1、3 沒有這個設定，規則不變）：
//   礁石是一般障礙物。小船撞礁、出界 → 停在原格，條件不成立，RUN 繼續；
//   回合結束被洋流推向礁石 → 停在原格，記為「洋流受礁石阻擋」。沒有纏住狀態，也沒有解纏。
// 載入順序：js/levels.js → js/engine.js → js/script.js
// ─────────────────────────────────────────────────────────────

const MAP_SIZE = 8;
const COLS = "ABCDEFGH";
const has = (list, x, y) => list.some(([a,b]) => a === x && b === y);
const cellName = (x, y) => (COLS[x-1] || "?") + y;

// ===== direction：方向 =====
// 地圖座標：x 往右增加（A→H），y 往下增加（1→8）。順時針順序：上→右→下→左。
const DIR_ORDER = ["up", "right", "down", "left"];
const DIR_VEC = { up: {dx:0,dy:-1}, right: {dx:1,dy:0}, down: {dx:0,dy:1}, left: {dx:-1,dy:0} };

/** 以船自己的角度右轉（順時針 90°） */
function turnRightDir(dir) { return DIR_ORDER[(DIR_ORDER.indexOf(dir) + 1) % 4]; }
/** 以船自己的角度左轉（逆時針 90°） */
function turnLeftDir(dir)  { return DIR_ORDER[(DIR_ORDER.indexOf(dir) + 3) % 4]; }

// ===== collision：碰撞檢查 =====
/** RC3-C：互動練習用 4×4 小地圖（LEVEL.mapSize）；正式關卡沒有設定 → 一律 8×8，行為不變 */
const mapN = () => (typeof LEVEL === "object" && LEVEL && LEVEL.mapSize) || MAP_SIZE;
function isInsideMap(x, y) { const n = mapN(); return x >= 1 && x <= n && y >= 1 && y <= n; }
function isReef(x, y) { return has(LEVEL.reefs, x, y); }
/** 海廢（尚未拾取的寶特瓶）：不能開進去，但不是危險區，不算重大錯誤 */
function isWaste(x, y) { return has(state.bottles, x, y); }
/** 回傳 null（可通行）或錯誤代碼 "OUT_OF_MAP" / "REEF" */
function checkCollision(x, y) {
  if (!isInsideMap(x, y)) return "OUT_OF_MAP";
  if (isReef(x, y)) return "REEF";
  return null;
}

// ===== movement：移動 =====
/** 依目前方向算出目標格。steps = +1 前進、-1 後退 */
function getMoveTarget(ship, steps) {
  const v = DIR_VEC[ship.dir];
  return { x: ship.x + v.dx * steps, y: ship.y + v.dy * steps };
}
/** 嘗試移動；撞到時船留在原位並回傳重大錯誤 */
function moveShip(ship, steps) {
  const t = getMoveTarget(ship, steps);
  const hit = checkCollision(t.x, t.y);
  if (hit) return { ok: false, fatal: true, error: hit, target: t, ship };          // 地圖外／礁石 → 重大錯誤
  if (isWaste(t.x, t.y)) return { ok: false, fatal: false, blocked: "WASTE", target: t, ship };   // 海廢 → 條件不成立
  if (getZoneAt(t.x, t.y)) return { ok: false, fatal: false, blocked: "ZONE", target: t, ship };  // RC2-A：處理區不能開進去 → 條件不成立，停在原格
  return { ok: true, ship: { ...ship, x: t.x, y: t.y } };
}
/** 原地轉向：只改方向、不改座標，旁邊有礁石也合法 */
function turnShip(ship, side) {
  const dir = side === "left" ? turnLeftDir(ship.dir) : turnRightDir(ship.dir);
  return { ok: true, ship: { ...ship, dir } };
}

// ===== 單一動作入口（之後 RUN 逐張呼叫這裡） =====
const ACTIONS = {
  forward:   s => moveShip(s, +1),
  backward:  s => moveShip(s, -1),
  turnLeft:  s => turnShip(s, "left"),
  turnRight: s => turnShip(s, "right"),
};
function executeAction(ship, action) { return ACTIONS[action](ship); }

/** 船右側相鄰一格：朝北→東、朝東→南、朝南→西、朝西→北（可能在地圖外） */
function getRightSideCell(ship) {
  const v = DIR_VEC[turnRightDir(ship.dir)];
  return { x: ship.x + v.dx, y: ship.y + v.dy };
}
function getZoneAt(x, y) {
  if (x === LEVEL.zoneA[0] && y === LEVEL.zoneA[1]) return "A";
  if (x === LEVEL.zoneB[0] && y === LEVEL.zoneB[1]) return "B";
  return null;
}
/** 階段 4.5B-7：拾取、卸載、解纏失敗時另外回傳 code（PICKUP_*／UNLOAD_*／UNTANGLE_*），只讓教學層辨識失敗種類；成功與否、訊息、狀態都不變 */
/** 拾取：右側有寶特瓶且貨艙未滿才成功；否則只回報原因（不是重大錯誤） */
function doPickup(st) {
  const c = getRightSideCell(st.ship), where = cellName(c.x, c.y);
  // 同一格的海廢一次全部撿起（Level 1 每格最多 1 個，行為不變；Level 2 的聚集不做部分拾取）
  const here = st.bottles.filter(([x, y]) => x === c.x && y === c.y);
  if (!isInsideMap(c.x, c.y) || !here.length) return { ok: false, code: "PICKUP_NONE", cell: c, msg: `右側${isInsideMap(c.x, c.y) ? `（${where}）` : "是地圖外，"}沒有${LEVEL.wasteWord}。` };
  if (here.some(w => w.entangled)) return { ok: false, code: "PICKUP_ENTANGLED", cell: c, msg: "塑膠袋還纏在礁石上，請先使用「解纏」。" };
  if (st.cargo.length + here.length > cargoCapacity()) {
    if (here.length > 1) {
      const free = cargoCapacity() - st.cargo.length;
      return { ok: false, code: "PICKUP_NO_SPACE", cell: c, msg: `📦 貨艙空間不足<br>這裡有 ${here.length} 個海廢，需要 ${here.length} 格空間。<br>目前貨艙只剩 ${free} 格，請先卸載貨物或調整路線。` };
    }
    return { ok: false, code: "PICKUP_FULL", cell: c, msg: `貨艙已滿（${cargoCapacity()}/${cargoCapacity()}），撿不下了。` };
  }
  const labels = [];
  here.forEach(w => {
    const info = wasteInfoOf(w);
    st.bottles.splice(st.bottles.indexOf(w), 1);
    st.cargo.push({ kind: info.kind, variant: info.variant, key: info.key, zone: info.zone, label: info.label, icon: info.icon });
    labels.push(info.label);
  });
  return { ok: true, cell: c, cluster: here.length > 1, msg: `撿起 ${where} 的${labels.join("、")}（貨艙 ${st.cargo.length}/${cargoCapacity()}）。` };
}
/** 卸載：右側是正確卸載區時，一次卸掉貨艙中所有屬於該區的物品 */
function doUnload(st) {
  const c = getRightSideCell(st.ship);
  const zone = getZoneAt(c.x, c.y);

  if (!zone) {
    return { ok: false, code: "UNLOAD_NOT_ZONE", cell: c, msg: "右側不是卸載區。" };
  }

  if (wasteLabelsForZone(zone).length === 0) {
    const other = zone === "A" ? "B" : "A";
    return {
      ok: false,
      code: "UNLOAD_WRONG_KIND",
      cell: c,
      msg: `這裡是${ZONE_LABEL[zone]}，${wasteLabelsForZone(other).join("、")}要送到${ZONE_LABEL[other]}。`
    };
  }

  const fits = st.cargo.filter(it => it.zone === zone);

  if (fits.length === 0) {
    if (st.cargo.length) {
      const lbl = it => it.label || WASTE_TYPES[it.kind].label;
      const wrong = [...new Set(
        st.cargo.map(it => `${lbl(it)}要送到${ZONE_LABEL[it.zone]}`)
      )].join("、");

      return {
        ok: false,
        code: "UNLOAD_WRONG_KIND",
        cell: c,
        msg: `這裡是${ZONE_LABEL[zone]}，貨艙裡的${wrong}。`
      };
    }

    return {
      ok: false,
      code: "UNLOAD_EMPTY",
      cell: c,
      msg: "貨艙目前是空的，沒有東西可以卸載。"
    };
  }

  st.cargo = st.cargo.filter(it => it.zone !== zone);
  st.delivered += fits.length;

  if (st.deliveredByZone) st.deliveredByZone[zone] += fits.length;

  if (st.deliveredByKind) {
    fits.forEach(it => {
      st.deliveredByKind[it.kind] =
        (st.deliveredByKind[it.kind] || 0) + 1;
    });
  }

  const lbl = it => it.label || WASTE_TYPES[it.kind].label;
  const what = [...new Set(fits.map(lbl))]
    .map(l => `${fits.filter(f => lbl(f) === l).length} 個${l}`)
    .join("、");

  const progress =
    LEVEL.goal && st.deliveredByZone
      ? `${ZONE_LABEL.A} ${st.deliveredByZone.A}/${LEVEL.goal.A}、${ZONE_LABEL.B} ${st.deliveredByZone.B}/${LEVEL.goal.B}`
      : `已送達 ${st.delivered}/${LEVEL.goalTotal || LEVEL.wastes.length}`
        + (
          LEVEL.goalKinds && st.deliveredByKind
            ? `；${Object.keys(LEVEL.goalKinds)
                .map(k => `${WASTE_TYPES[k].label} ${st.deliveredByKind[k] || 0}`)
                .join("、")}`
            : ""
        );

  return {
    ok: true,
    cell: c,
    zone,
    msg: `卸下 ${what}到${ZONE_LABEL[zone]}（${progress}）。`
  };
}
function doUntangle(st) {
  const c = getRightSideCell(st.ship), where = cellName(c.x, c.y);
  if (!LEVEL.untangleTool) return { ok:false, code:"UNTANGLE_NO_TOOL", cell:c, msg:"本關沒有解纏工具。" };
  const target = st.bottles.find(w => w[0] === c.x && w[1] === c.y && w.entangled && w[2] === "plastic");
  // 階段 4.5B-7：code 只標示失敗種類（右側有海廢但沒有被纏住的塑膠袋／右側沒有海廢），訊息與判定不變
  if (!isInsideMap(c.x, c.y) || !target) return { ok:false, code: st.bottles.some(w => w[0] === c.x && w[1] === c.y) ? "UNTANGLE_NOT_TANGLED" : "UNTANGLE_NONE", cell:c, msg:`右側${isInsideMap(c.x,c.y) ? `（${where}）` : "是地圖外，"}沒有需要解纏的海廢。` };
  target.entangled = false;
  st.untangles = (st.untangles || 0) + 1;
  return { ok:true, cell:c, msg:`解開 ${where} 纏在礁石上的塑膠袋。它會先留在原格，回合結束時才再次受到${LEVEL.wind || LEVEL.weatherSeq ? "洋流和風" : "洋流"}影響。` };
}
const COMMANDS = { pickup: doPickup, unload: doUnload, untangle: doUntangle };

// ===== 環境：洋流方向、天氣序列（固定循環，不隨機） =====
const wrapCoord = v => { const n = mapN(); return ((v - 1 + n) % n + n) % n + 1; };
/** Level 3 環境預報：固定序列，不使用隨機，讓學生可以預測。 */
function environmentForTurn(turnNo) {
  const seq = LEVEL.weatherSeq;
  if (Array.isArray(seq) && seq.length) return seq[(Math.max(1, turnNo) - 1) % seq.length];
  return { wind: LEVEL.wind || null, fog: false };
}
/** Level 2 洋流預報：currentSeq 依回合固定循環（不隨機）；沒有 currentSeq 的關卡（Level 3）沿用固定的 LEVEL.current */
function currentForTurn(turnNo) {
  const seq = LEVEL.currentSeq;
  if (Array.isArray(seq) && seq.length) return seq[(Math.max(1, turnNo) - 1) % seq.length];
  return LEVEL.current || null;
}

/**
 * 同步計算一次洋流：先把同一格的海廢視為一組（聚集一起漂），算出每組的目標格，
 * 再一起判斷阻擋／聚集，最後才得到所有海廢的新位置（不是一個移完再換下一個）。
 * 回傳 { moves, blocks, clusters, pos }，pos：id → [x, y]
 */
function computeCurrent(bottles, ship, dirOverride = null, opts = {}) {
  const v = DIR_VEC[dirOverride || currentForTurn(playingTurn()).dir], limit = LEVEL.stackLimit || 2;
  // Level 2（opts.withShip）：小船和海廢被同一股洋流同時推動，全部從回合開始前的位置一起計算。
  //   小船不跨邊界；目標格是地圖外、礁石、處理區就停住；目標格最後仍有海廢（海廢被擋住沒移走）也停住。
  //   海廢可以進入小船空出來的格子；小船沒移走時，海廢被小船擋住。
  const withShip = !!opts.withShip;
  const sh = withShip ? (() => {
    const tx = ship.x + v.dx, ty = ship.y + v.dy;
    const reason = !isInsideMap(tx, ty) ? "edge" : isReef(tx, ty) ? "reef" : getZoneAt(tx, ty) ? "zone" : null;
    return { tx, ty, reason, moving: !reason };
  })() : null;
  const byId = new Map(bottles.map(w => [w.id, w]));
  const groups = new Map();
  bottles.forEach(w => {
    const k = `${w[0]},${w[1]}`;
    if (!groups.has(k)) groups.set(k, { x:w[0], y:w[1], ids:[] });
    groups.get(k).ids.push(w.id);
  });
  const G = [...groups.values()];
  const entangles = [], splits = [];
  G.forEach(g => {
    if (g.ids.some(id => byId.get(id)?.entangled)) { g.tx=g.x; g.ty=g.y; g.reason="entangled"; g.moving=false; return; }
    const rx=g.x+v.dx, ry=g.y+v.dy;
    g.tx=wrapCoord(rx); g.ty=wrapCoord(ry); g.wrapped=g.tx!==rx || g.ty!==ry;
    const targetReef=isReef(g.tx,g.ty);
    const plasticIds=g.ids.filter(id => byId.get(id)?.[2] === "plastic");
    const otherIds=g.ids.filter(id => byId.get(id)?.[2] !== "plastic");
    if (targetReef && LEVEL.allowEntangle && plasticIds.length) {
      if (g.ids.length === 1) {
        g.special="entangle"; g.moving=true; g.reason=null; entangles.push({ids:plasticIds,from:[g.x,g.y],to:[g.tx,g.ty]}); return;
      }
      if (LEVEL.allowSplitEntangle && otherIds.length) {
        g.special="split"; g.moving=false; g.reason="split";
        entangles.push({ids:plasticIds,from:[g.x,g.y],to:[g.tx,g.ty]});
        splits.push({plasticIds,otherIds,from:[g.x,g.y],to:[g.tx,g.ty]}); return;
      }
    }
    const intoShipCell = ship.x===g.tx && ship.y===g.ty;
    if (withShip && intoShipCell && !targetReef && sh.moving) g.afterShip = true;   // 小船預計移走：先讓海廢跟進，若小船之後被擋住再改回擋住
    g.reason = targetReef ? "reef" : (intoShipCell && !g.afterShip) ? "ship" : (withShip && sh.moving && g.tx===sh.tx && g.ty===sh.ty) ? "ship" : getZoneAt(g.tx,g.ty) ? "zone" : null;
    g.moving=!g.reason;
  });
  for (let changed=true,guard=0; changed && guard<100; guard++) {
    changed=false;
    const into=new Map();
    G.filter(g=>g.moving && g.special!=="entangle").forEach(g=>{const k=`${g.tx},${g.ty}`; into.set(k,(into.get(k)||[]).concat(g));});
    into.forEach((arrivals,k)=>{
      const stay=G.filter(g=>!g.moving && g.reason!=="split" && `${g.x},${g.y}`===k).reduce((n,g)=>n+g.ids.length,0)
        + splits.filter(sp=>`${sp.from[0]},${sp.from[1]}`===k).reduce((n,sp)=>n+sp.otherIds.length,0);
      const come=arrivals.reduce((n,g)=>n+g.ids.length,0);
      if(stay+come>limit){arrivals.forEach(g=>{g.moving=false;g.reason="full";});changed=true;}
    });
    if (withShip && sh.moving && G.some(g => !g.moving && g.x===sh.tx && g.y===sh.ty)) {
      // 小船目標格的海廢沒有移走 → 小船被擋住；跟在小船後面的海廢也改成被小船擋住
      sh.moving = false; sh.reason = "waste"; changed = true;
      G.forEach(g => { if (g.afterShip && g.moving) { g.moving = false; g.reason = "ship"; } });
    }
  }
  const pos={}, count=new Map(), arrivedCells=new Set();
  G.forEach(g=>{
    if(g.special==="split"){
      const sp=splits.find(q=>q.from[0]===g.x&&q.from[1]===g.y&&q.plasticIds.every(id=>g.ids.includes(id)));
      sp.plasticIds.forEach(id=>{pos[id]=sp.to;}); sp.otherIds.forEach(id=>{pos[id]=sp.from;});
      count.set(`${sp.to[0]},${sp.to[1]}`,(count.get(`${sp.to[0]},${sp.to[1]}`)||0)+sp.plasticIds.length);
      count.set(`${sp.from[0]},${sp.from[1]}`,(count.get(`${sp.from[0]},${sp.from[1]}`)||0)+sp.otherIds.length);
      arrivedCells.add(`${sp.to[0]},${sp.to[1]}`); return;
    }
    const [x,y]=g.moving?[g.tx,g.ty]:[g.x,g.y];
    g.ids.forEach(id=>{pos[id]=[x,y];}); count.set(`${x},${y}`,(count.get(`${x},${y}`)||0)+g.ids.length);
    if(g.moving) arrivedCells.add(`${x},${y}`);
  });
  const clusters=[...arrivedCells].filter(k=>{
    if(isReef(...k.split(',').map(Number))) return false;
    return count.get(k)>1;
  }).map(k=>k.split(',').map(Number));
  const moves=[];
  G.forEach(g=>{
    if(g.special==="split") return;
    if(g.moving) moves.push({ids:g.ids,from:[g.x,g.y],to:[g.tx,g.ty],wrapped:g.wrapped,special:g.special||null});
  });
  splits.forEach(sp=>moves.push({ids:sp.plasticIds,from:sp.from,to:sp.to,wrapped:false,special:"entangle"}));
  const blocks=G.filter(g=>!g.moving && !["split","entangled"].includes(g.reason)).map(g=>({ids:g.ids,from:[g.x,g.y],toward:[g.tx,g.ty],reason:g.reason}));
  const result = {moves,blocks,clusters,pos,entangles,splits};
  if (withShip) {
    const from = [ship.x, ship.y], toward = [sh.tx, sh.ty];
    result.ship = sh.moving
      ? { ship: { ...ship, x: sh.tx, y: sh.ty }, event: "drift", from, to: toward, toward }
      : { ship, event: sh.reason, from, to: from, toward };
  }
  return result;
}

// ===== Level 2：小船漂移 =====
// 小船不再單獨計算：和海廢一起在 computeCurrent(…, { withShip: true }) 中同步計算（見上方）。

// ===== 執行器：依序執行一段程式（實際 RUN 與預判模擬共用） =====
const LOOP_TIMES = 2;
/**
 * 依序執行程式。這是 generator：每執行一個指令會先後產生事件，
 * 實際 RUN 在事件之間加入高亮、動畫與暫停；預判模擬則直接一路跑完。
 *
 * items：程式列（{kind:"card", id} / {kind:"cmd", type} / {kind:"loop", id, body:[{kind:"card", id}]}）
 * typeOf(id)：卡牌 id → 指令種類
 *
 * 產生的事件：
 *   {ev:"before", key, n, item}                      主程式的一個項目開始（移動卡、常駐指令、迴圈）
 *   {ev:"move",   key, n, type, res, status, code, pass?}  移動卡結果：ok／warn（code：WASTE 海廢擋住；Level 2 的 REEF 撞礁、OUT 出界）／fatal（Level 1、3 撞礁、出界）
 *   {ev:"cmd",    key, n, type, r}                   常駐指令結果
 *   {ev:"loopPass", i, pass}                         迴圈第 pass 次開始
 *   {ev:"loopEnd", i, result, n, item, warns?}       迴圈結束：empty／fatal／partial（Level 2：有條件不成立，未完整成功）／ok
 *   {ev:"stopped", i}                                重大錯誤：第 i 項之後都不執行
 * 結束時回傳 run：{ fatal, firstUnloadZone, firstFullCargo, loopEndCell, loopEndIncomplete }
 */
function* executeProgram(items, typeOf) {
  const run = { fatal: null, firstUnloadZone: null, firstFullCargo: null, loopEndCell: null, loopEndIncomplete: false };
  const shipCell = () => cellName(state.ship.x, state.ship.y);
  function* move(type, key, n, pass) {
    yield { ev: "before", key, n, type, pass };
    const res = executeAction(state.ship, type);
    state.execCount++;   // 這個指令已被系統執行並判定（成功、條件不成立、重大錯誤都算）
    if (!res.ok && res.fatal && LEVEL.reefBlock) {
      // Level 2：礁石是一般障礙物。撞礁、出界 → 停在原格，條件不成立，RUN 繼續
      state.warnCount++;
      if (res.error === "REEF") { state.reefHits++; yield { ev: "move", key, n, type, res, status: "warn", code: "REEF", pass }; return "warn"; }
      yield { ev: "move", key, n, type, res, status: "warn", code: "OUT", pass }; return "warn";
    }
    if (!res.ok && res.fatal) { run.fatal = res; yield { ev: "move", key, n, type, res, status: "fatal", pass }; return "fatal"; }
    if (!res.ok && res.blocked) { state.warnCount++; yield { ev: "move", key, n, type, res, status: "warn", code: res.blocked, pass }; return "warn"; }   // WASTE／ZONE
    state.ship = res.ship;
    yield { ev: "move", key, n, type, res, status: "ok", pass };
    return "ok";
  }
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "loop") {
      yield { ev: "before", key: String(i), n: i + 1, item };
      if (!item.body.length) {
        if (!run.loopEndCell) { run.loopEndCell = shipCell(); run.loopEndIncomplete = true; }
        state.warnCount++;
        yield { ev: "loopEnd", i, n: i + 1, item, result: "empty" };
        continue;
      }
      // 迴圈：把包住的移動序列完整重複 LOOP_TIMES 次
      let fatalAt = null, warnInLoop = 0, stillPass = 0;
      const sx = state.ship.x, sy = state.ship.y;   // 階段 4.3B：合格迴圈要比較迴圈前後的位置
      for (let pass = 1; pass <= LOOP_TIMES && !run.fatal; pass++) {
        yield { ev: "loopPass", i, pass };
        let movedThisPass = false;   // C-3：每一輪都要有成功位移（只轉向不算）
        for (let j = 0; j < item.body.length; j++) {
          const r = yield* move(typeOf(item.body[j].id), `${i}.${j}`, `${i + 1}-${j + 1}`, pass);
          if (r === "fatal") { fatalAt = j; break; }
          if (r === "warn") warnInLoop++;   // 條件不成立不中止，繼續讀取迴圈與後面的指令
          if (r === "ok" && (item.body[j].id != null) && /^(forward|backward)$/.test(typeOf(item.body[j].id))) movedThisPass = true;
        }
        if (!movedThisPass && !run.fatal) stillPass++;
      }
      if (!run.loopEndCell) { run.loopEndCell = shipCell(); run.loopEndIncomplete = !!run.fatal; }
      if (run.fatal) { yield { ev: "loopEnd", i, n: i + 1, item, result: "fatal", fatalAt }; yield { ev: "stopped", i }; break; }
      // C-3：合格迴圈（任務「成功使用迴圈」用）＝裡面至少 1 個移動指令（合法輸入）、兩輪都順利執行（沒有被擋、沒有重大錯誤）、
      //       兩輪都有成功位移、結束時小船的位置和迴圈開始前不同。loopsUsed 維持原意（執行完成、沒有重大錯誤），另外記 loopsValid
      const notValid = warnInLoop ? "blocked" : (stillPass || (state.ship.x === sx && state.ship.y === sy)) ? "still" : null;
      if (!notValid) state.loopsValid = (state.loopsValid || 0) + 1;
      // Level 2：迴圈裡有條件不成立（撞礁、海廢擋住、出界）→ 記為「未完整成功」，但 RUN 不中止，繼續讀取後面的指令
      if (LEVEL.reefBlock && warnInLoop) {
        state.loopsIncomplete++;
        yield { ev: "loopEnd", i, n: i + 1, item, result: "partial", warns: warnInLoop, valid: false, notValid };
        continue;
      }
      state.loopsUsed++;
      yield { ev: "loopEnd", i, n: i + 1, item, result: "ok", valid: !notValid, notValid };
      continue;
    }
    const type = item.kind === "cmd" ? item.type : typeOf(item.id);
    if (item.kind === "cmd") {
      yield { ev: "before", key: String(i), n: i + 1, item };
      const r = COMMANDS[item.type](state);
      state.execCount++;   // 拾取／卸載：成功或條件不成立都算 1 個執行指令
      if (!r.ok) state.warnCount++;
      if (r.ok && item.type === "unload" && !run.firstUnloadZone) run.firstUnloadZone = r.zone;   // 1-2 預測用
      if (r.ok && item.type === "pickup" && !run.firstFullCargo && state.cargo.length === cargoCapacity()) run.firstFullCargo = cargoKey(state.cargo.map(it => it.kind));
      yield { ev: "cmd", key: String(i), n: i + 1, type: item.type, r };
      continue;
    }
    const r = yield* move(type, String(i), i + 1);
    if (r === "fatal") { yield { ev: "stopped", i }; break; }
  }
  return run;
}
/** 不需要畫面時：一路執行到底，回傳 run */
function executeProgramSync(items, typeOf) {
  const it = executeProgram(items, typeOf);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}

// ===== 回合結束：環境更新（實際 RUN／換牌與預判模擬共用） =====
/**
 * 第 turnNo 回合結束時，依序發生的環境變化：
 *   洋流（海廢漂 1 格；Level 2、3 小船同時漂 1 格）→ 風（Level 3，強風拆成 2 步；Stage 4.5C-2 起小船也被風推動）
 */
function endOfTurnPhases(turnNo) {
  const phases = [];
  if (!LEVEL.current) return phases;
  const cur = currentForTurn(turnNo);
  phases.push({ type: "current", dir: cur.dir, label: cur.label, withShip: !!LEVEL.shipDrift });   // Level 2：海廢與小船同一階段同步漂移
  const env = environmentForTurn(Math.max(1, turnNo));
  if (env.wind) {
    const of = env.wind.strength || 1;
    // Stage 4.5C-2：Level 3（shipDrift）小船也被風推動；強風拆成 2 個獨立階段，每一格都重新判斷阻擋（第一格成功、第二格受阻 → 停在第一格）
    for (let step = 1; step <= of; step++) phases.push({ type: "wind", dir: env.wind.dir, step, of, env, withShip: !!LEVEL.shipDrift });
  }
  return phases;
}
/** 計算一個環境階段的結果（不改 state） */
function computePhase(ph) {
  return computeCurrent(state.bottles, state.ship, ph.dir, { withShip: !!ph.withShip });
}
/** 把環境階段的結果寫入 state */
function commitPhase(ph, res) {
  // 同一階段的結果一次寫入：海廢與小船都依回合開始前的位置算好，這裡才統一更新
  if (res.ship) {
    if (res.ship.event === "drift") state.ship = res.ship.ship;
    // 洋流受礁石阻擋（和主動撞礁分開統計）。Stage 4.5C-2：風造成的阻擋另外記在 windReefBlocks，不混進 currentReefBlocks（Level 2 的統計語意不變）
    if (res.ship.event === "reef") { if (ph.type === "wind") state.windReefBlocks = (state.windReefBlocks || 0) + 1; else state.currentReefBlocks++; }
  }
  state.bottles.forEach(w => { const p = res.pos[w.id]; if (p) { w[0] = p[0]; w[1] = p[1]; } });
  res.entangles.forEach(e => e.ids.forEach(id => { const w = state.bottles.find(x => x.id === id); if (w) w.entangled = true; }));
}

// ===== 預判模擬：程式＋回合結束，跑完後還原 state =====
const SIM_FIELDS = ["ship", "bottles", "cargo", "delivered", "deliveredByZone", "deliveredByKind", "untangles", "reefHits", "currentReefBlocks", "windReefBlocks", "warnCount", "loopsIncomplete", "execCount", "loopsUsed", "loopsValid"];
function snapshotState() {
  const saved = {};
  SIM_FIELDS.forEach(k => { saved[k] = state[k]; });
  state.ship = { ...state.ship };
  state.bottles = state.bottles.map(w => { const a = w.slice(); a.id = w.id; a.entangled = !!w.entangled; return a; });
  state.cargo = state.cargo.map(c => ({ ...c }));
  state.deliveredByZone = { ...state.deliveredByZone };
  state.deliveredByKind = { ...state.deliveredByKind };
  return () => SIM_FIELDS.forEach(k => { state[k] = saved[k]; });
}
/**
 * 模擬「這次程式 RUN 完＋第 turnNo 回合的環境更新」。不改真正的狀態。
 * 回傳 { run, remaining, events, env, ship, final }
 *   remaining：程式跑完後還在地圖上的海廢 id（會被撿走的不在裡面）
 *   events：每個海廢在環境更新中發生的事（wrap／block／cluster／entangle／split／wind）
 *   ship：Level 2 小船漂移結果；final：模擬結束時的狀態（測試用來和實際結果比對）
 */
function simulateTurnCore(items, typeOf, turnNo) {
  const restore = snapshotState();
  try {
    const run = executeProgramSync(items, typeOf);
    const remaining = new Set(state.bottles.map(w => w.id));
    const events = {};
    const mark = (id, extra) => { events[id] = { ...(events[id] || {}), ...extra }; };
    let ship = null;
    for (const ph of endOfTurnPhases(turnNo)) {
      const res = computePhase(ph);
      const w = ph.type === "wind" ? { wind: true } : {};
      res.moves.forEach(m => m.ids.forEach(id => mark(id, { ...(m.wrapped ? { wrap: true } : {}), ...(m.special === "entangle" ? { entangle: true } : {}), ...w })));
      res.entangles.forEach(e => e.ids.forEach(id => mark(id, { entangle: true, ...w })));
      res.splits.forEach(sp => sp.plasticIds.forEach(id => mark(id, { entangle: true, split: true, ...w })));
      res.blocks.forEach(bk => bk.ids.forEach(id => mark(id, { block: true, reason: bk.reason, ...w })));
      res.clusters.forEach(([x, y]) => Object.entries(res.pos).forEach(([id, p]) => { if (p[0] === x && p[1] === y) mark(id, { cluster: true, ...w }); }));
      commitPhase(ph, res);
      if (res.ship) ship = { event: res.ship.event, from: cellName(...res.ship.from), cell: cellName(state.ship.x, state.ship.y) };
    }
    const env = environmentForTurn(turnNo);
    const final = {
      ship: { ...state.ship },
      bottles: state.bottles.map(b => [b.id, b[0], b[1], !!b.entangled]),
      cargo: state.cargo.map(c => c.label || c.kind), delivered: state.delivered,
    };
    return { run, remaining, events, env, ship, final };
  } finally {
    restore();
  }
}
