document.body.dataset.mode = "student";
// ===== 關卡資料（所有座標都集中在這裡；座標 [x, y]，x=1..8 對應 A..H，y=1..8） =====
/** 海廢種類：顯示名稱、要卸到哪一區、圖示 */
const WASTE_TYPES = {
  bottle: {
    label: "寶特瓶",
    zone: "A",
    icon: "i-bottle",
    image: "assets/waste/bottle.webp"
  },

  bag: {
    label: "食品包裝袋",
    zone: "B",
    icon: "i-bag",
    image: "assets/waste/snack_bag.webp"
  },

  cup: {
    label: "紙飲料杯",
    zone: "A",
    icon: "i-cup",
    image: "assets/waste/cup.webp"
  },

  plastic: {
    label: "塑膠袋",
    icon: "i-plastic",
    hint: "請注意乾淨程度",
    variants: {
      clean: {
        label: "乾淨塑膠袋",
        zone: "A",
        icon: "i-plastic",
        image: "assets/waste/plastic_clean.webp"
      },

      dirty: {
        label: "髒污塑膠袋",
        zone: "B",
        icon: "i-plastic-dirty",
        image: "assets/waste/plastic_dirty.webp"
      },
    }
  },

  foam: {
    label: "保麗龍",
    icon: "i-foam",
    hint: "請注意是否沾油",
    variants: {
      clean: {
        label: "乾淨保麗龍",
        zone: "A",
        icon: "i-foam",
        image: "assets/waste/foam_clean.webp"
      },

      oily: {
        label: "沾油保麗龍",
        zone: "B",
        icon: "i-foam-oily",
        image: "assets/waste/foam_dirty.webp"
      },
    }
  },
};

const ZONE_LABEL = {
  A: "回收區",
  B: "垃圾區"
};

/** 取得某個海廢（種類＋狀態）的名稱、處理區、圖示 */
function wasteInfo(kind, variant) {
  const t = WASTE_TYPES[kind];

  const v =
    variant && t.variants
      ? t.variants[variant]
      : null;

  const key =
    variant
      ? `${kind}:${variant}`
      : kind;

  return {
    key,
    kind,
    variant: variant || null,

    label: v ? v.label : t.label,
    icon: v ? v.icon : t.icon,
    image: v ? v.image : t.image,

    zone:
      (LEVEL.variantZones && LEVEL.variantZones[key]) ||
      (v && v.zone) ||
      t.zone
  };
}

const wasteInfoOf = w => wasteInfo(w[2], w[3]);



let LEVEL = LEVELS["1-1"];

// ===== SEA SAVER 關卡進度：學生循序解鎖；重新整理後重新從 1-1 開始 =====
const LEVEL_ORDER = ["1-1","1-2","1-3","1-4","1-5","2-1","2-2","2-3","2-4","2-5","3-1","3-2","3-3","3-4","3-5"];
const unlockedLevelIds = new Set(["1-1"]);
const completedLevelIds = new Set();
const badgeShown = new Set();   // Stage 5.0：已頒發過的等級徽章
// RC3-A2：從本機進度（js/progress.js）還原已完成、已解鎖與徽章；教師模式的遊玩不會寫回
(function restoreProgress() {
  const P = window.SeaProgress; if (!P) return;
  P.data.unlocked.forEach(id => unlockedLevelIds.add(id));
  P.data.completed.forEach(id => completedLevelIds.add(id));
  P.data.badges.forEach(t => badgeShown.add(t));
})();
/** RC3-A2：學生模式才記錄正式進度（教師選關、測試不污染學生紀錄） */
const recordsProgress = () => !isTeacherMode();
function isLevelUnlocked(id) { return isTeacherMode() || unlockedLevelIds.has(id); }
function highestUnlockedLevel() {
  let id = "1-1";
  for (const x of LEVEL_ORDER) if (unlockedLevelIds.has(x)) id = x;
  return id;
}
function refreshLevelOptions() {
  const sel = document.getElementById("level-select");
  [...sel.options].forEach(opt => {
    const base = opt.dataset.baseLabel || opt.textContent.replace(/^🔒\s*/, "");
    opt.dataset.baseLabel = base;
    const locked = !isTeacherMode() && !unlockedLevelIds.has(opt.value);
    opt.disabled = locked;
    opt.textContent = locked ? `🔒 ${base}` : base;
  });
  sel.value = LEVEL.id;
  renderLevelMap();
}
function unlockNextLevel(id) {
  if (isTeacherMode()) return null;
  const i = LEVEL_ORDER.indexOf(id);
  if (i < 0 || i >= LEVEL_ORDER.length - 1) return null;
  const next = LEVEL_ORDER[i + 1];
  if (unlockedLevelIds.has(next)) return null;
  unlockedLevelIds.add(next);
  refreshLevelOptions();
  return next;
}
// 地圖、方向、碰撞、移動、指令、洋流等「遊戲規則」已移到 js/engine.js（實際執行與預判模擬共用）。
const DIR_LABEL = { up: "朝上", right: "朝右", down: "朝下", left: "朝左" };
const DIR_ROT = { down: 0, left: 90, up: 180, right: 270 }; // 船圖示預設船頭朝下
const ACTION_LABEL = { forward: "前進", backward: "後退", turnLeft: "左轉", turnRight: "右轉", loop: "迴圈 ×2" };

// ===== 遊戲狀態 =====
/** 本關初始狀態：船回起點、海廢復原、貨艙清空、任務進度歸零 */
function createInitialState() {
  return {
    ship: { ...LEVEL.ship },
    bottles: LEVEL.wastes.map((b, i) => { const a = b.slice(); a.id = i; return a; }),   // 地圖上尚未拾取的海廢 [x, y, 種類, 狀態]；id 用來追蹤（聚集＝同一格有多筆）
    cargo: [],
    delivered: 0,
    deliveredByZone: { A: 0, B: 0 },
    deliveredByKind: {},      // 依種類統計已正確卸載的數量（Level 2-1 的完成條件用）
    loopsUsed: 0,             // 成功完整執行的迴圈次數
    loopsValid: 0,            // 階段 4.3B：合格迴圈次數（≥1 個移動指令、兩輪順利且都有位移、位置改變）；任務「成功使用迴圈」看這個
    untangles: 0,              // 成功解纏海廢次數（Level 3 舊機制：塑膠袋纏礁＋解纏按鈕）
    reefHits: 0,               // Level 2：小船主動撞礁的次數（條件不成立，停在原格）
    currentReefBlocks: 0,      // Level 2：回合結束洋流把小船推向礁石、被礁石阻擋的次數
    windReefBlocks: 0,         // Stage 4.5C-2：Level 3 回合結束風把小船推向礁石、被礁石阻擋的次數（和洋流分開）
    warnCount: 0,              // 條件不成立的次數
    loopsIncomplete: 0,        // Level 2：迴圈裡有條件不成立、沒有完整成功的次數（RUN 不中止）
    completed: false,         // 正式任務結果：一旦完成就不再改變
    completedAtRun: null,
    completedWithFatal: false,
    freePlay: false,          // 結算後選「繼續清理」（Stage 4.5C-1 前叫「繼續自由操作」）
    turns: 0,                 // 回合數：每次 RUN、每次確認換牌各 +1
    swapCount: 0,             // 換牌次數：每次確認換牌 +1（不管換幾張）
    waitCount: 0,             // Level 2（階段 3）：「等待一回合」次數
    execCount: 0,             // 執行指令數：RUN 中真正被執行（含條件不成立）的指令；迴圈本身不算
    completedStats: null,     // 第一次完成任務當下的統計（之後繼續清理不會改寫）
  };
}
const state = createInitialState();   // 正式遊戲狀態（學生／教師模式共用）
/** 開發工具的沙盒：只存測試船，不碰正式 state、牌堆或紀錄 */
const debug = { ship: null, stopped: false };
/** 教師模式只影響「顯示」，不參與任何遊戲規則判斷 */
const isTeacherMode = () => document.body.dataset.mode === "teacher";
/** 正式紀錄：之後 Prediction 與最近 3 次 RUN 歷史寫在這裡；開發工具不會碰 */
const records = { predictions: [], runHistory: [], runCount: 0, loopHits: [], untangleHits: [] };   // RC3-B：untangleHits＝成功解纏的 RUN（3-4、3-5 額外挑戰）   // RC2-B：loopHits＝出現有效迴圈的 RUN（額外挑戰）
const HISTORY_LIMIT = 3;
const DIR_ARROW = { up: "↑", right: "→", down: "↓", left: "←" };
/** 描述某一格目前的內容（給拾取／卸載紀錄用） */
function describeCell(x, y) {
  if (!isInsideMap(x, y)) return "地圖外";
  const w = state.bottles.find(([a, b]) => a === x && b === y);
  if (w) return w.entangled ? `${wasteInfoOf(w).label}（纏住）` : wasteInfoOf(w).label;
  if (isReef(x, y)) return "礁石";
  const z = getZoneAt(x, y);
  if (z) return ZONE_LABEL[z];
  return "空的海面";
}
let highlightCell = null;   // RUN 執行拾取／卸載時，標出船右側那一格

// ===== 常駐指令：拾取／卸載（不是手牌，不進棄牌堆） =====
const cargoCapacity = () => LEVEL.cargoCapacity || 2;
const CMD_LABEL = { pickup: "拾取", unload: "卸載", untangle: "解纏" };
const CMD_ICON = { pickup: "i-pick", unload: "i-drop", untangle: "i-untangle" };
const levelWasteInfos = () => { const m = new Map(); LEVEL.wastes.forEach(w => { const i = wasteInfoOf(w); if (!m.has(i.key)) m.set(i.key, i); }); return [...m.values()]; };
const wasteLabelsForZone = zone => levelWasteInfos().filter(i => i.zone === zone).map(i => i.label);

/** 完成條件：有 goal 的關卡看各區數量（1-3）；沒有的關卡要全部送達（1-1、1-2） */
/** 卸載數量是否達標（1-3、1-5 看各區；1-4 看總數；1-1、1-2 要全部） */
function deliveriesDone() {
  if (LEVEL.goal) return Object.entries(LEVEL.goal).every(([z, n]) => state.deliveredByZone[z] >= n);
  if (LEVEL.goalKinds && !Object.entries(LEVEL.goalKinds).every(([k, n]) => (state.deliveredByKind[k] || 0) >= n)) return false;   // 2-1：至少 1 寶特瓶＋1 紙杯
  return state.delivered >= (LEVEL.goalTotal || LEVEL.wastes.length);
}
/** 主要任務是否完成（通關條件）。Stage 4.5C-1：預判不再是通關條件，改為額外挑戰（bonusPrediction），這裡不讀 */
function isLevelGoalMet() {
  return deliveriesDone();
}
/** Stage 4.5C-1：額外挑戰的定義（只有 Level 3）。"env"：任何一次答對的環境預判；"fog"：霧天答對一次。不影響通關 */
/** RC3-B：一關可以有多個額外挑戰（3-4、3-5＝環境預判＋成功解纏）。bonusDef() 仍回傳第一個（沿用舊程式與測試） */
const UNTANGLE_BONUS = { key: "untangle", kind: "untangle", label: "成功解纏一次", note: "（不影響通關；先把塑膠袋撿走也可以過關）", test: () => true };
function bonusDefs() { const a = []; const d = bonusDef(); if (d) a.push(d); if (LEVEL.bonusUntangle) a.push(UNTANGLE_BONUS); return a; }
function bonusDef() {
  // RC2-B：1-4、1-5 的有效迴圈改為額外挑戰（不影響通關）；紀錄在 records.loopHits（每次 RUN 第一次出現有效迴圈）
  if (LEVEL.bonusLoop) return { key: "loop", kind: "loop", label: "成功使用有效迴圈", note: "（不影響通關）", test: () => true };
  if (LEVEL.bonusPrediction === "fog") return { key: "fog-pred", label: "答對霧天預判", test: p => p.match === true && p.fog };
  if (LEVEL.bonusPrediction === "env") return { key: "env-pred", label: "答對環境預判", test: p => p.match === true };
  return null;
}
/** 額外挑戰紀錄：直接讀 records.predictions（不另建計數器）。第一筆符合的紀錄＝達成的回合 */
function bonusRecord(def = bonusDef()) {
  if (!def) return null;
  const hits = def.kind === "loop" ? records.loopHits : def.kind === "untangle" ? records.untangleHits : records.predictions.filter(def.test);
  const first = hits[0] || null;
  return { def, count: hits.length, done: !!first, turn: first ? first.turn : null, run: first ? first.no : null,
    afterComplete: !!(first && state.completedStats && first.turn > state.completedStats.turns) };
}
/** Stage 4.5C-1 驗收：已完成遊玩場次的摘要（只在這次網頁的記憶體；不存 localStorage、不匯出）。
 *  ・每次進入或重新開始一關＝一個新場次（state.session，不會重複）；同一場次只會在第一次通關時建立一筆，不重複建立完成紀錄
 *  ・stats：通關當下的正式成績（completedStats 的複本，之後不再改）
 *  ・bonus：額外挑戰是否完成、完成回合、是否在正式通關後才完成；繼續清理時第一次達成才更新這一筆
 *  ・重新開始或切換關卡只清掉這一場的進度（records、state），已完成場次的摘要保留，不同場次不互相覆蓋
 *  ・重新整理網頁後全部重來（和解鎖紀錄一樣） */
const completedSessions = [];
let playSessionNo = 0;
function bonusSummary() { const b = bonusRecord(); return b ? { label: b.def.label, done: b.done, turn: b.turn, run: b.run, afterComplete: b.afterComplete, all: bonusDefs().map(d => bonusRecord(d)).map(x => ({ label: x.def.label, done: x.done, turn: x.turn })) } : null; }
function recordCompletedSession() {
  if (completedSessions.some(x => x.session === state.session)) return;   // 同一場次不重複
  completedSessions.push({ session: state.session, level: LEVEL.id, completedAtRun: state.completedAtRun, stats: { ...state.completedStats }, bonus: bonusSummary() });
}
function updateSessionBonus() {
  const rec = completedSessions.find(x => x.session === state.session);
  if (rec && rec.bonus && !rec.bonus.done) rec.bonus = bonusSummary();
}
/** Stage 4.5C-1：任務進度。分支完全照 deliveriesDone()／isLevelGoalMet()，資料都從真實狀態讀取；超額照實顯示（例如 6／5） */
function missionProgress() {
  const main = [];
  if (LEVEL.goal) {   // 1-3、1-5：只看各區數量（和 deliveriesDone 相同，不看總數與種類）
    Object.entries(LEVEL.goal).forEach(([z, n]) => main.push({ key: `zone-${z}`, label: `送到${ZONE_LABEL[z]}`, have: state.deliveredByZone[z] || 0, need: n }));
  } else {
    main.push({ key: "total", label: "正確處理海廢", have: state.delivered, need: LEVEL.goalTotal || LEVEL.wastes.length });
    if (LEVEL.goalKinds) Object.entries(LEVEL.goalKinds).forEach(([k, n]) => main.push({ key: `kind-${k}`, label: `其中${WASTE_TYPES[k].label}`, have: state.deliveredByKind[k] || 0, need: n }));
  }
  main.forEach(i => { i.done = i.have >= i.need; });
  const bonus = bonusDefs().map(d => bonusRecord(d)).map(b => ({ key: b.def.key, label: b.def.label, have: b.count, need: 1, done: b.done }));
  return { main, bonus };
}
/** 數量已經達到、但其他主要任務還沒完成時，還差哪些（不含額外挑戰） */
function missingMainTasks() {
  const { main } = missionProgress();
  return main.filter(i => !i.done);
}

// ===== 洋流（只有設定 LEVEL.current 的關卡才會用到） =====
function displayEnvironment() {
  return environmentForTurn(state.turns + (running ? 0 : 1));
}
/** 階段 4.5B-6：這一關有風（Level 3）：回合結束是洋流＋風 */
const hasWeather = () => !!(LEVEL.wind || LEVEL.weatherSeq);
function hasWind() {
  const e = environmentForTurn(Math.max(1, state.turns + (running ? 0 : 1)));
  return !!e.wind;
}
function environmentLabel(env = displayEnvironment()) {
  const parts = [`🌊 ${LEVEL.current ? LEVEL.current.label : "無洋流"}`];
  if (env.wind) parts.push(`💨 ${env.wind.label}`);
  if (env.fog) parts.push("🌫️ 有霧");
  else if (LEVEL.weatherSeq) parts.push("☀️ 視野清楚");
  return parts.join("　");
}
/** 正在進行（RUN／換牌中）或即將開始的回合編號 */
const playingTurn = () => state.turns + (running ? 0 : 1);
function renderEnvironmentBanner() {
  const el = document.getElementById("current-text");
  if (!el || !LEVEL.current) return;
  const fc = document.getElementById("forecast");
  if (LEVEL.currentSeq) {
    { fc.classList.remove("fc-weather"); document.getElementById("fc-next").classList.remove("fc-wind"); const vis = document.getElementById("fc-vis"); if (vis) vis.hidden = true; }   // RC2-C：從 Level 3 切回來
    const n = playingTurn(), now = currentForTurn(n), next = currentForTurn(n + 1);
    el.textContent = "🌊 洋流預報";
    fc.hidden = false;
    const short = c => `${DIR_ARROW[c.dir]} ${({ up: "北", right: "東", down: "南", left: "西" })[c.dir]}`;
    if (isBtnMode()) {   // Level 2 split 版面：精簡文字，方向與回合數一定完整顯示（不會被截斷）
      document.getElementById("fc-now").innerHTML = `<small>第 ${n} 回合・本回合</small><b>${short(now)}</b>`;
      document.getElementById("fc-next").innerHTML = `<small>下回合</small><b>${short(next)}</b>`;
    } else {
      document.getElementById("fc-now").innerHTML = `<small>本回合（第 ${n} 回合）</small><b>${now.label}</b>`;
      document.getElementById("fc-next").innerHTML = `<small>下一回合</small><b>${next.label}</b>`;
    }
    const bd = document.getElementById("board");
    if (bd) bd.dataset.flow = now.dir;
    return;
  }
  if (fc) fc.hidden = true;
  // RC2-C：Level 3 預報改用和 Level 2 相同的格式（標籤＋方向箭頭）。內容和原本一樣只有「下一次 RUN／等待時」這一回合的
  //   洋流、風向、風力與視野，不多提供任何未來資訊。
  el.classList.remove("env-wrap");
  if (hasWeather() && fc && isBtnMode()) {
    const n = playingTurn(), env = displayEnvironment(), DZ = { up: "北", right: "東", down: "南", left: "西" };
    el.textContent = "🌦️ 預報";
    fc.hidden = false; fc.classList.add("fc-weather");
    document.getElementById("fc-now").innerHTML = `<small>第 ${n} 回合・本回合</small><b>🌊 洋流 ${DIR_ARROW[LEVEL.current.dir]} ${DZ[LEVEL.current.dir]}</b>`;
    const nx = document.getElementById("fc-next");
    nx.innerHTML = env.wind
      ? `<small>💨 風向・風力</small><b>${DIR_ARROW[env.wind.dir]} ${DZ[env.wind.dir]}・${env.wind.strength >= 2 ? "強風 2 格" : "弱風 1 格"}</b>`
      : `<small>💨 風</small><b>無風</b>`;
    nx.classList.add("fc-wind");
    let vis = document.getElementById("fc-vis");
    if (LEVEL.weatherSeq) {
      if (!vis) { vis = document.createElement("span"); vis.className = "fc vis"; vis.id = "fc-vis"; fc.appendChild(vis); }
      vis.hidden = false; vis.innerHTML = `<small>視野</small><b>${env.fog ? "🌫️ 有霧" : "☀️ 清楚"}</b>`;
    } else if (vis) vis.hidden = true;
    return;
  }
  if (fc) { fc.classList.remove("fc-weather"); const nx = document.getElementById("fc-next"); if (nx) nx.classList.remove("fc-wind"); const vis = document.getElementById("fc-vis"); if (vis) vis.hidden = true; }
  el.classList.toggle("env-wrap", hasWeather());
  if (hasWeather()) el.innerHTML = ["下一回合", ...environmentLabel().split("　")].map(t => `<b class="env-seg">${t}</b>`).join("");
  else el.textContent = `🌊 洋流方向：${LEVEL.current.label}`;
}
function fogHiddenIds() {
  const env = displayEnvironment();
  if (!env.fog) return new Set();
  const count = LEVEL.fogHideCount || 2;
  const ids = state.bottles.filter(w => !w.entangled).map(w => w.id).sort((a,b)=>a-b);
  return new Set(ids.filter((_,i)=>i%2===0).slice(0,count));
}
const TURN_END_HOLD = 1200;   // Level 2：「本回合結束」至少停留的時間（毫秒）
const BLOCK_TEXT = { reef: "被礁石擋住了", ship: "被船擋住了", zone: "前方是處理區", full: "前方聚集已滿" };
/** 一個環境階段（洋流，或風的一格）的物件動畫＋寫入狀態。
 *  Stage 4.5C-2：原本只有洋流用這段（Level 2 的同步漂移：海廢、聚集、被擋、跨邊界、小船同一批開始、同時結束）；
 *  Level 3 的風也改用同一段，小船跟著被風推動，強風的每一格都是獨立的一段。 */
async function runEnvFlow(ph, flow, board) {
  const cellRect = (x, y) => board.querySelector(`.cell[aria-label="${cellName(x, y)}"]`).getBoundingClientRect();
  const a = cellRect(1, 1), b = cellRect(2, 1), c2 = cellRect(1, 2);
  const cw = b.left - a.left, ch = c2.top - a.top, v = DIR_VEC[ph.dir];
  const els = ids => ids.map(id => board.querySelector(`[data-wid="${id}"]`)).filter(Boolean);
  const anims = [];
  // Level 2（小船同步漂移）：本段所有動畫（漂移、被擋彈回、跨邊界）共用同一長度，確保同時開始、同時結束
  const SYNC = LEVEL.shipDrift ? 700 : 0;
  // Level 2：動畫要疊加在圖片原本的置中位移（CSS translate(-50%,-50%)）之上，否則海廢一開始會跳開半格、結束時再跳回
  const baseOf = el => el.style.transform || (SYNC ? (t => t === "none" ? "" : t)(getComputedStyle(el).transform) : "");
  flow.moves.forEach(m => els(m.ids).forEach(el => {
    const base = baseOf(el);
    const dx = (m.to[0] - m.from[0]) * cw, dy = (m.to[1] - m.from[1]) * ch;
    if (!m.wrapped) {
      anims.push(el.animate([{ transform: base || "none" }, { transform: `translate(${dx}px,${dy}px) ${base}` }],
        { duration: animDur(SYNC || 700), easing: "ease-in-out", fill: "forwards" }).finished);
    } else if (SYNC) {   // Level 2 跨邊界：同一段動畫內「出口側淡出 → 入口側淡入」，與其他物件同時結束（不再另排一批）
      const ox = v.dx * cw * .55, oy = v.dy * ch * .55;
      anims.push(el.animate([
        { transform: base || "none", opacity: 1, offset: 0 },
        { transform: `translate(${ox}px,${oy}px) ${base}`, opacity: 0, offset: .5 },
        { transform: `translate(${dx - ox}px,${dy - oy}px) ${base}`, opacity: 0, offset: .5 },
        { transform: `translate(${dx}px,${dy}px) ${base}`, opacity: 1, offset: 1 }],
        { duration: animDur(SYNC), easing: "ease-in-out", fill: "forwards" }).finished);
    } else {   // 跨邊界：右側淡出
      anims.push(el.animate([{ transform: "translate(0,0)", opacity: 1 }, { transform: `translate(${v.dx * cw * .55}px,${v.dy * ch * .55}px)`, opacity: 0 }],
        { duration: animDur(400), easing: "ease-in", fill: "forwards" }).finished);
    }
  }));
  flow.blocks.forEach(bk => els(bk.ids).forEach(el => {   // 被擋住：往前推一點 → 碰撞 → 彈回
    // 只往前推一小段（不進到前方格子裡，避免看起來像 3 個擠在同一格）
    const b0 = SYNC ? baseOf(el) : "";
    anims.push(el.animate([{ transform: `translate(0,0) ${b0}` }, { transform: `translate(${v.dx * cw * .14}px,${v.dy * ch * .14}px) ${b0}`, offset: .45 },
      { transform: `translate(${v.dx * cw * .09}px,${v.dy * ch * .09}px) ${b0}`, offset: .6 }, { transform: `translate(0,0) ${b0}` }],
      { duration: animDur(SYNC || 450), easing: "ease-out" }).finished);
  }));
  // Level 2：小船和海廢在同一段動畫中同步漂移（漂移、被擋彈回皆為 700ms，與海廢一致）
  const shipEl = flow.ship ? board.querySelector(".ship-img") : null;
  if (shipEl) {
    const base = shipEl.style.transform || "translate(-50%,-50%)";
    if (flow.ship.event === "drift") {
      anims.push(shipEl.animate([{ transform: base }, { transform: `translate(${v.dx * cw}px,${v.dy * ch}px) ${base}` }],
        { duration: animDur(700), easing: "ease-in-out", fill: "forwards" }).finished);
    } else {
      anims.push(shipEl.animate([{ transform: base }, { transform: `translate(${v.dx * cw * .14}px,${v.dy * ch * .14}px) ${base}`, offset: .45 },
        { transform: `translate(${v.dx * cw * .09}px,${v.dy * ch * .09}px) ${base}`, offset: .6 }, { transform: base }],
        { duration: animDur(SYNC || 450), easing: "ease-out" }).finished);
    }
  }
  await Promise.all(anims);
  // 同步套用新位置
  commitPhase(ph, flow);
  clearSimCache();   // 海廢位置變了
  renderBoard();
  const after = [];
  // Level 2：跨邊界與聚集都已在上面同一批動畫內完成，不再於位置更新後另排第二批動畫（避免某個海廢看起來比較晚到）
  if (!SYNC) flow.moves.filter(m => m.wrapped).forEach(m => els(m.ids).forEach(el =>   // 左側重新出現
    after.push(el.animate([{ transform: `translate(${-v.dx * cw * .55}px,${-v.dy * ch * .55}px)`, opacity: 0 }, { transform: "translate(0,0)", opacity: 1 }],
      { duration: animDur(400), easing: "ease-out" }).finished)));
  if (!SYNC) flow.clusters.forEach(([x, y]) => board.querySelectorAll(`.cell[aria-label="${cellName(x, y)}"] .w2`).forEach((el, k) =>   // 聚集靠攏
    after.push(el.animate([{ transform: `translateX(${k ? 10 : -10}px)` }, { transform: "translateX(0)" }], { duration: animDur(350), easing: "ease-out" }).finished)));
  flow.blocks.forEach(bk => {   // 短暫顯示被擋住的原因
    const cell = board.querySelector(`.cell[aria-label="${cellName(...bk.from)}"]`);
    if (cell) { const t = document.createElement("span"); t.className = "flow-tip"; t.textContent = BLOCK_TEXT[bk.reason]; cell.appendChild(t); setTimeout(() => t.remove(), 1800); }
  });
  await Promise.all(after);
}
/** 回合結束的洋流更新：同步計算 → 動畫 → 更新狀態。回傳一次性提示文字 */
async function applyCurrentUpdate(ph) {
  const perfT0 = performance.now();
  const cur = ph;   // 這一回合（剛執行完的回合）的洋流（由 engine.js 的 endOfTurnPhases 決定）
  const flow = computePhase(ph);
  const banner = document.getElementById("current-banner"), board = document.getElementById("board");
  banner.classList.add("updating");
  document.getElementById("current-text").textContent = isBtnMode() ? "🌊 洋流更新" : LEVEL.currentSeq ? `🌊 洋流更新：${cur.label}` : "🌊 洋流更新";   // Level 2：方向已顯示在預報裡，這裡保持短字，預報列高度不變
  board.dataset.flow = ph.dir;   // Stage 4.5C-2：背景方向＝這一回合實際的洋流（不用下一回合預報）
  board.classList.add("flowing");
  await sleep(animDur(350));
  await runEnvFlow(ph, flow, board);   // Stage 4.5C-2：洋流與風共用同一段物件動畫（含小船）
  board.classList.remove("flowing");
  banner.classList.remove("updating");
  if (LEVEL.currentSeq) document.getElementById("current-text").textContent = "🌊 洋流預報";
  else document.getElementById("current-text").textContent = `🌊 洋流方向：${LEVEL.current.label}`;
  // 第一次遇到時才說明（各一次）
  const notes = [];
  if (!lv2.tips.reef && flow.blocks.some(bk => bk.reason === "reef")) { lv2.tips.reef = true; notes.push("🪨 海廢被礁石擋住時，會留在原本的格子，不會消失。"); }
  if (!lv2.tips.cluster && flow.clusters.length) { lv2.tips.cluster = true; notes.push(`🫧 兩個海廢漂進同一格，形成了「海廢聚集」。一格最多 ${LEVEL.stackLimit || 2} 個，之後會一起漂移；點聚集格可以看看裡面有什麼。`); }
  if (!lv2.tips.entangle && flow.entangles.length) { lv2.tips.entangle = true; notes.push("🪢 塑膠袋碰到礁石纏住了！它不會再漂移，要先用「解纏」才能拾取。"); }
  if (!lv2.tips.split && flow.splits.length) { lv2.tips.split = true; notes.push("🫧 聚集撞上礁石後拆開了：塑膠袋纏在礁石上，另一個海廢留在原格。"); }
  perfMark("applyCurrentUpdate（含動畫）", perfT0);
  tutEmit("envEvent", { phase: "current", turn: state.turns, entangles: flow.entangles.length, splits: flow.splits.length, clusters: flow.clusters.length, reefBlocks: flow.blocks.filter(bk => bk.reason === "reef").length, ship: flow.ship ? flow.ship.event : null });
  return { flow, notes, shipNotes: flow.ship ? shipDriftNotes(flow.ship, cur) : [], shipEvent: flow.ship ? flow.ship.event : null };
}


// ===== 小船漂移（只有設定 LEVEL.shipDrift 的關卡才會用到：Level 2，Stage 4.5C-2 起也有 Level 3） =====
const SHIP_STOP_TEXT = { edge: "已到地圖邊緣", reef: "前方是礁石", waste: "前方有海廢", zone: "前方是處理區" };
/** Level 2：小船漂移結果的提示文字（漂移已在 applyCurrentUpdate 中與海廢同步完成） */
function shipDriftNotes(d, cur) {
  const notes = [];
  // Stage 4.5C-2：風也會推動 Level 3 的小船。依環境階段（ph.type）分開說明洋流與風，不把風的阻擋寫成洋流阻擋
  const wind = cur.type === "wind", who = wind ? "風" : "洋流";
  const step = wind && cur.of > 1 ? `（強風第 ${cur.step} 格）` : "";
  if (d.event === "drift") {
    notes.push(`⛵ 小船被${who}推到 ${cellName(state.ship.x, state.ship.y)}${step}。`);
    if (!lv2.tips.ship) { lv2.tips.ship = true; notes.push(hasWeather()
      ? "⛵ 小船也會受到洋流和風影響：回合結束時和海廢一起漂移，船頭方向不變。RUN 前記得先看本回合的環境。"
      : "⛵ 小船也會受到洋流影響：回合結束時和海廢一起漂 1 格，RUN 前記得先看「本回合」的洋流。"); }
  } else {
    notes.push(d.event === "reef"
      ? `🪨 ${who}受礁石阻擋${step}：${who}想把小船往${DIR_ARROW[cur.dir]}推，但前方 ${cellName(...d.toward)} 是礁石，小船留在原地。`
      : `⛵ ${who}想把小船往${DIR_ARROW[cur.dir]}推${step}，但${SHIP_STOP_TEXT[d.event]}，小船留在原地。`);
  }
  return notes;
}

/** RC3.1-D17：指令讓小船移動時，從原來的位置滑到新格（FLIP：先畫新位置，再從舊位置補間回來）；轉向時輕輕晃一下 */
function shipRect() { const el = document.querySelector("#board .ship-img"); return el ? el.getBoundingClientRect() : null; }
function slideShipFrom(prev, dur) {
  const el = document.querySelector("#board .ship-img");
  if (!el || !prev || reduceMotion) return;
  const now = el.getBoundingClientRect();
  const dx = (prev.left + prev.width / 2) - (now.left + now.width / 2), dy = (prev.top + prev.height / 2) - (now.top + now.height / 2);
  const base = el.style.transform || (t => t === "none" ? "" : t)(getComputedStyle(el).transform);
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {   // 只轉向：原地輕輕轉一下，看得出有動作
    el.animate([{ transform: `${base} scale(.9)` }, { transform: base || "none" }], { duration: Math.max(120, dur * .6), easing: "ease-out" });
    return;
  }
  el.animate([{ transform: `translate(${dx}px,${dy}px) ${base}` }, { transform: base || "none" }], { duration: Math.max(120, dur), easing: "ease-in-out" });
}
/** Level 3：洋流之後的風，一次處理一步（強風 2 格＝2 步，每一步重新判斷阻擋／纏繞）。回傳提示文字
 *  Stage 4.5C-2：動畫改用 runEnvFlow（和洋流同一套，含小船）；背景箭頭在這一步改成本回合的風向 */
async function applyWindStep(ph) {
  const notes = [];
  const board = document.getElementById("board"), banner = document.getElementById("current-banner");
  const flow = computePhase(ph);
  banner.classList.add("updating");
  document.getElementById("current-text").textContent = `💨 風影響 ${ph.step}/${ph.of}`;
  board.dataset.flow = ph.dir;   // 背景方向＝本回合的風向（不是洋流方向）
  board.classList.add("flowing");
  await sleep(animDur(ph.step > 1 ? 450 : 250));   // RC3.1-D17：強風第 2 格前多停一下，看得出是「兩段」
  await runEnvFlow(ph, flow, board);
  board.classList.remove("flowing"); banner.classList.remove("updating");
  if (flow.entangles.length) notes.push("🪢 風把塑膠袋推向礁石，形成了纏繞。");
  if (flow.splits.length) notes.push("🫧 風使含塑膠袋的聚集撞上礁石並拆分。");
  if (flow.ship) notes.push(...shipDriftNotes(flow.ship, ph));
  tutEmit("envEvent", { phase: "wind", turn: state.turns, entangles: flow.entangles.length, splits: flow.splits.length, clusters: flow.clusters.length, ship: flow.ship ? flow.ship.event : null, windReefBlocks: flow.ship && flow.ship.event === "reef" ? 1 : 0 });
  return notes;
}
/**
 * 回合結束的環境更新（RUN 與換牌共用）：依 engine.js 的 endOfTurnPhases 順序播放動畫。
 * 回傳各階段的提示文字 { current, ship, wind }，由呼叫端決定顯示順序。
 */
async function playEndOfTurn(hooks = {}) {
  const out = { current: [], ship: [], wind: [] };
  let windStarted = false;
  for (const ph of endOfTurnPhases(state.turns)) {
    if (ph.type === "current") {
      if (hooks.beforeCurrent) hooks.beforeCurrent();
      const r = await applyCurrentUpdate(ph);   // Level 2：海廢與小船同步漂移
      out.current.push(...r.notes); out.ship.push(...r.shipNotes); out.shipEvent = r.shipEvent;
    }
    else {
      if (!windStarted) { windStarted = true; if (hooks.beforeWind) hooks.beforeWind(); }
      out.wind.push(...(await applyWindStep(ph)));
    }
  }
  if (windStarted) {
    renderEnvironmentBanner();
    // Stage 4.5C-2：風的階段把背景箭頭換成風向；結束後恢復成洋流方向（和畫面上的環境資訊一致）
    const bd = document.getElementById("board"), c = currentForTurn(state.turns + 1);
    if (bd && c) bd.dataset.flow = c.dir;
  }
  return out;
}

// ===== 畫面 =====
const icon = (id, rot = 0) => `<svg viewBox="0 0 40 40" style="transform:rotate(${rot}deg)"><use href="#${id}"/></svg>`;
const board = document.getElementById("board");
// ===== RC2-A：四方向船圖預先下載＋解碼 =====
const BOAT_FILES = { up: "north", right: "east", down: "south", left: "west" };
const BOAT_ROT = { up: 0, right: 90, down: 180, left: 270 };
const boatReady = new Set();      // 已解碼完成的方向
const boatImgs = [];              // 保留 Image 物件，避免被瀏覽器丟掉
let oldShipReady = false, boatFailed = false;
function preloadBoats() {
  if (boatImgs.length) return;
  for (const [dir, file] of Object.entries(BOAT_FILES)) {
    const im = new Image(); im.src = `assets/stage5/boat/${file}.webp`; boatImgs.push(im);
    const done = () => { boatReady.add(dir); if (typeof renderBoard === "function" && !running) try { if (state.ship.dir === dir) renderBoard(); } catch (e) {} };
    (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })).then(done, () => { boatFailed = true; });
  }
  const old = new Image(); old.src = "assets/ship/ship.webp"; boatImgs.push(old);
  (old.decode ? old.decode() : Promise.resolve()).then(() => { oldShipReady = true; }, () => {});
}
/** 這個方向要用哪張圖：準備好的四方向圖 → 已準備好的北向圖旋轉 → 舊船圖旋轉 */
function boatSrcFor(dir) {
  if (boatReady.has(dir)) return { src: `assets/stage5/boat/${BOAT_FILES[dir]}.webp`, rot: 0, mode: "dir" };
  if (boatReady.has("up")) return { src: "assets/stage5/boat/north.webp", rot: BOAT_ROT[dir], mode: "north-rot" };
  if (oldShipReady || boatFailed) return { src: "assets/ship/ship.webp", rot: BOAT_ROT[dir], mode: "old-rot" };
  return { src: `assets/stage5/boat/${BOAT_FILES[dir]}.webp`, rot: 0, mode: "dir" };   // 都還沒準備好：照常載入
}
preloadBoats();

function renderBoard() {
  const perfT0 = performance.now();
  const ship = state.ship;
  document.getElementById("board-cols").innerHTML = `<span></span>` + [...COLS].map(c => `<span class="ax">${c}</span>`).join("");
  document.getElementById("board-rows").innerHTML = Array.from({length:MAP_SIZE}, (_,i) => `<span class="ax">${i+1}</span>`).join("");
  const fogIds = fogHiddenIds();
  document.body.dataset.fog = fogIds.size ? "1" : "0";
  let html = "";
  // Stage 5.0：小船右側（作業側）相鄰格加上淡淡的虛線框，方便辨識拾取、卸載的位置（只是外觀，不影響判定）
  const RIGHT_OF = { up: [1, 0], right: [0, 1], down: [-1, 0], left: [0, -1] }[ship.dir] || [1, 0];
  const workX = ship.x + RIGHT_OF[0], workY = ship.y + RIGHT_OF[1];
  for (let y = 1; y <= MAP_SIZE; y++) {
    html += `<span class="ax">${y}</span>`;
    for (let x = 1; x <= MAP_SIZE; x++) {
      const name = cellName(x, y);
      let cls = x === workX && y === workY ? "cell work-side" : "cell", inner = `<span class="coord">${name}</span>`;
      if (x === LEVEL.zoneA[0] && y === LEVEL.zoneA[1]) {
  cls += " dock dock-a";
  inner += `
    <img class="dock-img"
         src="assets/ports/port_A.webp"
         alt="回收區">
    
  `;
}
else if (x === LEVEL.zoneB[0] && y === LEVEL.zoneB[1]) {
  cls += " dock dock-b";
  inner += `
    <img class="dock-img"
         src="assets/ports/port_B.webp"
         alt="垃圾區">
    
  `;
}

/* 一定要放在 A/B 判斷的外面 */
// RC3-D：霧中看不見的海廢完全不畫（不留 🌫️ 標記、不加聚集／纏繞 class），避免從畫面或 DOM 看出隱藏位置
const ws = state.bottles.filter(
  w => w[0] === x && w[1] === y && !(fogIds.has(w.id) && !(pendingPrediction && pendingPrediction.targetId === w.id))
);

if (ws.length === 1) {
        const hiddenByFog = fogIds.has(ws[0].id) && !(pendingPrediction && pendingPrediction.targetId === ws[0].id);
        if (hiddenByFog) inner += `<span class="fog-mark" title="霧中看不清楚">🌫️</span>`;
        else {
  const info = wasteInfoOf(ws[0]);

  inner += `
    <img
      class="waste-img ${ws[0].entangled ? "entangled-waste" : ""}"
      src="${info.image}"
      alt="${info.label}"
      data-wid="${ws[0].id}"
    >
  `;
}
      } else if (ws.length > 1) {
  cls += " cluster";

  ws.forEach((w, k) => {
    const hiddenByFog =
      fogIds.has(w.id) &&
      !(pendingPrediction && pendingPrediction.targetId === w.id);

    if (hiddenByFog) {
      inner += `
        <span
          class="fog-mark fog-${k}"
          title="霧中看不清楚">
          🌫️
        </span>
      `;
    } else {
      const info = wasteInfoOf(w);

      inner += `
        <img
          class="waste-img w2 w2-${k} ${w.entangled ? "entangled-waste" : ""}"
          src="${info.image}"
          alt="${info.label}"
          data-wid="${w.id}"
        >
      `;
    }
  });
}
      if (pendingPrediction && pendingPrediction.targetId != null && ws.some(w => w.id === pendingPrediction.targetId)) { cls += " pred-target-cell"; inner += `<span class="pred-tag" aria-hidden="true">預判目標</span>`; }   // RC2-C：實線框＋文字標籤（和作業格的黃色虛線不同）
      if (ws.some(w => w.entangled)) cls += " entangled";   // Level 3：纏在礁石上的塑膠袋（原本漏加這個 class）
      if (has(LEVEL.reefs, x, y)) {
  inner += `
    <img
      class="reef-img"
      src="assets/reef/reef_large.webp"
      alt="礁石"
    >
  `;}
      if (ship.x === x && ship.y === y && pendingPrediction && pendingPrediction.targetId === "ship") cls += " pred-target-cell";
      if (ship.x === x && ship.y === y) {
  // Stage 5.0：四方向各一張船圖（尖頭金色船首＝前方），不再旋轉同一張圖；載入失敗時退回舊船圖＋旋轉
  // RC2-A：船圖還沒下載、解碼完成時，不放一張空白的新圖（小船會消失）；改用已經準備好的圖旋轉到正確方向
  const shipRot = { up: 0, right: 90, down: 180, left: 270 }[ship.dir];
  const shipFile = { up: "north", right: "east", down: "south", left: "west" }[ship.dir];
  const shipPick = boatSrcFor(ship.dir);
  inner += `
    <img
      class="ship-img" data-dir="${ship.dir}" decoding="sync" data-src-mode="${shipPick.mode}"
      src="${shipPick.src}"
      alt="海洋清理船，船頭${DIR_LABEL[ship.dir] || ""}"
      style="transform:translate(-50%,-50%)${shipPick.rot ? ` rotate(${shipPick.rot}deg)` : ""}"
      onerror="this.onerror=null;this.src='assets/ship/ship.webp';this.style.transform='translate(-50%,-50%) rotate(${shipRot}deg)'"
    >
  `;
}
      if (debug.ship && debug.ship.x === x && debug.ship.y === y) {
        cls += " ghost-cell";
        inner += icon("i-ship", DIR_ROT[debug.ship.dir]).replace("<svg ", '<svg class="ghost" ');
      }
      if (highlightCell && highlightCell.x === x && highlightCell.y === y) cls += " target";
      if (predPickedCell() === name) cls += " pred-cell";
      html += `<div class="${cls}" aria-label="${name}">${inner}</div>`;
    }
  }
  board.innerHTML = html;
  const ts = debug.ship || ship;
  document.getElementById("t-state").textContent = `${debug.ship ? "測試船" : "正式船"}：${cellName(ts.x, ts.y)}　${DIR_LABEL[ts.dir]}`;
  renderEnvironmentBanner();
  perfMark("renderBoard", perfT0);
}

const hintBox = document.getElementById("hint");
const DEFAULT_HINT = document.getElementById("hint-msg").innerHTML;
/** 第一個寶特瓶的一次性教學提示：第一次拾取成功前，一直留在提示區 */
let firstPickupTutorialDone = false;
let hintIsDefault = true;
function renderTutorial() {
  const active = LEVEL.tutorial && !firstPickupTutorialDone;
  document.getElementById("hint-tutorial").hidden = !active;
  document.getElementById("hint-title").hidden = hintIsDefault && active;
  document.getElementById("hint-msg").hidden = hintIsDefault && active;
  hintBox.hidden = hintIsDefault && !active;   // 提示區只在需要時出現
}
function showHint(kind, title, msg) {
  hintIsDefault = msg === DEFAULT_HINT;
  hintBox.classList.toggle("is-error", kind === "error");
  hintBox.classList.toggle("is-ok", kind === "ok");
  document.getElementById("hint-title").textContent = title;
  document.getElementById("hint-msg").innerHTML = msg;
  renderTutorial();
}
// 階段 4.5B-6：結果欄（分欄版面固定高度、可捲動）內容超出時，底部顯示「還有內容，往下捲」；捲到底就消失
function updateHintMore() {
  if (!hintBox) return;
  hintBox.classList.toggle("has-more", hintBox.scrollHeight - hintBox.clientHeight - hintBox.scrollTop > 4);
}
if (typeof MutationObserver === "function") new MutationObserver(() => requestAnimationFrame(updateHintMore)).observe(hintBox, { childList: true, subtree: true, characterData: true });
hintBox.addEventListener("scroll", updateHintMore, { passive: true });
window.addEventListener("resize", updateHintMore);
/** 在目前提示的最後補一行小字（不改標題與顏色） */
function appendHintNote(text) {
  if (!text) return;
  const el = document.getElementById("hint-msg");
  el.innerHTML += text.startsWith("<br>") ? text : `<br><small>${text}</small>`;
}
/** Level 2：回合結束時提醒下一回合的洋流預報（只用在有 currentSeq 的關卡） */
function nextForecastNote(raw = false) {
  if (!LEVEL.currentSeq) return "";
  const t = `📣 下一回合（第 ${state.turns + 1} 回合）洋流：${currentForTurn(state.turns + 1).label}`;
  return raw ? t : `<br><small>${t}</small>`;
}
function errorText(res) {
  const where = cellName(res.target.x, res.target.y);
  if (res.error === "REEF") return `那一格（${where}）是礁石！小船停在原地，這次測試停止。按「重設」再試一次。`;
  return `再走就會開出地圖了！小船停在原地，這次測試停止。按「重設」再試一次。`;
}

// ===== 卡牌：牌庫／手牌／棄牌堆 =====
const DECK_RECIPE = { forward: 8, backward: 4, turnLeft: 5, turnRight: 5 };
const HAND_SIZE = 5;
const CARD_ICON = { forward: "i-fwd", backward: "i-back", turnLeft: "i-left", turnRight: "i-right", loop: "i-loop" };
const MOVE_TYPES = ["forward", "backward", "turnLeft", "turnRight"];   // 迴圈裡只能放這四種
const STEP_MS = { highlight: 300, after: 350 };   // 每張約 650ms
const cards = { drawPile: [], hand: [], discardPile: [] };
let program = [];          // 程式列：{kind:"card", id} 手牌 或 {kind:"cmd", type} 常駐指令
/** 程式列中用到的所有手牌 id（含迴圈卡與迴圈裡的卡） */
const programCardIds = list => {
  const out = [];
  (list || program).forEach(it => {
    if (it.kind === "card") out.push(it.id);
    else if (it.kind === "loop") { out.push(it.id); it.body.forEach(b => out.push(b.id)); }
  });
  return out;
};
let openLoop = null;   // 正在編輯（可以往裡面放卡）的迴圈
let loopTutorialShown = false;
/** Level 2 專屬狀態（Level 1 不會用到） */
const lv2 = {
  introShown: {},                                   // 這次開啟網頁裡已自動播過開場教學的關卡
  tips: { reef: false, cluster: false, clusterPickup: false, entangle: false, split: false, ship: false },   // 一次性提示（重新開始本關時重設）
  tutorPos: 0,                                      // 前三次教學型預判進行到第幾個
};   // 1-4 第一次使用迴圈的提示是否已出現（重新開始本關時重設）
let running = false;
/** 階段 4.5B-1：把遊戲事件通知教學層（js/tutorial.js）。教學層只讀取狀態；這裡出錯也不會影響遊戲 */
function tutEmit(name, data) {
  try { if (window.SeaTutorial) window.SeaTutorial.emit(name, data || {}); } catch (e) { /* 教學層錯誤不影響遊戲 */ }
  try { if (window.SeaSound) window.SeaSound.onEvent(name, data || {}); } catch (e) { /* Stage 5.1：音效錯誤不影響遊戲 */ }
}
let swapMode = false;
let swapSel = new Set();

function buildDeck() {
  const deck = []; let id = 1;
  for (const [type, n] of Object.entries(LEVEL.deck || DECK_RECIPE))
    for (let k = 0; k < n; k++) deck.push({ id: id++, type });
  return deck;
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** 抽 1 張；抽牌堆空了就把棄牌堆洗回去 */
function reshuffleDiscardIntoDraw() {
  cards.drawPile = shuffle(cards.discardPile);
  cards.discardPile = [];
}
function drawOne() {
  if (cards.drawPile.length === 0) {
    if (cards.discardPile.length === 0) return null;
    reshuffleDiscardIntoDraw();
  }
  return cards.drawPile.pop();
}
/** 把新牌插回原本的空位（slots = 被丟掉的手牌位置），沒有空位資訊就接在最後 */
function insertIntoHand(card, slots) {
  const pos = slots.length ? slots.shift() : cards.hand.length;
  cards.hand.splice(Math.min(pos, cards.hand.length), 0, card);
}
function refillHand(slots = []) {
  const sl = slots.slice().sort((a, b) => a - b), added = [];
  while (cards.hand.length < HAND_SIZE) {
    const c = drawOne();
    if (!c) break;
    insertIntoHand(c, sl); added.push(c.id);
  }
  return added;
}
/** 有動畫的補牌：抽牌堆用完時先播「重新洗牌」 */
async function refillHandAnimated(slots = []) {
  const sl = slots.slice().sort((a, b) => a - b), added = [];
  while (cards.hand.length < HAND_SIZE) {
    if (cards.drawPile.length === 0) {
      if (cards.discardPile.length === 0) break;
      await playReshuffle(reshuffleDiscardIntoDraw);
    }
    const c = cards.drawPile.pop();
    insertIntoHand(c, sl); added.push(c.id);
  }
  return added;
}
function isValidOpeningHand(hand) {
  return hand.some(c => c.type === "forward") && hand.some(c => c.type === "turnLeft" || c.type === "turnRight");
}
/** 第一手：至少 1 張前進、至少 1 張左轉或右轉 */
function dealOpeningHand() {
  do {
    cards.drawPile = shuffle(buildDeck());
    cards.discardPile = [];
    cards.hand = cards.drawPile.splice(-HAND_SIZE);
  } while (LEVEL.openingGuarantee !== false && !isValidOpeningHand(cards.hand));
}
/** 丟牌（依 ids 順序進棄牌堆，最後一張成為最上面），回傳它們原本在手牌的位置 */
function discardCards(ids) {
  const set = new Set(ids);
  const slots = [];
  cards.hand.forEach((c, i) => { if (set.has(c.id)) slots.push(i); });
  ids.forEach(id => { const c = cards.hand.find(h => h.id === id); if (c) cards.discardPile.push(c); });
  cards.hand = cards.hand.filter(c => !set.has(c.id));
  return slots;
}

// ===== 牌堆動畫（可重用） =====
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// RC3.2-B4：執行速度（正常／快速）。只縮短 RUN 與等待一回合時的動畫與停頓；指令順序、洋流、風、纏繞、判定完全不變。
//   開始 RUN（或等待）時才讀取偏好，執行中切換要到下一次才生效；快速＝0.55 倍時間（仍看得到滑動，強風仍是兩段）
const RUN_SPEEDS = { normal: 1, fast: 0.55 };
const PREF_KEY = "seasaver.prefs.v1";
let speedPref = "normal", runSpeed = 1;
(function loadPrefs() {
  const t = window.__TEST_CONFIG; if (t && !t.prefs) return;   // 測試預設不讀偏好（動畫速度由 __TEST_CONFIG.speed 決定）
  try { const o = JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); if (o && RUN_SPEEDS[o.speed]) speedPref = o.speed; } catch (e) {}
})();
function setSpeedPref(v) {
  if (!RUN_SPEEDS[v]) return;
  speedPref = v;
  const t = window.__TEST_CONFIG;
  if (!t || t.prefs) { try { localStorage.setItem(PREF_KEY, JSON.stringify({ speed: v })); } catch (e) {} }
  renderSpeedMenu();
}
function renderSpeedMenu() {
  const b = document.getElementById("menu-speed"); if (!b) return;
  b.firstChild.nodeValue = `執行速度：${speedPref === "fast" ? "快速" : "正常"}`;
  b.setAttribute("aria-pressed", speedPref === "fast" ? "true" : "false");
  const sub = document.getElementById("menu-speed-sub");
  if (sub) sub.textContent = running ? "下一次 RUN 生效" : speedPref === "fast" ? "按一下改回正常速度" : "按一下改成快速執行（動作一樣，只是比較快）";
}
const animDur = ms => reduceMotion ? 0 : Math.round(ms * (running ? runSpeed : 1));
function bump(el) {
  if (!reduceMotion) el.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 240 });
}
/** 卡片縮小、往棄牌堆移動、消失。用固定定位的複製品飛，原位保留空位，不會跑版 */
function flyToDiscard(els) {
  const target = document.getElementById("discard-stack").getBoundingClientRect();
  const tx = target.left + target.width / 2, ty = target.top + target.height / 2;
  return Promise.all(els.filter(Boolean).map((el, i) => {
    const r = el.getBoundingClientRect();
    const c = el.cloneNode(true);
    c.removeAttribute("data-id"); c.removeAttribute("data-idx");
    Object.assign(c.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px",
      margin: "0", zIndex: "50", pointerEvents: "none", transform: "none", opacity: "1", animation: "none" });
    document.body.appendChild(c);
    el.style.visibility = "hidden";
    const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2);
    return c.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * .12}px,${dy * .12}px) scale(.75)`, opacity: 1, offset: .35 },
      { transform: `translate(${dx}px,${dy}px) scale(.18)`, opacity: .15 }
    ], { duration: animDur(400), delay: animDur(i * 40), easing: "ease-in", fill: "forwards" }).finished.then(() => c.remove());
  }));
}
/** 重新洗牌：棄牌堆縮小 → 換堆 → 抽牌堆重新出現，並顯示短訊息 */
async function playReshuffle(doReshuffle) {
  const ds = document.getElementById("discard-stack"), dr = document.getElementById("draw-stack");
  await ds.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.3)", opacity: 0 }], { duration: animDur(260), easing: "ease-in" }).finished;
  doReshuffle();
  renderPiles();
  const toast = document.getElementById("shuffle-toast");
  toast.hidden = false;
  clearTimeout(playReshuffle.t);
  playReshuffle.t = setTimeout(() => { toast.hidden = true; }, 1400);
  await dr.animate([{ transform: "scale(.4)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: animDur(280), easing: "ease-out" }).finished;
}
/** Level 2（階段 3）：指令卡按鈕輸入。每點一次就產生一張「程式裡的卡」（不是手牌、不會抽牌或棄牌） */
const isBtnMode = () => LEVEL.inputMode === "buttons";
const btnCards = new Map();   // 程式裡的移動卡 id → { id, type }
let btnSeq = 100000;
const findCard = id => cards.hand.find(c => c.id === id) || btnCards.get(id);

// ===== 程式編排 =====
/** 1-2～1-5：程式內容一改，尚未 RUN 的預判（含 1-5 的位置／方向草稿）就不再對應目前程式 → 清掉，讓學生重新預測。1-1 不受影響。 */
function invalidatePendingPrediction() {
  clearSimCache();
  if (LEVEL.predTrigger) pendingPrediction = null;
}
function addToProgram(id) {
  if (running || swapMode || programCardIds().includes(id)) return;   // 同一張實體牌只能用一次
  const card = findCard(id);
  if (card.type === "loop") {
    if (openLoop) { showHint("error", "不能放進迴圈", "迴圈裡不能再放另一個迴圈。請先按「結束迴圈」。"); return; }
    openLoop = { kind: "loop", id, body: [] };
    program.push(openLoop);
    if (LEVEL.loopTutorial && !loopTutorialShown) {
      // 1-4：第一次使用迴圈的一次性提示（只教操作，不給路線）
      loopTutorialShown = true;
      showHint("", "第一次使用迴圈", "迴圈可以把一段「重複的移動」執行兩次。<br>試著找找地圖上有沒有重複的路徑。<br><small>操作方式：點【迴圈 ×2】→ 放入移動卡 → 點【結束迴圈】</small>");
    } else {
      showHint("", "迴圈", "現在點的移動卡（前進、後退、左轉、右轉）會放進迴圈裡。放好後按「結束迴圈」。");
    }
  } else if (openLoop) {
    if (!MOVE_TYPES.includes(card.type)) { showHint("error", "不能放進迴圈", `「${ACTION_LABEL[card.type]}」卡不能放進迴圈。請先按「結束迴圈」，再把它放在迴圈外面。`); return; }
    openLoop.body.push({ kind: "card", id });
  } else {
    program.push({ kind: "card", id });
  }
  invalidatePendingPrediction();
  renderCards();
}
/** 常駐指令可重複加入，不消耗手牌；不能放進迴圈 */
function addCommandToProgram(type) {
  if (running || swapMode) return;
  if (openLoop) { showHint("error", "不能放進迴圈", "拾取、卸載、解纏不能放進迴圈。請先按「結束迴圈」。"); return; }
  program.push({ kind: "cmd", type });
  invalidatePendingPrediction();
  renderCards();
}
function closeLoop() {
  if (running) return;
  openLoop = null;
  showHint("", "提示", DEFAULT_HINT);
  renderCards();
}
/** path："3" 是第 4 個項目；"3.1" 是第 4 個項目（迴圈）裡的第 2 張卡 */
function removeFromProgram(path) {
  if (running) return;
  const [i, j] = String(path).split(".").map(Number);
  if (Number.isInteger(j)) program[i].body.splice(j, 1);
  else { if (program[i] === openLoop) openLoop = null; program.splice(i, 1); }
  invalidatePendingPrediction();
  renderCards();
}

// ===== Level 2（階段 3）：指令卡按鈕＋程式排列區編輯 =====
const LONG_PROGRAM = 30;     // 超過這個數量顯示一次提醒（不禁止執行），RUN 時也會加快節奏
const UNDO_LIMIT = 100;
let selIdx = null;           // 程式排列區目前選取的指令位置
// RC3.1-A3：「復原」＝退回上一步程式編輯（新增、刪除、排序、迴圈編輯、清除全部）。
// 只復原還沒執行的編輯：船、貨艙、環境、回合都不回溯；RUN 之後清掉這一輪的編輯紀錄（取代 RC3 的「找回程式」）
const undoStack = [];
const canUndo = () => !running && undoStack.length > 0;
let longNoticeShown = false; // 超過 30 個指令的提醒：每次開始本關只出現一次
let stopRequested = false;   // RUN 中按下「停止執行」
const BTN_TYPES = ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload"];
// 階段 4.2：共用編輯器的擴充指令（迴圈 ×2、解纏）。由關卡設定 LEVEL.editor = { loop, untangle } 開啟；正式關卡目前都沒有設定 → 不顯示、不能加入
const BTN_EXTRA = ["loop", "untangle"];
const editorHas = f => !!(LEVEL.editor && LEVEL.editor[f]);
const btnAllowed = t => BTN_TYPES.includes(t) || (BTN_EXTRA.includes(t) && editorHas(t));
const LOOP_MIN_UNITS = 1;   // RC3-B：整個迴圈只佔外部 1 個單位（裡面的指令不佔外部額度）
const LOOP_MAX_INNER = 5;   // RC3-B：迴圈裡最多 5 個前進／後退／左轉／右轉（第 6 個不能放）
// 階段 4.3B：合格迴圈的條件與不算的原因（學生看得到的文字）
const LOOP_RULE_TEXT = "有效迴圈（額外挑戰）：迴圈裡至少放 1 個移動指令（只放 1 個前進或後退也可以），兩次都順利執行（沒有被擋住），每一次都要真的移動（只轉向不算），而且小船要移動到新的位置。";
const LOOP_NOT_VALID = {
  blocked: "小船在迴圈中遇到障礙，試著調整路線吧！",
  still: "小船兩輪都要真的移動到新位置（只轉向或繞回原地都不算），試試不同的移動方式！",
};
const hasEmptyLoop = () => program.some(it => it.kind === "loop" && !it.body.length);
/** 程式的複本（迴圈連同內容一起複製），復原紀錄不會被之後的編輯改到 */
const cloneProgram = list => list.map(it => it.kind === "loop" ? { ...it, body: it.body.slice() } : it);
/** 選取位置：數字＝主程式第幾個（迴圈整塊）；"i.j"＝第 i 個迴圈裡的第 j 個 */
const selPath = () => selIdx == null ? null : typeof selIdx === "number" ? { i: selIdx, j: null } : (([a, b]) => ({ i: +a, j: +b }))(String(selIdx).split("."));
function selExists() {
  const p = selPath(); if (!p) return false;
  const it = program[p.i]; if (!it) return false;
  return p.j == null || (it.kind === "loop" && p.j >= 0 && p.j < it.body.length);
}
const BTN_IMG = { forward: "forward", backward: "backward", turnLeft: "turn_left", turnRight: "turn_right", pickup: "pickup", unload: "unload", loop: "loop_x2", untangle: "untangle" };   // 階段 3.4d-4：Level 1、3 也共用同一組官方卡圖（多了迴圈 ×2、解纏）
const cardImg = type => type === "unload" ? "assets/rc3/cards/SEA_SAVER_unload_RC3.2.webp" : `assets/cards/SEA_SAVER_${BTN_IMG[type]}_poster_button.webp`;   // RC3-D：新版卸載圖（左橙垃圾、右綠回收；分類邏輯不變）
const itemType = it => it.kind === "cmd" ? it.type : findCard(it.id).type;
const itemText = it => it.kind === "cmd" ? CMD_LABEL[it.type] : ACTION_LABEL[findCard(it.id).type];
function pushUndo() { undoStack.push({ program: cloneProgram(program), sel: selIdx, open: openLoop ? program.indexOf(openLoop) : -1 }); if (undoStack.length > UNDO_LIMIT) undoStack.shift(); }
/** Level 2（階段 3.1）：每回合最多幾張指令（Level 1、3 沒有上限） */
const cmdLimit = () => isBtnMode() && LEVEL.cmdLimit ? LEVEL.cmdLimit : Infinity;
/** 階段 4.5B-6：指令上限的說明（以「指令單位」計算；有迴圈的關卡說明迴圈怎麼算） */
const LOOP_UNIT_NOTE = "整個迴圈只算 1 個單位：裡面最多放 5 個前進、後退、左轉、右轉，都不另外計算；「結束迴圈」也不算。";
function limitText() {
  return `這回合最多 ${cmdLimit()} 個指令單位。可以先 RUN，或刪掉一個指令再加入。${editorHas("loop") ? LOOP_UNIT_NOTE : ""}`;
}
/** 外部指令單位（RC3-B）：外層每個指令 1；每個迴圈（完整或編輯中）1，裡面 1～5 個指令不佔外部單位；失敗的指令也佔額度。
 *  UI、編輯、復原、RUN、預判與統計都用這一個函式 */
const cardCount = list => list.length;
/** 展開後實際會執行的動作數（迴圈 ×2 展開；另外統計，不是額度） */
const expandedCount = list => list.reduce((n, it) => n + (it.kind === "loop" ? LOOP_TIMES * it.body.length : 1), 0);
const programFull = () => cardCount(program) >= cmdLimit();
let fullHintAt = 0;
/** 已滿時再點指令卡：不加入、不改順序、不清除選取；只顯示不打斷操作的提示，並讓排列區輕輕晃一下 */
function refuseFullCard() {
  showHint("", `本回合指令 ${cmdLimit()}/${cmdLimit()} 已滿`, limitText());
  const box = document.querySelector("section.prog");
  if (box && !reduceMotion) { box.classList.remove("cap-shake"); void box.offsetWidth; box.classList.add("cap-shake"); }
  // 提示也直接顯示在程式排列區裡（下方提示區可能在畫面外）；幾秒後自動消失，不需要關閉
  const note = document.getElementById("cap-note");
  note.textContent = limitText(); note.hidden = false;
  clearTimeout(refuseFullCard.t); refuseFullCard.t = setTimeout(() => { note.hidden = true; }, 3500);
  fullHintAt = Date.now();
  tutEmit("limitHit", { limit: cmdLimit() });
}
/** 階段 4.2：編輯器的簡短原因（不加入時顯示；和「已滿」提示同一個位置，幾秒後自動收起） */
function editorNote(title, msg) {
  showHint("", title, msg);
  const box = document.querySelector("section.prog");
  if (box && !reduceMotion) { box.classList.remove("cap-shake"); void box.offsetWidth; box.classList.add("cap-shake"); }
  const note = document.getElementById("cap-note");
  note.textContent = msg; note.hidden = false;
  clearTimeout(refuseFullCard.t); refuseFullCard.t = setTimeout(() => { note.hidden = true; }, 3500);
}
/** 結束迴圈（空的迴圈不能結束：請放入指令或刪除）；打開已結束的迴圈繼續加入 */
function setLoopOpen(i, open) {
  if (running || !isBtnMode()) return;
  if (!open) {
    if (!openLoop) return;
    if (!openLoop.body.length) { editorNote("迴圈還是空的", "迴圈裡還沒有指令。請放入至少 1 個移動指令，或選取迴圈後按「刪除」。"); return; }
    const one = openLoop.body.length === 1, closed = openLoop;
    pushUndo();
    openLoop = null;
    tutEmit("loopClose", { size: closed.body.length, moves: closed.body.length });
    showHint("", "迴圈已結束", one ? "迴圈結束了：這 1 個指令會執行 2 次。後面加入的指令會放在迴圈外面。" : "迴圈結束了。後面加入的指令會放在迴圈外面。");
  } else {
    const it = program[i]; if (!it || it.kind !== "loop") return;
    pushUndo();
    openLoop = it; selIdx = null;
    tutEmit("loopOpen", { index: i, reopen: true });
    showHint("", "繼續編輯迴圈", "點移動指令會放進這個迴圈，放好後按「結束迴圈」。");
  }
  clearSimCache(); renderCards();
}
function makeBtnItem(type) {
  if (type === "pickup" || type === "unload" || type === "untangle") return { kind: "cmd", type };
  const id = btnSeq++; btnCards.set(id, { id, type });
  return { kind: "card", id };
}
/** 點指令卡：加到程式最後（可重複點選） */
function addButtonCard(type) {
  if (running || !isBtnMode() || !btnAllowed(type)) return;
  if (openLoop && !program.includes(openLoop)) openLoop = null;
  const lim = cmdLimit(), used = cardCount(program);
  if (type === "loop") {   // 階段 4.2：開新迴圈（A2：標頭佔 1 個單位）
    if (openLoop) { editorNote("不能放進迴圈", "迴圈裡不能再放另一個迴圈。請先按「結束迴圈」。"); return; }
    if (lim - used < LOOP_MIN_UNITS) { refuseFullCard(); return; }
    pushUndo();
    const id = btnSeq++; btnCards.set(id, { id, type: "loop" });
    openLoop = { kind: "loop", id, body: [] };
    program.push(openLoop);
    selIdx = null; invalidatePendingPrediction();
    tutEmit("loopOpen", { index: program.length - 1, reopen: false });
    // 1-4：第一次使用迴圈的一次性提示（沿用原文字）。階段 4.5B-3：教學層啟用時由迴圈教學負責，避免新舊提示同時出現
    if (LEVEL.loopTutorial && !loopTutorialShown && !(window.SeaTutorial && window.SeaTutorial.handlesLoopTutorial())) {
      loopTutorialShown = true;
      showHint("", "第一次使用迴圈", `迴圈會把裡面的 1～5 個移動指令<b>做兩次</b>，整個迴圈只算 <b>1 個單位</b>。<br><small>操作：點【迴圈 ×2】→ 放入移動卡 → 點【結束迴圈】。想先試試看，可以按任務欄的「🎓 練習」。</small>`);
    } else showHint("", "迴圈 ×2", "迴圈開好了。接著點 1～5 個移動指令（前進、後退、左轉、右轉）放進迴圈，放好後按「結束迴圈」。<br><small>整個迴圈只算 1 個單位。</small>");
    renderCards();
    return;
  }
  if (openLoop) {   // 迴圈開著：移動指令放進迴圈（不佔外部單位，所以外層滿了也可以放）；其他指令不能放
    if (!MOVE_TYPES.includes(type)) { editorNote("不能放進迴圈", `「${CMD_LABEL[type] || ACTION_LABEL[type]}」不能放進迴圈，迴圈裡只能放前進、後退、左轉、右轉。請先按「結束迴圈」。`); return; }
    if (openLoop.body.length >= LOOP_MAX_INNER) { editorNote("迴圈裡已經有 5 個指令", `迴圈裡最多放 ${LOOP_MAX_INNER} 個指令。請按「結束迴圈」，或刪掉一個再放。`); tutEmit("loopInnerFull", { max: LOOP_MAX_INNER }); return; }
    pushUndo();
    openLoop.body.push(makeBtnItem(type));
    selIdx = null; invalidatePendingPrediction(); renderCards();
    return;
  }
  if (used + 1 > lim) { refuseFullCard(); return; }   // 外層指令的入口都經過這裡
  pushUndo();
  program.push(makeBtnItem(type));
  selIdx = null;
  invalidatePendingPrediction();   // 階段 4.3A：程式一改，尚未送出的預判清掉（Level 2 沒有預判：等同 clearSimCache）
  if (program.length > LONG_PROGRAM && !longNoticeShown) {   // 非阻擋式提醒：只顯示一次，不禁止執行
    longNoticeShown = true;
    showHint("", "程式變長了", `目前已經有 ${program.length} 個指令。指令很多時，可以想想有沒有更短的路線；需要的話仍然可以直接 RUN。<br><small>RUN 時會自動加快每一步，也可以按「停止執行」提早結束。</small>`);
  }
  renderCards();
  const tr = document.getElementById("program"); tr.scrollTop = tr.scrollHeight;   // 只捲動指令區，不捲動整頁
}
function editProgram(op) {
  if (running || !isBtnMode()) return;
  if (op === "undo") {   // RC3.1-A3：退回上一步程式編輯
    if (!canUndo()) return;
    const beforeN = program.length, u = undoStack.pop();
    program = cloneProgram(u.program);
    openLoop = u.open >= 0 && program[u.open] && program[u.open].kind === "loop" ? program[u.open] : null;
    selIdx = u.sel;
    if (!selExists()) selIdx = null;
    tutEmit("undo", { before: beforeN, after: program.length });
  } else if (op === "clear") {
    if (!program.length) return;
    pushUndo(); program = []; selIdx = null; openLoop = null;
  } else {
    if (!selExists()) return;
    const { i, j } = selPath();
    if (j == null) {   // 主程式的一個項目（迴圈整塊一起移動、刪除）
      const k = op === "up" ? i - 1 : op === "down" ? i + 1 : null;
      if (op === "del") { pushUndo(); if (program[i] === openLoop) openLoop = null; program.splice(i, 1); selIdx = program.length ? Math.min(i, program.length - 1) : null; }
      else { if (k < 0 || k >= program.length) return; pushUndo(); [program[i], program[k]] = [program[k], program[i]]; selIdx = k; }
    } else {           // 迴圈裡的指令：只在迴圈裡移動或刪除
      const body = program[i].body, k = op === "up" ? j - 1 : op === "down" ? j + 1 : null;
      if (op === "del") { pushUndo(); body.splice(j, 1); selIdx = body.length ? `${i}.${Math.min(j, body.length - 1)}` : i; }
      else { if (k < 0 || k >= body.length) return; pushUndo(); [body[j], body[k]] = [body[k], body[j]]; selIdx = `${i}.${k}`; }
    }
  }
  invalidatePendingPrediction();   // 階段 4.3A：改程式（含復原、清除）→ 清掉尚未送出的預判
  renderCards();
  keepSelVisible();
  if (op !== "undo") tutEmit("programEdit", { op, items: program.length });   // RC3.2-A2：學生在修改程式（刪除、排序、清除）→ 這時介紹「復原」最有用
}
function selectSlot(i) {
  if (running) return;
  if (typeof i === "string" && !i.includes(".")) i = Number(i);   // "3" → 3；"3.1" 保持字串（迴圈裡的第 2 個）
  selIdx = selIdx === i ? null : i;
  renderProgram(); renderControls();
}
/** 選取的指令保持在指令區可見範圍（只捲動指令區） */
function keepSelVisible() {
  const tr = document.getElementById("program"), el = selIdx != null ? tr.querySelector(`[data-path="${selIdx}"]`) : null;
  if (!el) return;
  const top = el.offsetTop - tr.offsetTop, bottom = top + el.offsetHeight;
  if (top < tr.scrollTop) tr.scrollTop = top - 8; else if (bottom > tr.scrollTop + tr.clientHeight) tr.scrollTop = bottom - tr.clientHeight + 8;
}
function scrollActiveSlot() {
  const tr = document.getElementById("program"), el = tr.querySelector(".bslot.active");
  if (!el) return;
  const top = el.offsetTop - tr.offsetTop, bottom = top + el.offsetHeight;
  if (top < tr.scrollTop || bottom > tr.scrollTop + tr.clientHeight) tr.scrollTop = Math.max(0, top - 12);
}
/** RC3.1-A2：程式排列區高度跟著指令數量長高（不在區內捲動、不裁切）。
 *  優先排成一行：放不下時先把指令卡稍微縮小（最小 48px 寬，仍好點），還是放不下才換行（換行時選總高度最矮的大小，最小仍是 48px）；迴圈裡面也一樣 */
const TRACK_FIT = [[58, 10], [54, 8], [51, 6], [48, 5]], TRACK_WRAP = [54, 8];   // [卡片寬, 間距]
function fitTrack() {
  const tr = document.getElementById("program");
  if (!tr || !isBtnMode()) return;
  const set = ([w, g]) => { tr.style.setProperty("--bw", w + "px"); tr.style.setProperty("--bgap", g + "px"); };
  const kids = [...tr.children];
  if (!kids.length || !tr.offsetWidth) { set(TRACK_FIT[0]); return; }
  const rowOk = list => list.every(k => k.offsetTop === list[0].offsetTop);
  const oneRow = () => rowOk(kids) && kids.every(k => !k.classList.contains("bloop") || rowOk([...k.children].filter(c => !c.classList.contains("loop-pass"))));
  for (const f of TRACK_FIT) { set(f); if (oneRow()) return; }
  // 一行放不下：選換行後最矮的大小（同樣高度時用大的卡片），RUN 盡量留在畫面內
  let best = null;
  for (const f of [TRACK_WRAP, ...TRACK_FIT.slice(2)]) { set(f); const h = tr.scrollHeight; if (!best || h < best.h - 4) best = { f, h }; }
  set(best.f);
}
(function watchTrackWidth() {
  const tr = document.getElementById("program");
  if (!tr || typeof ResizeObserver !== "function") return;
  let w = 0, raf = 0;
  new ResizeObserver(es => { const nw = Math.round(es[0].contentRect.width); if (nw === w) return; w = nw; cancelAnimationFrame(raf); raf = requestAnimationFrame(fitTrack); }).observe(tr.parentElement);
})();
/** 程式排列區（按鈕模式）：正式卡牌圖片縮小版＋順序編號；點一下選取 */
function renderProgramBtn(marks = {}, reasons = {}, loopPass = {}) {
  const dis = running ? "disabled" : "";
  const tr = document.getElementById("program");
  if (openLoop && !program.includes(openLoop)) openLoop = null;
  const slot = (it, key, label, cls = "") => {
    const m = marks[key] || "", r = reasons[key];
    const badge = m === "warn" ? `<span class="badge" aria-hidden="true">!</span>` : m === "failed" ? `<span class="badge" aria-hidden="true">✕</span>` : "";
    const sel = String(selIdx) === key && !running ? " sel" : "";
    return `<button type="button" class="bslot${cls} ${m}${sel}" data-path="${key}" ${dis} aria-pressed="${!!sel}" aria-label="第 ${label} 個：${itemText(it)}${r ? `（${r}）` : ""}"${r ? ` title="${r}"` : ""}><span class="bno">${label}</span>${badge}<img src="${cardImg(itemType(it))}" alt="" draggable="false"></button>`;
  };
  const html = program.map((it, i) => {
    if (it.kind !== "loop") return slot(it, String(i), i + 1);
    // 階段 4.2：迴圈區塊＝標頭（1 個單位）＋裡面的指令（各 1 個單位）＋結束迴圈按鈕（不佔單位）
    const open = it === openLoop && !running;
    const inner = it.body.map((b, j) => slot(b, `${i}.${j}`, `${i + 1}-${j + 1}`, " inloop")).join("");
    const hole = open && it.body.length < LOOP_MAX_INNER ? `<div class="bslot next inloop" aria-hidden="true"><span class="bno">${i + 1}-${it.body.length + 1}</span></div>` : "";
    const empty = !it.body.length && !open ? `<span class="loop-empty">迴圈是空的</span>` : "";
    const pass = running && loopPass[i] ? `<span class="loop-pass">第 ${loopPass[i]}/${LOOP_TIMES} 次</span>` : "";
    const act = running || (!open && it.body.length >= LOOP_MAX_INNER) ? "" : open ? `<button type="button" class="loop-act" data-loopact="close">結束迴圈</button>`
      : `<button type="button" class="loop-act add" data-loopact="open" data-loop="${i}" aria-label="在第 ${i + 1} 個迴圈裡繼續加入指令" title="在迴圈裡繼續加入指令">＋</button>`;
    const m = marks[i] || "";
    return `<div class="bloop${open ? " open" : ""}${m ? ` ${m}` : ""}" role="group" aria-label="第 ${i + 1} 個：迴圈 ×${LOOP_TIMES}，裡面有 ${it.body.length} 個指令${open ? "（編輯中）" : ""}">${slot(it, String(i), i + 1, " loophead")}${inner}${hole}${empty}${pass}${act}</div>`;
  }).join("") + (running || programFull() || openLoop ? "" : `<div class="bslot next" aria-hidden="true"><span class="bno">${program.length + 1}</span></div>`);   // 已滿或迴圈編輯中時不顯示外面的下一格
  tr.innerHTML = html;
  tr.classList.toggle("has-loop", program.some(it => it.kind === "loop"));
  fitTrack();
  const pc = document.getElementById("prog-count"), lim = cmdLimit(), n = cardCount(program);
  if (n < lim || running) { const note = document.getElementById("cap-note"); if (note) note.hidden = true; }   // 不再是滿的就收起「已滿」提示
  if (lim === Infinity) { pc.textContent = program.length ? `${program.length} 個指令` : "點指令卡加入"; pc.classList.remove("full"); }
  else if (editorHas("loop")) {   // 階段 4.2：有迴圈的關卡顯示剩餘單位與迴圈編輯的下一步
    const left = lim - n, ol = openLoop && !running ? openLoop.body.length : null;
    const guide = ol == null ? "" : ol === 0 ? "｜迴圈：放入 1～5 個移動指令" : ol < LOOP_MAX_INNER ? `｜迴圈裡 ${ol}/${LOOP_MAX_INNER}` : `｜迴圈裡 ${LOOP_MAX_INNER}/${LOOP_MAX_INNER}：請按「結束迴圈」`;
    pc.textContent = (n >= lim ? `本回合 ${lim}/${lim} 已滿` : `本回合 ${n}/${lim}・剩 ${left}`) + guide;
    pc.classList.toggle("full", n >= lim);
  }
  else { pc.textContent = n >= lim ? `本回合指令 ${lim}/${lim} 已滿` : `本回合指令 ${n}/${lim}`; pc.classList.toggle("full", n >= lim); }
}
/** 按鈕模式的按鈕狀態 */
/** 階段 4.2：迴圈、解纏按鈕只在關卡設定開啟時才放進畫面（沒有設定的關卡完全沒有這兩個按鈕，也不會下載圖片） */
function syncExtraButtons() {
  const spots = { untangle: document.querySelector("#btn-cards .bc-work"), loop: document.getElementById("bc-flow") };
  for (const t of BTN_EXTRA) {
    const cur = document.querySelector(`#btn-cards [data-btn="${t}"]`);
    if (editorHas(t) && !cur) spots[t].insertAdjacentHTML("beforeend", `<button type="button" class="bcard" data-btn="${t}"><img src="${cardImg(t)}" alt="${CMD_LABEL[t] || ACTION_LABEL[t]}" width="400" height="460" draggable="false"></button>`);
    else if (!editorHas(t) && cur) cur.remove();
  }
}
function renderBtnControls() {
  const busy = running;
  if (openLoop && !program.includes(openLoop)) openLoop = null;
  syncExtraButtons();
  document.querySelectorAll("#btn-cards .bcard").forEach(b => {
    b.disabled = busy;
    const t = b.dataset.btn;
    b.classList.toggle("not-in-loop", !!openLoop && !MOVE_TYPES.includes(t));   // 迴圈編輯中：不能放進迴圈的指令變淡（仍可點，會說明原因）
  });
  document.getElementById("btn-cards").classList.toggle("ext", BTN_EXTRA.some(editorHas));
  document.getElementById("btn-cards").classList.toggle("ext2", BTN_EXTRA.every(editorHas));   // 迴圈＋解纏都有：作業區 4 張
  const has = selExists(), p = has ? selPath() : null;
  const len = p && p.j != null ? program[p.i].body.length : program.length, at = p ? (p.j != null ? p.j : p.i) : -1;
  document.getElementById("pt-up").disabled = busy || !has || at === 0;
  document.getElementById("pt-down").disabled = busy || !has || at === len - 1;
  document.getElementById("loop-lock").hidden = busy || !hasEmptyLoop();
  document.getElementById("pt-del").disabled = busy || !has;
  const rb = document.getElementById("pt-undo");
  rb.disabled = busy || !canUndo();
  rb.title = undoStack.length ? "退回上一步程式編輯（小船、貨艙不會改變）" : "還沒有可以復原的編輯";
  document.getElementById("pt-clear").disabled = busy || !program.length;
  document.getElementById("btn-wait").disabled = busy;
  document.getElementById("btn-wait").hidden = !LEVEL.current;   // 階段 4.3A：Level 1 沒有環境變化，不顯示「等待一回合」
}
// ===== Level 2：等待一回合（程式保留、不執行；只有洋流推動，算 1 回合） =====
const waitDlg = document.getElementById("wait-dlg");
/** 階段 4.4A：會在回合結束推動的環境（Level 2：洋流；Level 3：洋流和風） */
const envMovers = () => (LEVEL.wind || LEVEL.weatherSeq) ? "洋流和風" : "洋流";
function openWaitDialog() {
  if (running || !isBtnMode() || !LEVEL.current) return;
  if (LEVEL.wind || LEVEL.weatherSeq) document.getElementById("wait-desc").innerHTML = `目前的程式會保留，不會執行。<br>這一回合只有${envMovers()}會推動小船和海廢，算 1 回合。`;
  waitDlg.hidden = false;
  document.getElementById("wait-cancel").focus();
}
function closeWaitDialog() { waitDlg.hidden = true; document.getElementById("btn-wait").focus(); }
async function waitOneTurn() {
  waitDlg.hidden = true;
  if (running || !isBtnMode()) return;
  running = true;
  runSpeed = RUN_SPEEDS[speedPref] || 1;   // RC3.2-B4：等待一回合的環境動畫也用同一個速度
  { const nb = document.getElementById("mission-next"); if (nb) nb.disabled = true; }   // Stage 4.5C-2：環境更新中不能切換關卡（和 RUN 相同）
  state.turns++; state.waitCount++;
  renderTurns(); renderControls(); renderProgram();
  clearSimCache();
  showHint("", "🌊 等待一回合", LEVEL.wind || LEVEL.weatherSeq ? `這回合不執行程式。小船和海廢正在受到${envMovers()}影響漂移…` : "這回合不執行程式。海廢和小船正在受到洋流影響漂移…");
  const eot = await playEndOfTurn();
  const notes = [...eot.current, ...eot.ship, ...eot.wind];
  records.runHistory.unshift({ wait: true, turn: state.turns, notes, freePlay: state.freePlay });
  records.runHistory = records.runHistory.slice(0, HISTORY_LIMIT);
  renderHistory();
  showHint("ok", "本回合結束（等待）", `小船在 ${cellName(state.ship.x, state.ship.y)}，${DIR_LABEL[state.ship.dir]}。<br><small>🌊 ${envMovers()}已更新。程式已保留，沒有執行${program.length ? `（${program.length} 個指令）` : ""}。</small>` + notes.map(t => `<br><small>${t}</small>`).join("") + nextForecastNote());
  await sleep(TURN_END_HOLD);
  running = false;
  clearSimCache();
  lastTurnWasWait = true;   // RC3.1-C16：先標記，下面重畫時不再顯示上一次 RUN 的預判結果
  renderBoard();   // 洋流預報換到下一回合
  renderCards(); renderMissionStatus(); renderPrediction();
  tutEmit("waitEnd", { turn: state.turns });
}
// ===== RC2-B：學習回饋（只根據這次 RUN 實際發生的事件；每種回饋在同一關只說一次，避免一直重複） =====
let lastTurnWasWait = false;
/** RC2-C：航海搭檔的一句話（放在結果欄，不彈窗、不打斷操作） */
const captainSay = (text, pose) => `<span class="cap-say"><img src="assets/stage5/captain/${pose || "cheer"}.webp" alt="" width="256" height="256" onerror="this.remove()"><span>${text}</span></span>`;
const feedbackShown = new Set();
const feedbackEver = new Set();   // RC3.2-C2：整個網頁只說一次的（例如第一次救起海廢）
// RC3.2-C2：女船長的情境回饋——每次 RUN 最多一句，放在 RUN 結果裡（不開新視窗、不必按「知道了」、動畫結束後才出現）；
//   依真的發生的事選一句；同一類在同一關只說一次
function learningFeedback(fb, loops, steps) {
  const say = (key, text, pose) => { if (feedbackShown.has(key)) return null; feedbackShown.add(key); return { text, pose }; };
  const hadIssue = steps.some(st => st.status === "warn" || st.status === "fatal");
  if (fb.pickAfterUntangle) return say("untangle-pick", "🪢 解纏後接著拾取，就能避免再次被纏住。", "cheer");
  if (fb.cluster) return say("cluster", "🫧 這次一次拾取了聚集的海廢！", "cheer");
  // 1-1 的第一次拾取由新手教學卡「撿到了！」（介紹貨艙）負責，這裡不重複
  if (fb.pick && !feedbackEver.has("first-pick")) { feedbackEver.add("first-pick"); if (LEVEL.id !== "1-1" && recordsProgress()) { feedbackShown.add("first-pick"); return { text: "太棒了！我們成功救援第一個海廢了！", pose: "cheer" }; } }
  if (fb.afterWait && fb.pick) return say("wait-pick", "你發現了嗎？有時候洋流也能成為我們的幫手！", "observe");
  if (loops.some(l => l.valid)) return say("loop", "🔁 你找到可以重複執行的動作了！", "cheer");
  if (hadIssue) return say("issue", "沒關係！觀察一下小船的位置，試試不同的方法吧。", "think");
  return null;
}
/** 依關卡的輸入方式安排版面：Level 2 把程式排列區與提示移到右側操作欄；其他關卡放回原位 */
const SPLIT_LAYOUT_ALL = true;   // 階段 3.4b：false 時 Level 1、3 回到原本版面（classic）
function isSplitLayout() { return document.body.dataset.layout === "split"; }
function applyInputLayout() {
  const btn = isBtnMode();
  document.body.dataset.input = btn ? "buttons" : "cards";
  // 階段 3.4a：版面（split／classic）和輸入方式（buttons／cards）分開設定
  // 階段 3.4b：Level 1、2、3 都使用 split 版面（Level 1、3 仍是抽牌輸入）；classic 分支保留，方便退回
  const split = SPLIT_LAYOUT_ALL || btn;
  document.body.dataset.layout = split ? "split" : "classic";
  const $ = id => document.getElementById(id);
  const prog = document.querySelector("section.prog"), hint = $("hint"), mission = document.querySelector(".b-mission");
  const cargo = document.querySelector(".b-cargo"), legend = document.querySelector(".mapcard .legend, #legend-fold .legend"), cont = $("btn-continue");
  if (split) {
    // 階段 3.2 split 版面（3.4b 起三個等級共用）：左＝任務與預報、地圖、地圖下方資訊列（貨艙＋收合的圖例）；右＝指令卡、程式排列區、操作列、執行結果
    $("prog-side-slot").after(prog); $("hint-side-slot").after(hint);
    document.querySelector(".main-col").prepend(mission);
    $("map-bar").hidden = false; $("map-bar").prepend(cargo); $("legend-fold").appendChild(legend);
    document.querySelector("section.prog .actions").appendChild(cont);   // 「繼續執行」在操作列（等待一回合的位置）
    document.querySelector(".mapcard").after($("guide"));   // 階段 3.4b：海廢分類情報（1-4、1-5）放在地圖下方，不擠壓右欄的操作區
    document.querySelector(".hand-head").appendChild(document.querySelector(".hand-actions"));   // 階段 3.4c：換牌／取消換牌放在手牌標題列（抽牌堆旁），省下一整列
    document.querySelector(".b-hand").appendChild(document.querySelector(".b-cmd"));   // 階段 3.4c：常駐指令（拾取、卸載、解纏）併進手牌框，按鈕與文字不變
  } else {
    $("prog-home").after(prog); $("hint-home").after(hint);
    $("mission-home").after(mission); $("cargo-home").after(cargo); $("legend-home").after(legend); $("map-bar").hidden = true;
    $("continue-home").after(cont); $("guide-home").after($("guide")); $("hand-actions-home").after(document.querySelector(".hand-actions")); $("cmd-home").after(document.querySelector(".b-cmd"));
  }
  document.getElementById("stat-swaps-label").textContent = btn ? "等待次數" : "換牌次數";
  document.getElementById("stat-swaps").parentElement.hidden = btn && !LEVEL.current;   // 階段 4.3A：Level 1 按鈕模式沒有換牌也沒有等待
  hint.setAttribute("data-empty", "按 RUN 後，這裡會顯示本回合的結果。");   // Level 2：結果欄固定顯示，空白時的說明
  document.body.classList.remove("l2-paused");
}
function resetBtnEditor() {
  btnCards.clear(); undoStack.length = 0; selIdx = null; longNoticeShown = false; stopRequested = false;
  if (isBtnMode()) openLoop = null;
  if (isBtnMode()) { cards.hand = []; cards.drawPile = []; cards.discardPile = []; }   // Level 2 不使用抽牌、補牌、換牌
}

// ===== RUN =====
/** 條件不成立時暫停 RUN，等學生按「繼續執行」（RUN 仍在進行中，所以程式、手牌、換牌、RUN 都維持鎖定） */
let continueResolver = null;
function waitForContinue() {
  return new Promise(resolve => {
    const btn = document.getElementById("btn-continue");
    btn.hidden = false;
    tutEmit("runPause", {});
    continueResolver = () => { btn.hidden = true; continueResolver = null; document.body.classList.remove("l2-paused"); tutEmit("runResume", {}); resolve(); };
    if (isSplitLayout()) {
      // split 版面（3.4b 起三個等級）：「繼續執行」在操作列，原因在下方固定高度的結果欄。兩者都看得到就不捲動；看不到時只平順捲到剛好看得到
      document.body.classList.add("l2-paused");
      const a = btn.getBoundingClientRect(), h = hintBox.getBoundingClientRect();
      const top = Math.min(a.top, h.top), bottom = Math.max(a.bottom, h.bottom);
      if (top < 0) window.scrollBy({ top: top - 12, behavior: reduceMotion ? "auto" : "smooth" });
      else if (bottom > innerHeight) window.scrollBy({ top: Math.min(bottom - innerHeight + 12, Math.max(0, top - 12)), behavior: reduceMotion ? "auto" : "smooth" });
    } else {
      const r = btn.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) btn.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    }
    btn.focus({ preventScroll: true });
  });
}
function wasteBlockedText(type) {
  return `移動失敗：${type === "backward" ? "後方" : "前方"}有海廢，請從右側作業區進行拾取。`;
}
/** RUN 是否可用：只看遊戲條件，不看教師模式或開發工具 */
/** Level 2：第一次預判還沒完成時，RUN 旁顯示原因，預判卡輕輕亮著提醒往下看 */
function firstPredictionLocked() {
  return false;   // RC3-B：第一次預判鎖取消（RUN／等待永遠不因預判被鎖住）
  // eslint-disable-next-line no-unreachable
  if (!LEVEL.predLockFirst || running || swapMode || records.predictions.length > 0 || !programCardIds().length) return false;
  const p = currentPrediction();
  return !!(p && p.answer === null);
}
function updateRunLock() {
  const locked = firstPredictionLocked();
  document.getElementById("run-lock").hidden = !locked;
  document.getElementById("pred-card").classList.toggle("lock-glow", locked);
}
function canRun() {
  if (isBtnMode()) return !running && program.length > 0 && cardCount(program) <= cmdLimit() && !hasEmptyLoop() && !firstPredictionLocked();   // Level 2：1～5 張就能 RUN（不需要先預判）；階段 4.2：有空迴圈不能 RUN
  if (running || swapMode || programCardIds().length === 0) return false;
  // Level 2：第一次預判必須作答或略過才能 RUN（之後不限制）
  return true;   // RC3-B：不因預判鎖 RUN
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function runProgram() {
  if (!canRun()) return;
  const perfT0 = performance.now();
  running = true;
  // 本次 RUN 若有預測題，鎖定學生的回答（沒回答也照常執行）。
  // 階段 4.4B：必須在回合數 +1 之前取得——Level 3 的題目由 simulateTurn() 依「state.turns + 1＝這回合」的天氣選出；
  //   先 +1 會改用下一回合的風重選目標，換成一題未作答的新題，學生已提交的答案就被記成「未作答」。
  const pred = currentPrediction();
  runPrediction = pred;   // 執行中固定這一題（見 currentPrediction）
  state.turns++;   // 按下 RUN 就算 1 回合（中途重大錯誤或條件不成立也一樣）
  renderTurns();
  renderPrediction();
  { const nb = document.getElementById("mission-next"); if (nb) nb.disabled = true; }   // RUN 中不能切換關卡
  tutEmit("runStart", { turn: state.turns, hasPrediction: !!pred });
  openLoop = null;   // RUN 時自動結束迴圈編輯
  const submitted = program.slice();
  // Level 2：大量指令時自動加快每一步的節奏（30 個以上逐步縮短，最快 1/4），避免一次 RUN 等太久
  runSpeed = RUN_SPEEDS[speedPref] || 1;   // RC3.2-B4：這次 RUN 的速度（執行中不再改變）
  const pace = (isBtnMode() && submitted.length > LONG_PROGRAM ? Math.max(.25, LONG_PROGRAM / submitted.length) : 1) * runSpeed;
  const ms = v => v * pace;
  let stopAt = null;   // 學生按「停止執行」後，從這個項目起不再執行
  stopRequested = false;
  const marks = {}, reasons = {}, loopPass = {};
  const steps = [];
  let firstUnloadZone = null;
  let firstFullCargo = null;   // 1-3 預測用：這次 RUN 中貨艙第一次變滿時的內容
  let loopEndCell = null;      // 1-4 預測用：這次 RUN 第一個迴圈結束（或停止）時船的位置
  let loopEndIncomplete = false;
  const runNotes = [];         // Level 2 一次性提示
  const loopNotes = [];        // 階段 4.3B：本次 RUN 不算有效迴圈的原因
  const loopResults = [];      // 階段 4.5B-3：本次 RUN 每個迴圈的引擎判定（只轉交給教學層讀取，不影響遊戲）
  const fb = { pick: 0, cluster: false, untangled: false, pickAfterUntangle: false, afterWait: lastTurnWasWait };   // RC2-B：學習回饋只依實際事件
  lastTurnWasWait = false;
  let shipBeforeEnv = null;   // RC3-C：回合結束環境作用前的小船位置
  let predMid = null;   // RC3-D：洋流後、風前的位置（標示「洋流後」）
  let predFrom = pred && pred.targetId != null && pred.targetId !== "ship" ? (w => w ? cellName(w[0], w[1]) : null)(state.bottles.find(w => w.id === pred.targetId)) : null;
  renderControls();
  if (isBtnMode()) { const b = document.getElementById("btn-stop"); b.hidden = false; b.disabled = false; b.textContent = "⏹ 停止執行"; }
  // Level 2：主要提示區不再每一步換字，整段 RUN 只顯示「執行程式中…」（每一步結果仍在程式高亮與執行紀錄裡）
  const calmHints = !!LEVEL.current;
  const runningHint = () => showHint("", "執行程式中…", "小船正在依照程式執行。");
  if (calmHints) runningHint();
  let fatal = null;
  const R = () => renderProgram(marks, reasons, loopPass);
  const posNow = () => ({ pos: cellName(state.ship.x, state.ship.y), dir: state.ship.dir });
  const itemLabel = it => it.kind === "cmd" ? CMD_LABEL[it.type] : ACTION_LABEL[findCard(it.id).type];
  const moveLabel = (type, pass) => pass ? `${ACTION_LABEL[type]}（迴圈第 ${pass} 次）` : ACTION_LABEL[type];
  /** 暫停並等學生按「繼續執行」 */
  async function pause() { await waitForContinue(); if (calmHints) runningHint(); }
  /**
   * 條件不成立的提示。Level 2（LEVEL.warnPauseOnce）：每次 RUN 只有第一次暫停說明，
   * 之後只在程式列標記狀態並寫進執行紀錄，不再中斷。Level 1、3：每次都暫停（原本的行為）。
   */
  let warnPaused = false;
  async function warnStop(title, html) {
    if (LEVEL.warnPauseOnce && warnPaused) { await sleep(ms(STEP_MS.after)); return; }
    warnPaused = true;
    showHint("error", isBtnMode() ? `暫停中・${title}` : title, html + (isBtnMode() ? `<br><small>按「繼續執行」讀取下一個指令，或按「停止執行」結束這一回合${LEVEL.current ? `（${envMovers()}仍會作用一次）` : ""}。</small>` : "") + (LEVEL.warnPauseOnce ? "<br><small>這次 RUN 之後再遇到條件不成立，只會標記在程式列，不會再暫停。</small>" : ""));
    await pause();
  }
  /** 重大錯誤後：後面還沒執行的項目全部標成未執行 */
  function skipAfter(i) {
    for (let k = i + 1; k < submitted.length; k++) {
      marks[k] = "skipped";
      const it = submitted[k];
      if (it.kind === "loop") it.body.forEach((_, j) => { marks[`${k}.${j}`] = "skipped"; });
      steps.push({ n: k + 1, label: itemLabel(it), status: "skipped", reason: "沒有執行（RUN 已停止）" });
    }
  }
  let cmdBefore = null;   // 常駐指令執行前，右側格子與貨艙的狀態（寫進執行紀錄）
  // 規則都在 js/engine.js 的 executeProgram；這裡只負責畫面：高亮、動畫、提示、暫停與執行紀錄
  const handlers = {
    async before(e) {
      marks[e.key] = "active"; R();
      if (isBtnMode()) scrollActiveSlot();
      await sleep(ms(STEP_MS.highlight));
      if (e.item && e.item.kind === "cmd") {
        const cell = getRightSideCell(state.ship);
        cmdBefore = { cell, content: describeCell(cell.x, cell.y), cargo: state.cargo.length };
      }
    },
    async move(e) {
      const { key, n, type, res } = e, label = moveLabel(type, e.pass);
      if (e.status === "fatal") {
        fatal = res;
        const why = res.error === "REEF" ? `${type === "backward" ? "後方" : "前方"} ${cellName(res.target.x, res.target.y)} 是礁石` : "會開出地圖";
        marks[key] = "failed"; reasons[key] = res.error === "REEF" ? "撞礁" : "出界";
        tutEmit("stepIssue", { step: n, type, code: res.error === "REEF" ? "REEF" : "OUT", fatal: true });   // 階段 4.5B-7：只通知教學層（錯誤後的思考引導）
        steps.push({ n, label, status: "fatal", reason: `${res.error === "REEF" ? "撞到礁石了" : "開出地圖了"}：${why}，船留在原位，RUN 停止。`, ...posNow() });
        R();
        showHint("error", res.error === "REEF" ? "撞到礁石了！" : "差點開出地圖！", `第 ${n} 步「${label}」：` + errorText(res).replace("這次測試停止。按「重設」再試一次。", "後面的指令沒有執行。"));   // RC3-C：學生看到的是具體事件（底層仍是重大錯誤）
        return;
      }
      if (e.status === "warn" && e.code === "REEF") {   // Level 2：礁石是障礙物 → 停在原格，RUN 繼續
        const side = type === "backward" ? "後方" : "前方";
        steps.push({ n, label, status: "warn", reason: `${side} ${cellName(res.target.x, res.target.y)} 是礁石，小船無法${type === "backward" ? "後退" : "前進"}，留在 ${cellName(state.ship.x, state.ship.y)}。`, ...posNow() });
        marks[key] = "warn"; reasons[key] = "前方有礁石"; R();
        tutEmit("stepIssue", { step: n, type, code: "REEF", fatal: false });
        await warnStop("條件不成立", `第 ${n} 步「${label}」：${side}有礁石，小船無法${type === "backward" ? "後退" : "前進"}。試試看其他方向！<br><small>小船留在原格，後面的指令會繼續執行。</small>`);
        return;
      }
      if (e.status === "warn" && e.code === "OUT") {   // Level 2：出界 → 條件不成立
        steps.push({ n, label, status: "warn", reason: "會開出地圖，小船留在原格。", ...posNow() });
        marks[key] = "warn"; reasons[key] = "出界"; R();
        tutEmit("stepIssue", { step: n, type, code: "OUT", fatal: false });
        await warnStop("條件不成立", `第 ${n} 步「${label}」無法執行。<br>再往${type === "backward" ? "後" : "前"}走會開出地圖，小船留在原格，繼續讀取下一個指令。`);
        return;
      }
      if (e.status === "warn" && e.code === "ZONE") {
        // RC2-A：處理區不能開進去，小船停在旁邊，用右側作業格卸載
        steps.push({ n, label, status: "warn", reason: "處理區不能開進去，小船留在原格。", ...posNow() });
        marks[key] = "warn"; reasons[key] = "前方是處理區"; R();
        tutEmit("stepIssue", { step: n, type, code: "ZONE", fatal: false });
        await warnStop("條件不成立", `第 ${n} 步「${label}」無法執行。<br>${type === "backward" ? "後方" : "前方"}是處理區，小船不能開進去。<br>請停在處理區旁邊，讓處理區在小船右側，再用「卸載」。`);
        return;
      }
      if (e.status === "warn") {
        steps.push({ n, label, status: "warn", reason: wasteBlockedText(type), ...posNow() });
        marks[key] = "warn"; reasons[key] = "前方有海廢"; R();
        tutEmit("stepIssue", { step: n, type, code: "WASTE", fatal: false });
        await warnStop("條件不成立", `第 ${n} 步「${label}」無法執行。<br>${type === "backward" ? "後方" : "前方"}有海廢，小船不能直接開進去。<br>請從右側作業區進行拾取。`);
        return;
      }
      const shipFrom = shipRect();
      renderBoard();
      slideShipFrom(shipFrom, ms(320));   // RC3.1-D17：指令移動也看得到從原格滑到新格（不再瞬間出現在新格）
      steps.push({ n, label, status: "ok", ...posNow() });
      if (!calmHints) showHint("ok", "執行中", `第 ${n} 步：${label} → ${cellName(state.ship.x, state.ship.y)}，${DIR_LABEL[state.ship.dir]}`);
      await sleep(ms(STEP_MS.after));
      marks[key] = "done"; R();
    },
    async cmd(e) {
      const { key, n, type, r } = e, i = Number(key), { cell, content, cargo } = cmdBefore;
      if (r.ok && r.cluster && LEVEL.current && !lv2.tips.clusterPickup) { lv2.tips.clusterPickup = true; runNotes.push("📦 一次「拾取」會把整個聚集一起撿進貨艙，不會只撿一部分。"); }
      if (r.ok && type === "pickup") firstPickupTutorialDone = true;   // 第一次拾取成功 → 教學提示結束
      highlightCell = isInsideMap(cell.x, cell.y) ? cell : null;
      // RC2-D：解纏成功：纏繞標記先鬆開淡出，再顯示解開的海廢與短暫的「解開了！」（位置就是小船右側那一格）
      const cellEl = () => isInsideMap(cell.x, cell.y) ? document.querySelector(`#board .cell[aria-label="${cellName(cell.x, cell.y)}"]`) : null;
      if (r.ok && type === "untangle" && cellEl()) { cellEl().classList.add("untangling"); await sleep(ms(380)); }
      renderBoard(); renderCargo();
      if (r.ok && type === "untangle" && cellEl()) {
        const c = cellEl(); c.classList.add("untangled-pop");
        // 提示放在地圖外層（之後重畫地圖也不會被清掉），位置對齊這一格的上方
        const stage = document.getElementById("board-stage"), sr = stage.getBoundingClientRect(), cr = c.getBoundingClientRect();
        const t = document.createElement("span"); t.className = "untangle-tip"; t.textContent = "🪢 解開了！";
        t.style.left = `${cr.left - sr.left + cr.width / 2}px`; t.style.top = `${cr.top - sr.top}px`;
        stage.appendChild(t);
        setTimeout(() => { t.remove(); const c2 = cellEl(); if (c2) c2.classList.remove("untangled-pop"); }, 1600);
      }
      steps.push({ n, label: CMD_LABEL[type], status: r.ok ? "ok" : "warn", reason: r.msg,
        ...posNow(),
        right: { cell: isInsideMap(cell.x, cell.y) ? cellName(cell.x, cell.y) : "地圖外", content },
        cargo: `${cargo}→${state.cargo.length}` });
      if (r.ok) {
        if (type !== "pickup") renderMissionProgress();   // Stage 4.5C-1：卸載、解纏一完成，任務進度就更新（不用等 RUN 結束）
        tutEmit(`${type}Ok`, { step: n, cluster: !!r.cluster });   // pickupOk / unloadOk / untangleOk（動作已完成、狀態已更新）
        if (type === "pickup") { fb.pick++; if (r.cluster) fb.cluster = true; if (fb.untangled) fb.pickAfterUntangle = true; }
        if (type === "untangle") fb.untangled = true;
        if (calmHints) runNotes.push(`✔ ${CMD_LABEL[type]}：${r.msg}`);   // Level 2：成功結果留到本回合結束一起顯示
        else showHint("ok", `${CMD_LABEL[type]}成功`, `第 ${n} 步：${r.msg}`);
        await sleep(ms(STEP_MS.after + 150));
      } else {
        // 條件不成立：標記這一步，暫停到學生按「繼續執行」
        marks[i] = "warn"; reasons[i] = r.msg;
        R();
        tutEmit("stepIssue", { step: n, type, code: r.code || null, fatal: false });   // 階段 4.5B-7：引擎的失敗種類（PICKUP_*／UNLOAD_*／UNTANGLE_*）
        await warnStop("條件不成立", `第 ${n} 步「${CMD_LABEL[type]}」無法執行。<br>${r.msg}`);
      }
      highlightCell = null; renderBoard();
      marks[i] = r.ok ? "done" : "warn";
      R();
    },
    async loopPass(e) {
      loopPass[e.i] = e.pass;
      submitted[e.i].body.forEach((_, j) => { if (marks[`${e.i}.${j}`] === "done") marks[`${e.i}.${j}`] = ""; });
    },
    async loopEnd(e) {
      const { i, n, item } = e;
      loopResults.push({ result: e.result || null, valid: !!e.valid, notValid: e.notValid || null });
      if (e.result === "empty") {
        marks[i] = "warn"; reasons[i] = "迴圈是空的"; R();
        steps.push({ n, label: ACTION_LABEL.loop, status: "warn", reason: "迴圈裡沒有移動卡，沒有重複任何動作。", ...posNow() });
        await warnStop("條件不成立", `第 ${n} 步「${ACTION_LABEL.loop}」無法執行。<br>迴圈裡沒有任何移動卡。`);
      } else if (e.result === "fatal") {
        for (let k = e.fatalAt + 1; k < item.body.length; k++) marks[`${i}.${k}`] = "skipped";
        marks[i] = "failed";
      } else if (e.result === "partial") {
        marks[i] = "warn"; reasons[i] = "迴圈未完整成功"; R();
        steps.push({ n, label: ACTION_LABEL.loop, status: "warn", reason: `迴圈沒有完整成功：重複時有 ${e.warns} 步條件不成立。後面的指令會繼續讀取。`, ...posNow() });
      } else if (LEVEL.bonusLoop && !e.valid) {   // 階段 4.3B：執行完成，但不算有效迴圈（不暫停、不算錯誤，只標示原因）
        const why = LOOP_NOT_VALID[e.notValid];
        marks[i] = "nq"; reasons[i] = "不算有效迴圈"; loopNotes.push(why); R();
        steps.push({ n, label: ACTION_LABEL.loop, status: "ok", reason: `迴圈裡的 ${item.body.length} 個移動指令重複執行了 ${LOOP_TIMES} 次，但不算有效迴圈：${why}`, ...posNow() });
      } else {
        marks[i] = "done"; R();
        steps.push({ n, label: ACTION_LABEL.loop, status: "ok", reason: `迴圈裡的 ${item.body.length} 個移動指令重複執行了 ${LOOP_TIMES} 次。`, ...posNow() });
      }
    },
    async stopped(e) { skipAfter(e.i); R(); },
  };
  const exec = executeProgram(submitted, id => findCard(id).type);
  let next = exec.next();
  while (!next.done) {
    // Level 2：按下「停止執行」→ 在下一個指令開始前停下，後面的指令標成未執行（回合照常結束、洋流照常更新）
    if (stopRequested && next.value.ev === "before" && !String(next.value.key).includes(".")) { stopAt = Number(next.value.key); exec.return(); break; }
    await handlers[next.value.ev](next.value); next = exec.next();
  }
  if (stopAt != null) {
    for (let k = stopAt; k < submitted.length; k++) { marks[k] = "skipped"; steps.push({ n: k + 1, label: itemLabel(submitted[k]), status: "skipped", reason: "沒有執行（按下停止執行）" }); }
    R(); runNotes.push(`⏹ 已停止剩下的指令。本回合仍然結束${LEVEL.current ? `，${envMovers()}照常作用一次` : ""}。（第 ${stopAt + 1} 個以後的 ${submitted.length - stopAt} 個指令沒有執行）`);
  } else ({ firstUnloadZone, firstFullCargo, loopEndCell, loopEndIncomplete } = next.value);
  stopRequested = false; document.getElementById("btn-stop").hidden = true;
  // Level 2：回合結束 → 洋流更新（重大錯誤停止也一樣）→ 再比較預判、判定任務
  let fatalHtml = null, predShipBlocked = false;
  if (LEVEL.current) {
    if (fatal) { fatalHtml = document.getElementById("hint-msg").innerHTML; await sleep(900); }   // 先讓學生看清楚重大錯誤
    showHint("", "🌊 洋流更新", LEVEL.shipDrift ? "程式執行完了，小船和海廢正在受到洋流影響漂移…" : "程式執行完了，海廢正在受到洋流影響漂移…");
    shipBeforeEnv = [state.ship.x, state.ship.y];
    const eot = await playEndOfTurn({
      beforeCurrent: () => { if (pred && pred.targetId === "ship") predFrom = cellName(state.ship.x, state.ship.y); },   // 小船預判：比較「洋流前（程式跑完）」與「洋流後」
      beforeWind: () => { predMid = pred && pred.targetId != null ? (pred.targetId === "ship" ? cellName(state.ship.x, state.ship.y) : (w => w ? cellName(w[0], w[1]) : null)(state.bottles.find(w => w.id === pred.targetId))) : null; showHint("", "💨 風影響", LEVEL.shipDrift ? "洋流更新完成，現在依本回合風向與風力移動小船和海廢…" : "洋流更新完成，現在依本回合風向與風力移動海廢…"); },
    });
    runNotes.push(...eot.current, ...eot.ship, ...eot.wind);
    predShipBlocked = eot.shipEvent === "reef";   // 小船預判：這回合洋流受礁石阻擋
  }
  // 寫入正式紀錄（開發工具不會走到這裡）
  const predShip = !!(pred && pred.targetId === "ship");
  const targetNow = pred && pred.targetId != null && !predShip ? state.bottles.find(w => w.id === pred.targetId) : null;
  const actual = LEVEL.prediction === "wasteAfter" ? (predShip ? cellName(state.ship.x, state.ship.y) : targetNow ? cellName(targetNow[0], targetNow[1]) : "picked")
    : LEVEL.prediction === "firstZone" ? (firstUnloadZone || "none")
    : LEVEL.prediction === "firstFull" ? (firstFullCargo || "none")
    : LEVEL.prediction === "loopEnd" ? (loopEndCell || "none")
    : LEVEL.prediction === "endPose" ? `${cellName(state.ship.x, state.ship.y)}:${state.ship.dir}`
    : state.ship.dir;
  const no = ++records.runCount;
  runPrediction = undefined;   // 本回合預判已寫入紀錄，之後的畫面更新改看下一題
  let prediction = null;
  if (pred) {
    const answered = predType().isAnswer ? predType().isAnswer(pred.answer) : predType().options.includes(pred.answer);
    prediction = { no, kind: LEVEL.prediction, style: LEVEL.predTrigger ? "compare" : "classic",
      loopIncomplete: LEVEL.prediction === "loopEnd" && loopEndIncomplete,
      ...(LEVEL.prediction === "wasteAfter" ? { style: "current", targetId: pred.targetId, targetLabel: pred.targetLabel, from: predFrom, mid: predMid, fatal: !!fatal, shipBlocked: predShip ? predShipBlocked : undefined } : {}),
      status: answered ? "answered" : pred.answer === "skip" ? "skipped" : "unanswered",
      fog: !!environmentForTurn(state.turns).fog,
      turn: state.turns,   // Stage 4.5C-1：額外挑戰的達成回合（和 completedStats.turns 同一個計數）
      predicted: answered ? pred.answer : null, actual, match: answered ? pred.answer === actual : null };
    records.predictions.push(prediction);
    tutEmit("predResult", { no: prediction.no, status: prediction.status, match: prediction.match, fog: !!prediction.fog, kind: prediction.kind });
    if (pred.tutor != null) lv2.tutorPos = pred.tutor + 1;   // 教學型預判往下一個
    pendingPrediction = null;
  }
  predOptIn = false;   // RC2-B：主動開啟的預判只對這一次 RUN 有效
  // 任務判定：整次 RUN 跑完（或因重大錯誤停止）後才判定；中途達成不會提前停止
  const isFreePlayRun = state.freePlay;
  const bDef = bonusDef();
  if (bDef && bDef.kind === "loop" && loopResults.some(l => l.valid)) records.loopHits.push({ turn: state.turns, no });   // RC2-B
  if (LEVEL.bonusUntangle && state.untangles > 0 && !records.untangleHits.length) records.untangleHits.push({ turn: state.turns, no });   // RC3-B
  const justDoneDefs = bonusDefs().filter(d => d.kind === "loop" ? records.loopHits.length === 1 && records.loopHits[0].no === no
    : d.kind === "untangle" ? records.untangleHits.length === 1 && records.untangleHits[0].no === no
    : !!(prediction && d.test(prediction) && records.predictions.filter(d.test).length === 1));   // 這次 RUN 第一次達成的額外挑戰
  const bonusJustDone = justDoneDefs.length > 0;
  let justCompleted = false;
  if (!state.completed && isLevelGoalMet()) {
    state.completed = true; state.completedAtRun = no; state.completedWithFatal = !!fatal;
    state.completedStats = { turns: state.turns, swaps: isBtnMode() ? state.waitCount : state.swapCount, execs: state.execCount,   // 正式成績：只記第一次完成的那一刻
      ...(LEVEL.reefBlock ? level2Stats() : {}) };
    justCompleted = true;
    recordCompletedSession();   // 已完成場次的摘要（正式成績＋額外挑戰）
  }
  records.runHistory.unshift({ no, prediction, actual, fatal: !!fatal, steps, freePlay: isFreePlayRun, completed: justCompleted });
  records.runHistory = records.runHistory.slice(0, HISTORY_LIMIT);
  renderHistory();
  // Level 2：洋流動畫結束 → 「本回合結束」至少停留約 1.2 秒，才恢復一般操作
  const turnEndAt = Date.now();
  if (LEVEL.current) {
    const notes = runNotes.map(n => `<br><small>${n}</small>`).join("");
    // RC3-C：「指令停了，但洋流和風仍會推動船」只在小船真的被推動時才說；沒有被推動就照實說
    const drifted = shipBeforeEnv && (shipBeforeEnv[0] !== state.ship.x || shipBeforeEnv[1] !== state.ship.y);
    if (fatal) showHint("error", "本回合結束", `${fatalHtml}<br><small>${drifted ? (hasWeather() ? "🌊💨 指令停了，但洋流和風仍然把小船推到了 " : "🌊 指令停了，但洋流仍然把小船推到了 ") + cellName(state.ship.x, state.ship.y) + "。" : (hasWeather() ? "🌊💨 回合結束：洋流和風照常更新；小船這次沒有被推動。" : "🌊 回合結束：洋流照常更新；小船這次沒有被推動。")}</small>${notes}`);   // Stage 4.5C-2（D-3）
    else showHint("ok", "本回合結束", `小船停在 ${cellName(state.ship.x, state.ship.y)}，${DIR_LABEL[state.ship.dir]}。<br><small>${LEVEL.wind || LEVEL.weatherSeq ? "🌊 洋流與 💨 風已依序更新。" : "🌊 洋流已更新。"}</small>${notes}${nextForecastNote()}`);
    if (fatal) appendHintNote(nextForecastNote(true));
  }
  // 有錯誤時多停一下，讓學生看清楚標記
  await sleep(steps.some(st => st.status !== "ok") ? 1400 : 600);
  let added = [];
  if (isBtnMode()) {   // 沒有手牌與棄牌堆：程式清空，這一輪的編輯紀錄也清掉（RC3.1：復原只退回還沒執行的編輯）
    undoStack.length = 0;
    program = []; selIdx = null; renderProgram();
  } else {
  // 本次提交的手牌（含未執行到的）全部飛進棄牌堆；常駐指令不進棄牌堆
  const usedIds = programCardIds(submitted);
  usedIds.forEach(id => { const h = document.querySelector(`#hand [data-id="${id}"]`); if (h) h.style.visibility = "hidden"; });
  document.querySelectorAll("#program [data-cmdslot]").forEach(el => { el.style.visibility = "hidden"; });
  await flyToDiscard(usedIds.map(id => document.querySelector(`#program [data-cid="${id}"]`)));
  const slots = discardCards(usedIds);
  program = [];   // 新的編輯區：舊的錯誤標記一起清掉，紀錄留在歷史面板
  renderProgram(); renderPiles(); bump(document.getElementById("pile-discard"));
  added = await refillHandAnimated(slots);
  }
  if (LEVEL.current) await sleep(Math.max(0, TURN_END_HOLD - (Date.now() - turnEndAt)));   // 本回合結束至少停留 TURN_END_HOLD
  running = false;
  // 階段 4.3B：有「必須使用迴圈」的關卡，迴圈執行了卻不算時，在結果裡說明原因（標題不變）
  const loopNote = loopNotes.length && LEVEL.bonusLoop && !state.loopsValid ? `<br><small>🔁 迴圈執行了 2 次，但還不算有效迴圈：${loopNotes[0]}</small>` : "";
  if (!fatal && !LEVEL.current) showHint("ok", "RUN 完成", `小船停在 ${cellName(state.ship.x, state.ship.y)}，${DIR_LABEL[state.ship.dir]}。${isBtnMode() ? "程式已清空，請從小船現在的位置排下一段程式。" : "已補回手牌。"}${loopNote}`);
  // Stage 4.5C-1：海廢數量已經足夠、但主要任務還差迴圈或解纏時，清楚列出還差什麼（額外挑戰不列在這裡）
  if (!fatal && !state.completed && deliveriesDone()) {
    const miss = missingMainTasks().map(i => i.key);
    const need = [miss.includes("loop") ? "成功使用 1 次迴圈" : "", miss.includes("untangle") ? "成功解纏 1 次" : ""].filter(Boolean);
    const msg = `海廢已經卸載足夠了，還需要${need.join("，並")}才能完成任務。`;
    if (need.length && LEVEL.current) appendHintNote(`🧭 還差一步：${msg}`);   // 有洋流的關卡：保留本回合的環境結果，只補一行
    else if (need.length) showHint("", "還差一步", `${msg}${miss.includes("loop") ? `<br><small>${LOOP_RULE_TEXT}</small>${loopNote}` : ""}`);   // 這次迴圈不算的原因也保留
  }
  if (fatal && loopNote) document.getElementById("hint-msg").insertAdjacentHTML("beforeend", loopNote);   // 迴圈不算、之後又發生重大錯誤：在重大錯誤說明後面補上迴圈原因
  clearSimCache();   // RUN 完成：船、海廢、貨艙、程式都換了
  try {
    renderCards(added);   // 有 predTrigger 的關卡（1-2～1-5、2-1）這裡已經會 renderPrediction()＋renderBoard()
    if (!LEVEL.predTrigger) {   // 1-1 沒有 predTrigger，維持原本另外更新
      renderPrediction();
      renderBoard();   // 清掉上一題預測在地圖上的標記
    }
    if (prediction && prediction.style === "current") flashPath(prediction.from, prediction.actual, prediction.mid);
    renderMissionStatus();
  } finally {
    // 完成任務時，所有畫面更新之後一定打開結算視窗（就算前面的畫面更新出錯也一樣）
    // Stage 4.5C-1：第一次答對額外挑戰時在結果欄補一行（不換掉本回合結果）
    const fbLine = learningFeedback(fb, loopResults, steps);
    if (fbLine) appendHintNote(captainSay(fbLine.text, fbLine.pose));
    if (bonusJustDone) { justDoneDefs.forEach(d => { appendHintNote(`⭐ 額外挑戰完成：${d.label}（第 ${state.turns} 回合）！`); if (recordsProgress() && window.SeaProgress) SeaProgress.recordBonus(LEVEL.id + (d.kind === "untangle" ? ":untangle" : ""), d.label, state.turns); }); if (!justCompleted) updateSessionBonus(); }
    if (justCompleted) openSettlement();
    else if (isFreePlayRun) appendHintNote("🧹 繼續清理紀錄：不會改變正式通關成績。");   // 不換掉本回合結果（洋流、風、預判說明都保留）
    tutEmit("runEnd", { no, turn: state.turns, fatal: !!fatal, completed: justCompleted, statuses: steps.map(st => st.status), loopsValid: !!state.loopsValid, loops: loopResults });
    if (justCompleted) tutEmit("levelComplete", { id: LEVEL.id });
    perfMark("一次完整 RUN（含動畫）", perfT0);
    if (perfOn()) { console.log(`[效能] 第 ${records.runCount} 次 RUN 後`); perfReport(); }
  }
}

// ===== 任務結算 =====
const settleDlg = document.getElementById("settle-dlg");
function openSettlement() {
  const student = recordsProgress();
  if (student) completedLevelIds.add(LEVEL.id);   // RC3-A2：教師模式的通關不算進學生進度（也不會因為直接玩 3-5 得到 15/15）
  const newlyUnlocked = unlockNextLevel(LEVEL.id);
  renderLevelMap();
  if (newlyUnlocked && window.SeaSound) setTimeout(() => SeaSound.sfx("unlock"), 900);   // Stage 5.1：在「任務完成」音效之後
  const unlockEl = document.getElementById("settle-unlock");
  unlockEl.hidden = !newlyUnlocked;
  unlockEl.textContent = newlyUnlocked ? `🔓 新關卡解鎖：${LEVELS[newlyUnlocked].name}` : "";
  document.getElementById("settle-msg").textContent = state.completedWithFatal
    ? "任務完成，但本次 RUN 發生重大執行錯誤。"
    : LEVEL.completeText;
  document.getElementById("settle-title").textContent = `${LEVEL.name} 任務完成`;
  const st = state.completedStats || { turns: state.turns, swaps: isBtnMode() ? state.waitCount : state.swapCount, execs: state.execCount };
  // RC3-A2：保存首次完成與最佳紀錄（回合＝RUN＋等待；較差的成績不覆寫最佳）
  const saved = student && window.SeaProgress ? SeaProgress.recordCompletion(LEVEL.id, { turns: st.turns, runs: st.turns - (st.swaps || 0), waits: st.swaps || 0, units: st.units || 0, actions: st.execs || 0 }) : null;
  // RC2-E：統計定義寫清楚——「完成回合」＝RUN 次數＋等待次數（兩者都算 1 回合）
  document.getElementById("settle-run").textContent = isBtnMode() && LEVEL.current
    ? `在第 ${state.completedAtRun} 次 RUN 完成（共 ${st.turns} 回合＝RUN ${st.turns - st.swaps} 次＋等待 ${st.swaps} 次）`
    : `在第 ${state.completedAtRun} 次 RUN 完成（共 ${st.turns} 回合）`;
  // RC3.2-C3：船長的冒險筆記——只根據這次真的發生的事（迴圈算數、預判和結果一致、用過等待、解開纏繞）；
  //   沒有足以判斷的紀錄就只有一般的完成句。不評分、不推測想法，也不改正式成績與額外挑戰紀錄
  const notesEl = document.getElementById("settle-notes");
  if (notesEl) {
    const notes = adventureNotes(st);
    notesEl.innerHTML = `<b>📓 船長的冒險筆記</b><ul>${notes.map(t => `<li>${t}</li>`).join("")}</ul>`;
    notesEl.hidden = false;
  }
  const bestEl = document.getElementById("settle-best");
  if (bestEl) {
    bestEl.hidden = !saved;
    if (saved) bestEl.textContent = !saved.prev ? "📒 已記錄：第一次完成這個任務站！"
      : saved.improved ? `🎉 新紀錄！從 ${saved.prev.turns} 回合進步到 ${saved.best.turns} 回合。`
      : `📒 本關最佳紀錄：${saved.best.turns} 回合（這次 ${st.turns} 回合，最佳紀錄保留）。`;
  }
  // RC2-E：女船長的一句肯定（依實際情況選一句，不評分）
  const cheers = state.completedWithFatal ? ["完成了！下次先在心裡走一遍，就能避開那一步。"]
    : st.swaps > 0 ? ["你懂得等待時機，讓海廢自己靠過來，很聰明！", "觀察預報再出手，做得好！"]
    : ["做得好！你的指令讓海洋更乾淨了！", "太棒了，又完成一個任務站！", "漂亮的航行！繼續加油！"];
  document.getElementById("settle-cheer").textContent = cheers[(state.completedAtRun || 0) % cheers.length];
  const capImg = document.getElementById("settle-captain"); if (capImg) capImg.src = "assets/stage5/captain/cheer.webp";
  document.getElementById("stat-turns").textContent = st.turns;
  document.getElementById("stat-swaps").textContent = st.swaps;
  document.getElementById("stat-execs").textContent = st.execs;
  // Level 2：教師紀錄與引導（不出現在 Level 1、3）
  const l2 = document.getElementById("settle-l2");
  l2.hidden = !LEVEL.reefBlock;
  if (LEVEL.reefBlock) {
    const k = st.runs != null ? st : level2Stats();
    const tips = [];
    if (k.reefHits) tips.push(`小船撞到礁石 ${k.reefHits} 次。下次排程式前，先看看前方有沒有礁石，試試看其他方向！`);
    if (k.currentReefBlocks) tips.push(`洋流被礁石擋住 ${k.currentReefBlocks} 次。看「下一回合」預報，想想小船停在哪裡會被洋流帶到更好的位置。`);
    if (k.loopsIncomplete) tips.push(`有 ${k.loopsIncomplete} 個迴圈沒有完整成功。迴圈會重複 2 次，第 2 次的路線也要先想好喔！`);
    l2.innerHTML = `<b>航行紀錄</b>：RUN ${k.runs} 次・等待 ${k.waits || 0} 次・條件不成立 ${k.warnCount} 次・主動撞礁 ${k.reefHits} 次・洋流受礁石阻擋 ${k.currentReefBlocks} 次・迴圈 完整成功 ${k.loopsUsed}／未完整 ${k.loopsIncomplete}`
      + (tips.length ? `<br>${tips.join("<br>")}` : "<br>這次沒有撞礁，也沒有被礁石擋住，路線規劃得很好！");
  }
  // Stage 4.5C-1：額外挑戰（只有 Level 3）。正式通關成績仍是上面 completedStats 的數字
  const bonusEl = document.getElementById("settle-bonus"), bs = bonusDefs().map(d => bonusRecord(d));
  bonusEl.hidden = !bs.length;
  if (bs.length) bonusEl.innerHTML = bs.map(b => b.done
    ? `⭐ 額外挑戰：${b.def.label}——<b>已完成</b>（第 ${b.turn} 回合）`
    : `⭐ 額外挑戰：${b.def.label}——尚未完成。`).join("<br>")
    + (bs.some(b => !b.done) ? `<br><small>額外挑戰不影響通關；選「繼續清理」還可以繼續挑戰。</small>` : "");
  // 按鈕：繼續清理＋進入下一關（主要）、返回關卡選擇（次要）。最後一關：繼續清理＋結束任務（返回關卡選擇）
  const next = nextLevelId();
  const nextBtn = document.getElementById("settle-next"), lvBtn = document.getElementById("settle-levels");
  nextBtn.hidden = !next;
  nextBtn.textContent = "進入下一關";   // 下一關的名稱在上方「新關卡解鎖」已經寫出
  lvBtn.textContent = next ? "返回關卡選擇" : "結束任務（返回關卡選擇）";
  lvBtn.className = next ? "dlg-link" : "dlg-ok";
  // Stage 5.0：等級徽章（該 Level 五關全部完成時頒發；只顯示，不新增解鎖條件或評分）與最終任務慶祝
  const tier = Math.floor(LEVEL_ORDER.indexOf(LEVEL.id) / 5) + 1, area = SEA_AREAS[tier - 1];
  const badgeEl = document.getElementById("settle-badge");
  const badgeNow = student && !!area && areaComplete(tier) && !badgeShown.has(tier);   // 第一次五關全部完成時頒發一次（RC3：重新整理後也不重複）
  badgeEl.hidden = !badgeNow;
  const thinkEl = document.getElementById("settle-think");   // RC3.2-A2：學習回顧放在最後（徽章本身放在最上面）
  if (thinkEl) { thinkEl.hidden = !badgeNow; thinkEl.textContent = badgeNow ? `💭 ${area.think}` : ""; }
  if (badgeNow) {
    badgeShown.add(tier);
    if (window.SeaProgress) SeaProgress.recordBadge(tier);
    if (window.SeaSound) setTimeout(() => SeaSound.sfx("prediction"), 1500);   // RC3-A：海域完成多一層亮音（在完成、解鎖音效之後；音量仍受音效設定控制）
    badgeEl.innerHTML = `<img src="assets/stage5/badges/${area.badge}.webp" alt="" width="96" height="96" onerror="this.remove()"><div><b>🏅 獲得「${area.badgeName}」！</b><br><small>${area.title} ${area.name} 五個任務站全部完成・海洋能力護照：${area.skills}</small></div>`;
  }
  // RC2-E：Level 完成：較大的歡呼女船長＋徽章＋往下一個海域的一句話
  settleDlg.classList.toggle("is-level-done", badgeNow);
  if (badgeNow) {
    const nextArea = SEA_AREAS[tier];
    document.getElementById("settle-cheer").textContent = nextArea
      ? `恭喜完成 ${area.title} ${area.name}！下一站：${nextArea.name}，新的挑戰在等你！`
      : `恭喜完成 ${area.title} ${area.name}！`;
  }
  // RC2-E：最終結局只在 15 關全部完成時出現（不是單純完成 3-5）
  const allDone = LEVEL_ORDER.every(id => completedLevelIds.has(id));
  const finale = student && allDone && !endingShown;
  startConfetti(finale || badgeNow ? 26 : 14);   // RC3.1-D18：每次通關都有低密度、持續循環的彩花；離開結算畫面才停止
  settleDlg.classList.toggle("is-finale", finale);
  if (finale) document.getElementById("settle-title").textContent = "🌊 SEA SAVER 最終任務完成！";
  settleDlg.hidden = false;
  document.getElementById("settle-free").focus();   // 預設停在「繼續清理」：誤按 Enter 也不會離開本關
  if (finale) { endingShown = true; if (window.SeaProgress) SeaProgress.recordEnding(); setTimeout(showEnding, 1200); }
}
function adventureNotes(st) {
  const notes = ["你透過安排小船的行動，完成了海洋清理任務。"];
  if (state.loopsValid > 0) notes.push("你找到重複的動作，並運用迴圈整理程式。");
  if (records.predictions.some(p => p.match === true)) notes.push("你的預判結果和實際發生的情況一致。");
  if (isBtnMode() && (st.swaps || state.waitCount) > 0) notes.push("你嘗試利用等待，為下一回合做準備。");
  if (state.untangles > 0) notes.push("你先處理海廢纏繞的問題，再繼續救援任務。");
  return notes;
}
// ===== RC3.1-D18：通關彩花（低密度、持續循環、不攔截點擊；結算畫面關閉時清掉） =====
const CONF_COLORS = ["#ffc83d", "#00aeef", "#ff8a00", "#2ecc71", "#73e0ff"];
function startConfetti(n) {
  const conf = document.getElementById("settle-confetti"); if (!conf) return;
  if (reduceMotion) { conf.hidden = true; conf.innerHTML = ""; return; }
  conf.innerHTML = Array.from({ length: n }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--d:-${((i * 1.37) % 7).toFixed(2)}s;--t:${(6 + (i % 5) * .7).toFixed(1)}s;--s:${(.7 + (i % 3) * .2).toFixed(1)};--c:${CONF_COLORS[i % 5]}"></i>`).join("");
  conf.hidden = false;
}
function stopConfetti() { const conf = document.getElementById("settle-confetti"); if (conf) { conf.hidden = true; conf.innerHTML = ""; } }
if (typeof MutationObserver === "function") new MutationObserver(() => { if (settleDlg.hidden) stopConfetti(); }).observe(settleDlg, { attributes: true, attributeFilter: ["hidden"] });
// ===== RC2-E：最終冒險結局（15 關全部完成時一次） =====
let endingShown = !!(window.SeaProgress && SeaProgress.data.ending);   // RC3-A2：已看過結局，重新整理後不再重播
function showEnding() {
  let d = document.getElementById("ending-dlg");
  if (!d) {
    d = document.createElement("div"); d.className = "dlg-back ending-back"; d.id = "ending-dlg"; d.hidden = true;
    d.innerHTML = `<div class="confetti ending-confetti" aria-hidden="true">${Array.from({ length: 44 }, (_, i) => `<i style="--x:${(i * 23) % 100}%;--d:${(i % 9) * .2}s;--c:${["#ffc83d", "#00aeef", "#ff8a00", "#2ecc71", "#73e0ff"][i % 5]}"></i>`).join("")}</div>
      <div class="dlg ending" role="dialog" aria-modal="true" aria-labelledby="ending-title">
        <div class="ending-rays" aria-hidden="true"></div>
        <img class="ending-captain" src="assets/stage5/captain/cheer.webp" alt="開心的女船長" width="256" height="256" onerror="this.remove()">
        <p class="ending-count">15／15 任務完成</p>
        <h2 id="ending-title">謝謝你，海洋守護者！</h2>
        <div class="ending-badges">${SEA_AREAS.map(a => `<figure><img src="assets/stage5/badges/${a.badge}.webp" alt="${a.badgeName}" width="192" height="192" onerror="this.remove()"><figcaption>${a.badgeName}</figcaption></figure>`).join("")}</div>
        <p class="ending-msg">在這趟旅程中，你練習了觀察、規劃與修正，也發現解決問題不只有一種方法。</p>
        <p class="ending-motto">想得開，解得來！</p>
        <p class="ending-next">冒險或許已經結束，但守護海洋的行動才剛剛開始。</p>
        <div class="dlg-actions"><button type="button" class="dlg-cancel" id="ending-close">查看本關結算</button><button type="button" class="dlg-ok" id="ending-map">返回海洋任務地圖</button></div>
        <p class="brand-sign ending-brand">MADE BY CHO BEAN</p>
      </div>`;
    document.body.appendChild(d);
    document.getElementById("ending-close").addEventListener("click", () => { d.hidden = true; });
    document.getElementById("ending-map").addEventListener("click", () => { d.hidden = true; settleDlg.hidden = true; setMainScreen("levels"); });
  }
  d.hidden = false;
  if (window.SeaSound) SeaSound.sfx("unlock");
  document.getElementById("ending-map").focus();
}
/** 下一關（已解鎖才算）；最後一關或還沒解鎖時回傳 null */
function nextLevelId() {
  const i = LEVEL_ORDER.indexOf(LEVEL.id);
  const next = i >= 0 && i < LEVEL_ORDER.length - 1 ? LEVEL_ORDER[i + 1] : null;
  return next && isLevelUnlocked(next) ? next : null;
}
/** 直接進入下一關：沿用關卡選擇的正常進入流程（switchLevel＋levelEnter，教學照常初始化） */
function goNextLevel() {
  const next = nextLevelId();
  if (!next || running) return;
  settleDlg.hidden = true;
  enterSelectedLevel(next);
}
/** Stage 4.5C-1 驗收：任務卡的「進入下一關」。有會被丟掉的新進度時才確認（結算視窗的按鈕不確認）：
 *  ・繼續清理後又有 RUN／等待（回合數比通關當下多）
 *  ・重新開始已完成的關卡，而且已經有新的回合
 *  沒有新進度就直接進入。RUN、環境動畫進行中不能切換（running）。 */
function hasUnsavedProgress() {
  if (state.completed) return !!(state.completedStats && state.turns > state.completedStats.turns);
  return state.turns > 0;
}
function requestNextLevel() {
  const next = nextLevelId();
  if (!next || running) return;
  if (!hasUnsavedProgress()) { goNextLevel(); return; }
  pendingLevel = next; pendingNextLevel = true;
  document.getElementById("restart-title").textContent = "準備前往下一關？";
  document.getElementById("restart-desc").textContent = state.completed
    ? "你的正式任務已完成，下一關也已解鎖。離開後，這次繼續清理的畫面與操作紀錄將不會保留。"
    : `${LEVEL.name} 已經完成過，下一關也已解鎖。離開後，這次重新遊玩的畫面與操作紀錄將不會保留。`;
  document.getElementById("restart-cancel").textContent = "留在本關";
  document.getElementById("restart-ok").textContent = "進入下一關";
  restartDlg.hidden = false;
  document.getElementById("restart-cancel").focus();
}
/** Level 2 教師紀錄（RUN 次數、條件不成立、主動撞礁、洋流受礁石阻擋、迴圈完整／未完整） */
function level2Stats() {
  return { runs: records.runCount, waits: state.waitCount, warnCount: state.warnCount, reefHits: state.reefHits, currentReefBlocks: state.currentReefBlocks,
    loopsUsed: state.loopsUsed, loopsIncomplete: state.loopsIncomplete };
}
function renderMissionStatus() {
  const el = document.getElementById("mission-status");
  el.textContent = state.completed ? (state.freePlay ? "已完成・繼續清理中" : "已完成") : LEVEL.name;
  renderMissionProgress();
}
/** Stage 4.5C-1：任務進度清單（主要任務／額外挑戰）＋「進入下一關」入口。完成的項目用 ✓ 與文字標示，不只靠顏色 */
function renderMissionProgress() {
  const host = document.getElementById("mission-progress");
  if (!host) return;
  const { main, bonus } = missionProgress();
  const item = i => `<li class="mp-item${i.done ? " done" : ""}" data-key="${i.key}"><span class="mp-mark" aria-hidden="true">${i.done ? "✓" : "○"}</span>${i.label} <b class="mp-n">${i.have}／${i.need}</b><span class="sr-only">${i.done ? "（已完成）" : "（未完成）"}</span></li>`;
  host.innerHTML = `<div class="mp-row mp-main"><span class="mp-h">主要任務</span><ul>${main.map(item).join("")}</ul></div>`
    + (bonus.length ? `<div class="mp-row mp-bonus"><span class="mp-h">⭐ 額外挑戰</span><ul>${bonus.map(item).join("")}</ul><span class="mp-note">${bonus.length > 1 ? "（都不影響通關）" : (bonusDef() || {}).note || "（答錯或略過不影響通關）"}</span></div>` : "");
  // 下一關入口：本關完成過（重新開始也不撤銷）而且下一關已解鎖
  const next = nextLevelId(), btn = document.getElementById("mission-next");
  const show = !!next && (state.completed || completedLevelIds.has(LEVEL.id));
  btn.hidden = !show;
  if (show) { btn.textContent = `進入下一關（${LEVELS[next].name}）▶`; btn.disabled = running; }
}
document.getElementById("settle-next").addEventListener("click", goNextLevel);
document.getElementById("mission-next").addEventListener("click", requestNextLevel);
document.getElementById("settle-free").addEventListener("click", () => {
  settleDlg.hidden = true;
  state.freePlay = true;
  renderMissionStatus();
  // 不換掉本回合結果，只補一行說明
  appendHintNote(`🧹 繼續清理：小船、貨艙、海廢和回合都保留，可以繼續操作${bonusDef() ? (bonusDef().kind === "loop" ? "和挑戰迴圈" : "和挑戰預判") : ""}。正式通關成績不會改變${nextLevelId() ? "；隨時可以按任務欄的「進入下一關」" : ""}。`);
});

// ===== 預測（低頻小卡：不彈窗、不阻擋 RUN、可略過、不計分） =====
// Level 1-1：第 2、5、8…次 RUN 才出題 → 每 3 次最多 1 次、第 1 次不出、不會連續兩次
const PREDICTION_EVERY = 3, PREDICTION_OFFSET = 2;
const isPredictionRun = no => no % PREDICTION_EVERY === PREDICTION_OFFSET % PREDICTION_EVERY && no >= PREDICTION_OFFSET;
/** 預測題型：1-1 問最後船頭方向；1-2 問這次 RUN 會先卸到 A 區還是 B 區（以第一次「成功卸載」的區域為實際結果） */
const PRED_TYPES = {
  direction: { q: "你預測這次 RUN 結束後，船頭會朝哪個方向？", options: ["up", "right", "down", "left"],
               fmt: v => DIR_ARROW[v], aria: v => DIR_LABEL[v], wide: false },
  firstZone: { intro: "船長在出發前，會先想想這次任務可能會發生什麼。",
               q: "看看你剛剛排好的程式，你覺得這次 RUN 會先在哪一區成功卸載？", options: ["A", "B", "none"],
               fmt: v => v === "none" ? "這次不會卸載" : ZONE_LABEL[v],
               fmtActual: v => v === "none" ? "這次沒有成功卸載" : ZONE_LABEL[v],
               aria: v => v === "none" ? "這次不會卸載" : ZONE_LABEL[v], wide: true },
};
/** 1-3：兩個海廢的組合（不分順序），依本關實際有的海廢數量列出可能組合 */
const cargoKey = kinds => kinds.slice().sort().join("+");
function pairOptions() {
  const count = {}; LEVEL.wastes.forEach(w => count[w[2]] = (count[w[2]] || 0) + 1);
  const kinds = Object.keys(count).sort(), out = [];
  kinds.forEach((a, i) => kinds.slice(i).forEach(b => { if (a !== b || count[a] >= 2) out.push(cargoKey([a, b])); }));
  return out;
}
PRED_TYPES.firstFull = {
  intro: "看看你這次排好的程式。",
  q: "你預測這次 RUN 中，貨艙第一次裝滿時，裡面會是哪兩個海廢？",
  fmtActual: v => v === "none" ? "這次 RUN 中貨艙沒有裝滿。" : v.split("+").map(k => WASTE_TYPES[k].label).join("＋"),
  get options() { return pairOptions(); },
  fmt: v => v === "none" ? "這次沒有裝滿" : v.split("+").map(k => WASTE_TYPES[k].label).join("＋"),
  aria: v => v.split("+").map(k => WASTE_TYPES[k].label).join("和"), wide: true,
};
PRED_TYPES.loopEnd = {
  intro: "看看你放進迴圈裡的指令。",
  q: "你覺得這個迴圈執行完後，小船會停在哪一格？",
  options: [], pickOnMap: true, isAnswer: v => /^[A-H][1-8]$/.test(v || ""),
  fmt: v => v === "none" ? "這次沒有執行迴圈" : v, aria: v => v, wide: true,
};
PRED_TYPES.endPose = {
  intro: "看看你這次排好的完整程式。",
  q: "你預測 RUN 結束後，小船會停在哪一格？船頭會朝哪個方向？",
  options: [], pickOnMap: true, needsDir: true,
  isAnswer: v => /^[A-H][1-8]:(up|right|down|left)$/.test(v || ""),
  fmt: v => { const [c, d] = v.split(":"); return `${c}，${DIR_LABEL[d]}`; }, aria: v => v, wide: true,
};
const fmtActual = (kind, v) => (predType(kind).fmtActual || predType(kind).fmt)(v);
PRED_TYPES.wasteAfter = {
  q: "你覺得這回合結束後，預判目標會在哪一格？",
  options: [], pickOnMap: true, isAnswer: v => /^[A-H][1-8]$/.test(v || ""),
  fmt: v => v === "picked" ? "已被撿進貨艙" : v, aria: v => v, wide: true,
};
/** 效能檢查（只在教師模式或 #dev 記錄，學生看不到；console 輸入 perfReport() 可查看） */
const PERF = {};
const perfOn = () => document.body.dataset.mode === "teacher" || document.body.dataset.dev === "1";
function perfMark(name, t0) {
  if (!perfOn()) return;
  const d = performance.now() - t0, s = PERF[name] || (PERF[name] = { 次數: 0, 總毫秒: 0, 最大毫秒: 0 });
  s.次數++; s.總毫秒 = +(s.總毫秒 + d).toFixed(2); s.最大毫秒 = +Math.max(s.最大毫秒, d).toFixed(2);
}
function perfReport() { console.table(PERF); return PERF; }
/**
 * 模擬結果暫存：同一個畫面狀態（關卡、程式內容、船位置／方向、海廢位置、貨艙）只模擬一次。
 * key 由這些內容直接組成，任何一項改變 key 就不同 → 一定重新計算，不會拿到舊結果；
 * 另外在改程式、RUN、洋流更新、換牌、重新開始／切換關卡時也會主動清掉。
 */
let simCache = null;
const clearSimCache = () => { simCache = null; };
function simKey() {
  const t = id => (findCard(id) || {}).type;
  return JSON.stringify([LEVEL.id,
    program.map(it => it.kind === "cmd" ? ["c", it.type] : it.kind === "loop" ? ["l", it.id, it.body.map(b => [b.id, t(b.id)])] : [it.id, t(it.id)]),
    state.ship, state.bottles.map(w => [w.id, ...w, !!w.entangled]), state.cargo, state.untangles, state.turns, environmentForTurn(state.turns + 1), LEVEL.currentSeq ? currentForTurn(state.turns + 1).dir : null]);
}
/** 不改任何真正狀態，模擬「這次程式 RUN 完＋洋流更新」的結果（給 Level 2 選預判目標用） */
function simulateTurn() {
  const key = simKey();
  if (simCache && simCache.key === key) { if (perfOn()) PERF.模擬暫存命中 = (PERF.模擬暫存命中 || 0) + 1; return simCache.result; }
  const t0 = performance.now();
  const result = simulateTurnRaw();
  simCache = { key, result };
  perfMark("simulateTurn", t0);
  return result;
}
function simulateTurnRaw() {
  // 規則在 engine.js：和實際 RUN 用同一個執行器（executeProgram）與同一套回合結束流程（endOfTurnPhases）
  return simulateTurnCore(program, id => findCard(id).type, state.turns + 1);
}
/** 選預判目標：前三次照教學順序（不能用就跳下一個）；之後只挑「跨邊界 > 被阻擋 > 形成聚集」的海廢；會被撿走的不選 */
function chooseCurrentTarget() {
  if (!programCardIds().length) return null;
  const sim = simulateTurn();
  const ok = id => sim.remaining.has(id) && state.bottles.some(w => w.id === id);
  const tut = LEVEL.tutorialPredictions || [];
  // Stage 4.5C-2（D-4）：Level 3 小船也會漂移，但只預判海廢，不出小船位置題（小船題只在 Level 2 的舊分支）
  const shipEv = sim.ship && !hasWeather() ? sim.ship.event : null;
  for (let k = lv2.tutorPos; k < tut.length; k++) {
    const t = tut[k];
    if (t.target === "ship") { if (shipEv && (!t.event || t.event === shipEv)) return { id: "ship", tutor: k }; continue; }
    if (ok(t.waste) && (!t.event || (sim.events[t.waste] || {})[t.event])) return { id: t.waste, tutor: k };
  }
  // Level 2：小船這回合會被洋流推向礁石（洋流受礁石阻擋）→ 優先問小船
  if (shipEv === "reef") return { id: "ship", tutor: null };
  const pickWaste = () => {
    for (const ev of ["entangle", "split", "wind", "wrap", "block", "cluster"]) {
      const id = state.bottles.map(w => w.id).sort((a, b) => a - b).find(i => ok(i) && (sim.events[i] || {})[ev]);
      if (id != null) return { id, tutor: null };
    }
    return null;
  };
  // 小船與海廢輪流當預判目標（上一題問小船，這題就先找海廢）
  const shipOk = shipEv && shipEv !== "anchored";
  const lastWasShip = (records.predictions[records.predictions.length - 1] || {}).targetId === "ship";
  if (shipOk && !lastWasShip) return { id: "ship", tutor: null };
  return pickWaste() || (shipOk ? { id: "ship", tutor: null } : null);
}
/** 預判結果：在地圖上短暫標出預判目標洋流前／洋流後的位置（跨邊界也看得到） */
function flashPath(from, to, mid) {
  if (!from || !/^[A-H][1-8]$/.test(to || "")) return;
  const board = document.getElementById("board");
  const mark = (name, cls, label) => { const c = board.querySelector(`.cell[aria-label="${name}"]`); if (!c) return; c.classList.add(cls); const t = document.createElement("span"); t.className = "path-label"; t.textContent = label; c.appendChild(t); };
  const weather = !!(LEVEL.wind || LEVEL.weatherSeq);
  // RC3-D：依實際階段標示「① 指令執行後」「② 洋流後」「③ 風後」（取代「環境前／後」）；位置相同的階段合併成一個標籤
  const arrowOf = (a, b) => { const dx = b.charCodeAt(0) - a.charCodeAt(0), dy = +b.slice(1) - +a.slice(1); return (dy < 0 ? "↑" : dy > 0 ? "↓" : "") + (dx < 0 ? "←" : dx > 0 ? "→" : ""); };
  const stops = [["① 指令執行後", from]];
  if (weather && mid && /^[A-H][1-8]$/.test(mid)) { stops.push(["② 洋流後", mid]); stops.push(["③ 風後", to]); } else stops.push([weather ? "② 洋流和風之後" : "② 洋流後", to]);
  const byCell = new Map();
  stops.forEach(([lab, c], k) => { const prev = k ? stops[k - 1][1] : null; const txt = prev && prev !== c ? `${lab} ${arrowOf(prev, c)}` : lab; byCell.set(c, byCell.has(c) ? `${byCell.get(c)}＝${lab}` : txt); });
  [...byCell.entries()].forEach(([c, lab], k) => mark(c, k === 0 ? "path-from" : "path-to", lab + (byCell.size === 1 ? "（沒有移動）" : "")));
  setTimeout(() => board.querySelectorAll(".path-from,.path-to").forEach(c => c.classList.remove("path-from", "path-to")), 3200);
  setTimeout(() => board.querySelectorAll(".path-label").forEach(t => t.remove()), 3200);
}
/** 依「這次排好的程式內容」決定要不要出題（1-2～1-5）；1-1 維持原本的出題次數 */
const countCmd = (list, type) => list.filter(it => it.kind === "cmd" && it.type === type).length;
const countMoves = list => list.reduce((n, it) =>
  n + (it.kind === "card" && MOVE_TYPES.includes(findCard(it.id)?.type) ? 1 : 0) + (it.kind === "loop" ? it.body.length : 0), 0);
const PRED_TRIGGERS = {
  hasUnload:          list => countCmd(list, "unload") >= 1,
  twoPickups:         list => countCmd(list, "pickup") >= 2,
  hasLoop:            list => list.some(it => it.kind === "loop"),
  loopAndThreeMoves:  list => list.some(it => it.kind === "loop") && countMoves(list) >= 3,
};
const predType = kind => PRED_TYPES[kind || LEVEL.prediction];
/** 地圖上要標出的預測格（1-4 的答案、1-5 的草稿或答案） */
function predPickedCell() {
  const p = pendingPrediction;
  if (!p || !predType().pickOnMap) return null;
  if (predType().needsDir) return p.answer && p.answer !== "skip" ? p.answer.split(":")[0] : (p.cell || null);
  return p.answer && p.answer !== "skip" ? p.answer : null;
}
/** 1-5：位置與方向都選好才算作答 */
function setPoseDraft(part, value) {
  const p = currentPrediction();
  if (!p || running || p.answer !== null) return;
  p[part] = value;
  if (p.cell && p.dir) p.answer = `${p.cell}:${p.dir}`;
  renderPrediction(); renderBoard();
}
let pendingPrediction = null;
let runPrediction;   // 階段 4.4B：RUN 執行中固定的本回合預判（undefined＝沒有在執行；null＝這次 RUN 沒有題目）
let lastPredGlow = null;   // { runNo, answer: null | "up"/"right"/"down"/"left" | "skip" }
/** 下一次 RUN 若是出題回合，回傳那一題（同一回合只會有一題） */
// RC2-B：預判降頻。同一關第一次有題目時自動出現一次（第一次接觸）；之後由學生按「我想預判」主動開啟，只在這一次 RUN 有效。
// 預判答錯、略過、沒有使用都不影響通關；預判引擎與比較方式不變。
let predOptIn = false;        // 學生主動開啟了這一次 RUN 的預判
let predOfferable = false;    // 目前程式可以出題，但預判沒有自動出現（顯示「我想預判」按鈕）
// RC3-B：取消所有自動出題與第一次預判鎖。只有學生按「我想預判」才出題（只對這一次 RUN）；不答也能直接 RUN／等待
const predGateOpen = () => predOptIn;
function currentPrediction() {
  if (running && runPrediction !== undefined) return runPrediction;   // 執行中固定按下 RUN 時的那一題（可能是沒有題目）
  const p = currentPredictionRaw();
  predOfferable = !!p && !predGateOpen();
  if (predOfferable) { pendingPrediction = null; return null; }
  return p;
}
function currentPredictionRaw() {
  if (LEVEL.noPrediction) { pendingPrediction = null; return null; }   // Level 2（階段 3 起）：不顯示獨立預判
  const next = records.runCount + 1;
  if (LEVEL.predTrigger === "currentEvent") {
    // 階段 4.4B：RUN 執行中（小船、海廢、回合數都在變）不重新選題，固定按下 RUN 時的那一題，直到寫入紀錄
    if (running && runPrediction !== undefined) return runPrediction;
    // Level 2：依這次程式＋洋流的模擬結果，挑一個有判斷價值的海廢當目標
    const c = chooseCurrentTarget();
    if (!c) return null;
    if (!pendingPrediction || pendingPrediction.runNo !== next || pendingPrediction.targetId !== c.id) {
      const w = c.id === "ship" ? null : state.bottles.find(b => b.id === c.id);
      const label = c.id === "ship" ? `小船（目前在 ${cellName(state.ship.x, state.ship.y)}）` : `${cellName(w[0], w[1])} 的${wasteInfoOf(w).label}`;
      pendingPrediction = { runNo: next, answer: null, targetId: c.id, tutor: c.tutor, targetLabel: label };
    }
    return pendingPrediction;
  }
  if (LEVEL.predTrigger) {
    // 程式不符合條件時不出題（程式一改，舊答案已由 invalidatePendingPrediction() 清掉）
    if (!PRED_TRIGGERS[LEVEL.predTrigger](program)) return null;
  } else if (!isPredictionRun(next)) { pendingPrediction = null; return null; }
  if (!pendingPrediction || pendingPrediction.runNo !== next) pendingPrediction = { runNo: next, answer: null };
  return pendingPrediction;
}
function answerPrediction(answer) {
  const p = currentPrediction();
  if (!p || running) return;
  p.answer = answer;
  if (answer === null) { p.cell = null; p.dir = null; }   // 「改一下」：清掉 1-5 的草稿
  renderPrediction();
  if (predType().pickOnMap) renderBoard();
  tutEmit("predAnswered", { answer, skipped: answer === "skip" });
}
function renderPrediction() {
  const perfT0 = performance.now();
  const card =document.getElementById("pred-card"), body = document.getElementById("pred-body");
  if (LEVEL.noPrediction) {   // Level 2：沒有預判區塊、不鎖 RUN、地圖不進入作答狀態
    card.hidden = true; card.classList.remove("glow", "lock-glow");
    document.getElementById("board").classList.remove("picking");
    document.getElementById("run-lock").hidden = true;
    return;
  }
  const p = currentPrediction();
  const last = records.predictions[records.predictions.length - 1];
  const justDone = last && last.no === records.runCount && !p && !lastTurnWasWait;   // RC3.1-C16：等待之後不再留著上一次 RUN 的結果
  if (p && p.answer === null && !running) {
    const pose = predType().needsDir
      ? `<p class="q" style="margin:0 0 4px">位置：<b>${p.cell || "請點地圖"}</b>　方向：</p>
         ${["up", "right", "down", "left"].map(d => `<button type="button" id="pdir-${d}" data-pdir="${d}" class="${p.dir === d ? "sel" : ""}" aria-label="${DIR_LABEL[d]}" aria-pressed="${p.dir === d}">${DIR_ARROW[d]}</button>`).join("")}`
      : "";
    const lockNote = "";   // RC3-B：沒有第一次預判鎖
    const targetNote = p.targetLabel ? `<p class="q pred-target">預判目標：<b>${p.targetLabel}</b></p>` : "";
    const whyNote = LEVEL.predInline ? `<p class="pred-why">${p.targetId === "ship"
      ? `先想一想：你的程式執行完，小船再被<b>本回合洋流（${currentForTurn(playingTurn()).label}）</b>推動，最後會停在哪一格？會不會被礁石擋住？`
      : hasWeather() ? "想一想：程式執行後，海廢再受到<b>洋流和風</b>的影響，最後會在哪一格？"   // 階段 4.5B-6：Level 3 是洋流＋風（句子保持一行長度，1024 寬時 RUN 不會被往下推）
      : `先想一想：你的程式執行後，再受到${LEVEL.currentSeq ? `<b>本回合洋流（${currentForTurn(playingTurn()).label}）</b>` : "洋流"}影響，這個海廢最後會在哪裡？`}<small>預判不是考試，是幫你在 RUN 前先想像結果。</small></p>` : "";
    body.innerHTML = `${targetNote}${whyNote}${lockNote}${predType().intro ? `<p class="q" style="color:var(--ink-soft);margin-bottom:2px">${predType().intro}</p>` : ""}<p class="q">${predType().q}${predType().pickOnMap ? `<br><small>${predType().needsDir ? "請在地圖上點一格，再選方向。" : "請在地圖上點一格作答。"}</small>` : ""}</p>
      <div class="pred-opts">
        ${pose}
        ${predType().options.map(d => `<button type="button" id="pred-${d}" data-pred="${d}" class="${predType().wide ? "wide" : ""}" aria-label="${predType().aria(d)}">${predType().fmt(d)}</button>`).join("")}
        <button type="button" class="skip" id="pred-skip" data-pred="skip">略過</button>
      </div>`;
  } else if (p) {
    const txt = p.answer === "skip" ? "本次略過。" : p.answer ? `已記錄你的預測：<span class="arr">${predType().fmt(p.answer)}</span>` : "想好了就在上面作答；不作答也可以直接 RUN。";
    body.innerHTML = (p.targetLabel ? `<p class="q pred-target">預判目標：<b>${p.targetLabel}</b></p>` : "") + `<p class="pred-note"><span>${txt}</span>${running ? "" : `<button type="button" class="pred-link" id="pred-change" data-pred="change">改一下</button>`}</p>`;
  } else if (justDone) {
    const note = last.loopIncomplete ? `<br><small>（迴圈途中撞到東西停下來，沒有完整執行。）</small>` : "";
    if (last.style === "current") {
      // Level 2：RUN＋洋流更新後才比較位置，不用「答對／答錯」
      // 階段 4.5B-6：有風的關卡，紀錄的是「洋流和風之前」與「洋流和風之後」兩個位置 → 稱為環境前／環境後（和地圖上的標籤一致）
      const W = hasWeather();
      const path = (last.from ? `<br><small>指令執行後：${last.from}　→　${W && last.mid ? `洋流後：${last.mid}　→　風後：` : W ? "洋流和風之後：" : "洋流後："}${fmtActual(last.kind, last.actual)}<br>這是本次預判目標在${W ? "洋流和風" : "洋流"}影響前後的位置變化。</small>` : "")
        + (last.shipBlocked ? `<br><small>🪨 洋流受礁石阻擋：洋流想推動小船，但前方是礁石，小船留在原地。</small>` : "");
      // RC3-B：回饋格式「你原先想的是…／實際結果…／哪一步改變了位置？」；沒有作答只說實際結果
      const lines = `<br><small>預判目標：${last.targetLabel || ""}</small>${path}`;
      const head = last.status !== "answered" ? `${last.targetLabel || "預判目標"} 的實際位置：<b>${fmtActual(last.kind, last.actual)}</b>`
        : last.match ? `你原先想的是 <b>${predType(last.kind).fmt(last.predicted)}</b>，實際結果也是 <b>${fmtActual(last.kind, last.actual)}</b>！<br>${last.targetId === "ship" ? "你想到了洋流會怎麼推動小船。" : W ? "你把洋流和風的影響都想到了。" : "你想到了洋流會怎麼推動海廢。"}`
        : last.fatal ? `你原先想的是 <b>${predType(last.kind).fmt(last.predicted)}</b>；實際結果是 <b>${fmtActual(last.kind, last.actual)}</b>。<br>RUN 在途中撞到東西停下來了，後面的指令沒有執行。看看 RUN 結果：是哪一步停住的？`
        : `你原先想的是 <b>${predType(last.kind).fmt(last.predicted)}</b>；實際結果是 <b>${fmtActual(last.kind, last.actual)}</b>。<br>哪一步改變了位置？看看下面「指令執行後 → ${W ? "洋流後 → 風後" : "洋流後"}」。`;
      body.innerHTML = `<p class="pred-note"><span>${head}${lines}</span></p>`;
    } else if (last.style === "compare") {
      // 1-2～1-5：比較預測與實際結果，不用「答對／答錯」
      body.innerHTML = last.status === "answered"
        ? (last.match
          ? `<p class="pred-note"><span>你的預測和實際結果一樣！看來你有成功預想到這次程式的執行結果。<br><small>你的預測：${predType(last.kind).fmt(last.predicted)}　實際結果：${fmtActual(last.kind, last.actual)}</small>${note}</span></p>`
          : `<p class="pred-note"><span>你原先想的是：<b>${predType(last.kind).fmt(last.predicted)}</b><br>實際結果：<b>${fmtActual(last.kind, last.actual)}</b>${note}<br>哪一步讓結果不一樣？可以看「執行紀錄」一步一步對照。</span></p>`)
        : `<p class="pred-note"><span>實際結果：<b>${fmtActual(last.kind, last.actual)}</b>${note}</span></p>`;
    } else {
      body.innerHTML = last.status === "answered"
        ? `<p class="pred-note"><span>你的預測 <span class="arr">${predType(last.kind).fmt(last.predicted)}</span></span><span>實際結果 <span class="arr">${predType(last.kind).fmt(last.actual)}</span></span><b>${last.match ? "一致" : "不一致"}</b></p>`
        : `<p class="pred-note">實際結果：<span class="arr">${predType(last.kind).fmt(last.actual)}</span></p>`;
    }
  } else if (!predOfferable) {
    body.innerHTML = `<p class="pred-note" style="color:var(--ink-soft)">目前沒有預測題。</p>`;
  } else body.innerHTML = "";
  // RC2-B：可以出題但沒有自動出現 → 提供「我想預判」（學生自己決定要不要）
  // RC3.1-C13：平常只是一顆小按鈕（不再是常駐的大黃色區塊）；按了才展開題目，不自動出題、不擋 RUN
  if (predOfferable && !running) body.insertAdjacentHTML("beforeend", `<p class="pred-offer"><button type="button" class="pred-optin" id="pred-optin" data-pred="optin" aria-label="我想預判（額外挑戰，可以不做）" title="RUN 前先想想結果（額外挑戰，不影響通關）">🧠 我想預判</button></p>`);
  // 教師模式：完整預測紀錄
  const STATUS = { answered: "已回答", skipped: "略過", unanswered: "未回答" };
  document.getElementById("pred-log").innerHTML = records.predictions.length
    ? records.predictions.map(r => `<li>第 <b>${r.no}</b> 次 RUN｜${STATUS[r.status]}${r.status === "answered" ? `｜預測 <b>${predType(r.kind).fmt(r.predicted)}</b>・實際 <b>${fmtActual(r.kind, r.actual)}</b>・${r.match ? "相同" : "不同"}` : `｜實際 <b>${fmtActual(r.kind, r.actual)}</b>`}${r.loopIncomplete ? "（迴圈未完整執行）" : ""}</li>`).join("")
    : `<li>還沒有預測紀錄（RC3：學生按「我想預判」才出題；${LEVEL.predTrigger ? "程式符合本關條件時提供" : "第 2、5、8…次 RUN 提供"}）。</li>`;
  document.getElementById("pred-title").textContent = LEVEL.predInline ? "🧠 出航前預判" : LEVEL.predTrigger ? "出航前預判" : "小預測";
  // Stage 4.5C-1：Level 3 的預判是額外挑戰，答錯或略過不影響通關
  { const sub = document.getElementById("pred-sub"); if (sub) sub.textContent = LEVEL.bonusPrediction ? "額外挑戰・不影響通關" : "可略過・不影響分數"; }
  // Level 2：預判出現時亮一下；第一次預判作答前 RUN 鎖住
  const qKey = p && p.answer === null && !running ? `${p.runNo}:${p.targetId}` : null;
  if (LEVEL.predInline && qKey && qKey !== lastPredGlow) {
    card.classList.remove("glow"); void card.offsetWidth; if (!reduceMotion) card.classList.add("glow");
    const r = card.getBoundingClientRect();
    if (document.getElementById("tour").hidden && (r.bottom > innerHeight || r.top < 0)) card.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }
  if (qKey && qKey !== lastPredGlow) tutEmit("predShown", { runNo: p.runNo, targetId: p.targetId ?? null, locked: firstPredictionLocked() });
  lastPredGlow = qKey;
  if (LEVEL.predLockFirst) document.getElementById("btn-run").disabled = !canRun();
  updateRunLock();
  // 學生模式只在有題目或剛出結果時顯示；教師模式一直顯示（含紀錄）
  card.hidden = !(p || justDone || isTeacherMode() || (predOfferable && !running));
  card.classList.toggle("offer-only", !p && !justDone && !isTeacherMode() && predOfferable && !running);
  document.getElementById("board").classList.toggle("picking", !!(p && predType().pickOnMap && p.answer === null && !running));
  perfMark("renderPrediction", perfT0);
}
// 1-4：預測題要在地圖上點一格作答
document.getElementById("board").addEventListener("click", e => {
  const c = e.target.closest(".cell");
  const p = currentPrediction();
  const picking = p && !running && predType().pickOnMap && p.answer === null;
  if (c && !picking && c.classList.contains("entangled")) {
    showHint("", "🪢 海廢纏住了", "塑膠袋纏在礁石上，需要先讓小船右側靠近它，再使用「解纏」。");
    return;
  }
  if (c && !picking && c.classList.contains("cluster")) {   // 點聚集格：小提示，不開大視窗
    const ws = state.bottles.filter(w => cellName(w[0], w[1]) === c.getAttribute("aria-label"));
    const cnt = {}; ws.forEach(w => { const l = wasteInfoOf(w).label; cnt[l] = (cnt[l] || 0) + 1; });
    showHint("", "海廢聚集", Object.entries(cnt).map(([l, n]) => `${l} ×${n}`).join("<br>") + `<br>合計：${ws.length} 個`);
    return;
  }
  if (!c || !picking) return;
  if (predType().needsDir) setPoseDraft("cell", c.getAttribute("aria-label"));
  else answerPrediction(c.getAttribute("aria-label"));
});
document.getElementById("pred-card").addEventListener("click", e => {
  const d = e.target.closest("[data-pdir]");
  if (d) { setPoseDraft("dir", d.dataset.pdir); return; }
  const b = e.target.closest("[data-pred]");
  if (!b) return;
  if (b.dataset.pred === "optin") { predOptIn = true; renderPrediction(); renderBoard(); tutEmit("predOptIn", {}); return; }
  answerPrediction(b.dataset.pred === "change" ? null : b.dataset.pred);
});

function renderHistory() {
  const el = document.getElementById("history");
  document.getElementById("hist-n").textContent = records.runHistory.length;
  if (!records.runHistory.length) { el.innerHTML = `<p class="muted">還沒有 RUN 紀錄。排好程式按 RUN 試試看！</p>`; return; }
  const ICON = { ok: "✓", warn: "!", fatal: "✕", skipped: "–" };
  const RESULT = { ok: "成功", warn: "條件不成立", fatal: "撞到停下", skipped: "未執行" };
  el.innerHTML = records.runHistory.map((run, idx) => {
    if (run.wait) return `<details ${idx === 0 ? "open" : ""}><summary>第 ${run.turn} 回合：等待一回合 ${run.freePlay ? `<span class="tag">繼續清理紀錄</span>` : ""}<span class="tag">程式保留、未執行</span></summary><ol>${(run.notes || []).map(t => `<li class="ok"><span class="det">${t}</span></li>`).join("") || `<li class="ok"><span class="det">洋流已更新。</span></li>`}</ol></details>`;
    const issues = run.steps.filter(st => st.status === "warn").length;
    const head = `第 ${run.no} 次 RUN
      ${run.freePlay ? `<span class="tag">繼續清理紀錄</span>` : ""}
      ${run.completed ? `<span class="tag">本次完成任務</span>` : ""}
      ${run.prediction ? `<span class="tag">${run.prediction.status === "answered" ? `預測 ${predType(run.prediction.kind).fmt(run.prediction.predicted)}／實際 ${fmtActual(run.prediction.kind, run.prediction.actual)}` : run.prediction.status === "skipped" ? "預測略過" : "預測未回答"}</span>` : ""}
      ${run.fatal ? `<span class="tag bad">撞到停下</span>` : issues ? `<span class="tag bad">${issues} 個條件不成立</span>` : `<span class="tag">全部完成</span>`}`;
    const rows = run.steps.map(st => {
      let det = `<span>${RESULT[st.status]}</span>`;
      if (st.status !== "skipped") det += `・${DIR_LABEL[st.dir]}<span class="t-only">・位置 ${st.pos}</span>`;
      if (st.right) det += `<br>右側<span class="t-only"> ${st.right.cell}</span>：${st.right.content}・貨艙 ${st.cargo}`;
      if (st.reason && st.status !== "ok") det += `<br><span class="why">${st.reason}</span>`;
      return `<li class="${st.status}"><span class="ic" aria-hidden="true">${ICON[st.status]}</span><b>${st.n}. ${st.label}</b><span class="det">${det}</span></li>`;
    }).join("");
    return `<details ${idx === 0 ? "open" : ""}><summary>${head}</summary><ol>${rows}</ol></details>`;
  }).join("");
}
// ===== 換牌 =====
function toggleSwap() {
  if (running) return;
  if (!swapMode) {
    swapMode = true; swapSel = new Set(); program = [];
    invalidatePendingPrediction();   // 進入換牌會清空程式
    showHint("", "換牌", "點選 1～5 張要換掉的手牌，再按「確認換牌」。換牌後這回合不能 RUN。");
  } else {
    if (swapSel.size === 0) return;
    confirmSwap();
    return;
  }
  renderCards();
}
async function confirmSwap() {
  const ids = [...swapSel], n = ids.length;
  running = true; renderControls();
  await flyToDiscard(ids.map(id => document.querySelector(`#hand [data-id="${id}"]`)));
  const slots = discardCards(ids);
  renderPiles(); bump(document.getElementById("pile-discard"));
  swapMode = false; swapSel = new Set();
  clearSimCache();   // 換牌：新回合
  state.turns++; state.swapCount++;   // 確認換牌完成：1 回合、1 次換牌
  renderTurns();
  const added = await refillHandAnimated(slots);
  // Level 2：確認換牌 → 棄牌 → 補牌 → 回合結束 → 洋流更新（換牌回合不出預判）
  if (LEVEL.current) {
    showHint("", "🌊 洋流更新", `換掉 ${n} 張，已補滿 ${HAND_SIZE} 張。海廢正在受到洋流影響漂移…`);
    const eot = await playEndOfTurn();
    const swapNotes = [...eot.current, ...eot.ship, ...eot.wind];
    showHint("ok", "本回合結束", `換掉 ${n} 張，已補滿 ${HAND_SIZE} 張。<br><small>${LEVEL.wind || LEVEL.weatherSeq ? "🌊 洋流與 💨 風已依序更新。" : "🌊 洋流已更新。"}</small>` + swapNotes.map(t => `<br><small>${t}</small>`).join("") + nextForecastNote());
    await sleep(TURN_END_HOLD);
    running = false;
  } else {
    running = false;
    showHint("ok", "換牌完成", `換掉 ${n} 張，已補滿 ${HAND_SIZE} 張。這回合結束，下回合再 RUN。`);
  }
  renderCards(added);
}
function cancelSwap() {
  swapMode = false; swapSel = new Set();
  showHint("", "提示", DEFAULT_HINT);
  renderCards();
}
function onHandClick(id) {
  if (running) return;
  if (swapMode) { swapSel.has(id) ? swapSel.delete(id) : swapSel.add(id); renderCards(); return; }
  addToProgram(id);
}

// ===== 卡牌畫面 =====
function renderPiles() {
  const d = cards.drawPile.length, x = cards.discardPile.length;
  document.getElementById("hand-n").textContent = `${cards.hand.length} 張`;
  document.getElementById("draw-n").textContent = d;
  document.getElementById("discard-n").textContent = x;
  const ds = document.getElementById("draw-stack");
  ds.innerHTML = "<i></i>".repeat(Math.min(3, d));
  ds.classList.toggle("empty", d === 0);
  const top = cards.discardPile[x - 1];
  document.getElementById("discard-stack").innerHTML = top
    ? `<span class="top"><img src="${cardImg(top.type)}" alt="" draggable="false"></span>` : "";
  document.getElementById("discard-last").textContent = `最近：${top ? ACTION_LABEL[top.type] : "—"}`;
}
function renderHand(added = []) {
  document.getElementById("hand").innerHTML = cards.hand.map(c => {
    const used = programCardIds().includes(c.id), sel = swapSel.has(c.id);
    const cls = `card t-${c.type}` + (used && !swapMode ? " used" : "") + (sel ? " sel" : "") + (added.includes(c.id) ? " drawn" : "");
    const dis = running || (used && !swapMode) ? "disabled" : "";
    // 階段 3.4d-4：插畫卡（與 Level 2 同一張 WebP，卡圖上已印有名稱）；名稱放在 aria-label
    return `<button type="button" class="${cls}" data-id="${c.id}" ${dis} aria-label="${ACTION_LABEL[c.type]}${used ? "（已排入程式）" : ""}${sel ? "（已選取換牌）" : ""}"><img src="${cardImg(c.type)}" alt="" draggable="false"></button>`;
  }).join("");
  renderPiles();
}
function renderProgram(marks = {}, reasons = {}, loopPass = {}) {
  if (isBtnMode()) { renderProgramBtn(marks, reasons, loopPass); return; }   // Level 2：按鈕模式的程式排列區
  if (openLoop && !program.includes(openLoop)) openLoop = null;
  const slots = Math.max(8, program.length);
  const circled = n => n <= 20 ? String.fromCharCode(0x245f + n) : String(n);
  const dis = running ? "disabled" : "";
  const arrow = dim => `<span class="seq-arrow${dim ? " dim" : ""}" aria-hidden="true">→</span>`;
  const slotHtml = (it, key, num) => {
    const m = marks[key] || "";
    const badge = m === "warn" ? `<span class="badge" aria-hidden="true">!</span>` : m === "failed" ? `<span class="badge" aria-hidden="true">✕</span>` : "";
    const r = reasons[key];
    const why = r ? `<span class="why">${r.length > 12 ? (m === "warn" ? "條件不成立" : r) : r}</span>` : "";
    const tip = r ? ` title="${r}"` : "";
    if (it.kind === "cmd")
      return `<button type="button" class="pslot filled cmdslot ${m}" data-path="${key}" data-cmdslot="1" ${dis}${tip}><span class="no">${num}</span>${badge}<img src="${cardImg(it.type)}" alt="${CMD_LABEL[it.type]}" draggable="false">${why}</button>`;
    const c = findCard(it.id);
    return `<button type="button" class="pslot filled ${m}" data-path="${key}" data-cid="${it.id}" ${dis}${tip}><span class="no">${num}</span>${badge}<img src="${cardImg(c.type)}" alt="${ACTION_LABEL[c.type]}" draggable="false">${why}</button>`;
  };
  let html = "";
  for (let i = 0; i < slots; i++) {
    const it = program[i];
    if (i > 0) html += arrow(!it);
    if (!it) { html += `<div class="pslot"><span class="no">${circled(i + 1)}</span></div>`; continue; }
    if (it.kind !== "loop") { html += slotHtml(it, String(i), circled(i + 1)); continue; }
    // 迴圈：紫色框＋左側標頭，被包住的卡排在框內
    const open = it === openLoop && !running;
    const m = marks[i] || "";
    const badge = m === "warn" ? `<span class="badge" aria-hidden="true">!</span>` : m === "failed" ? `<span class="badge" aria-hidden="true">✕</span>` : "";
    let inner = it.body.map((b, j) => (j ? arrow(false) : "") + slotHtml(b, `${i}.${j}`, `${circled(i + 1)}-${j + 1}`)).join("");
    if (open || !it.body.length) inner += (it.body.length ? arrow(true) : "") + `<div class="loop-hole">${open ? "點移動卡放進來" : "迴圈是空的"}</div>`;
    html += `<div class="loop-block ${m}${open ? " open" : ""}" role="group" aria-label="迴圈 ×${LOOP_TIMES}，裡面有 ${it.body.length} 個指令">
      <button type="button" class="loop-head ${m === "active" ? "active" : ""}" data-path="${i}" data-cid="${it.id}" ${dis} title="點一下可拿回整個迴圈"><span class="no">${circled(i + 1)}</span>${badge}<img class="loop-img" src="${cardImg("loop")}" alt="" draggable="false">迴圈 ×${LOOP_TIMES}${loopPass[i] ? `<small>第 ${loopPass[i]} 次</small>` : ""}</button>
      <div class="loop-body">${inner}</div>
      ${open ? `<button type="button" class="loop-close" data-action="close-loop">結束迴圈</button>` : ""}
    </div>`;
  }
  const track = document.getElementById("program");
  track.innerHTML = html;
  if (!program.length) track.scrollLeft = 0;   // 清空後回到最前面
}
function renderControls(added = []) {
  const run = document.getElementById("btn-run"), swap = document.getElementById("btn-swap"), cancel = document.getElementById("btn-cancel");
  run.disabled = !canRun();
  if (isBtnMode()) {   // Level 2：沒有手牌與換牌
    updateRunLock();   // 階段 4.3A：有第一次預判要求的關卡，按鈕模式也顯示 RUN 鎖（Level 2 沒有預判，維持隱藏）
    renderTurns(); renderBtnControls();
    document.querySelectorAll(".testbar button").forEach(b => b.disabled = running);
    return;
  }
  updateRunLock();
  swap.disabled = running || (swapMode && swapSel.size === 0);
  swap.textContent = swapMode ? (swapSel.size ? `確認換牌 ${swapSel.size} 張（+1 回合）` : "確認換牌（+1 回合）") : "換牌｜消耗 1 回合";
  renderTurns();
  cancel.hidden = !swapMode;
  cancel.disabled = running;
  document.querySelectorAll(".testbar button").forEach(b => b.disabled = running);
  document.querySelectorAll("button.cmd").forEach(b => b.disabled = running || swapMode);
  renderHand(added);
}
/** 回合徽章：直接顯示 state.turns；數字變大時輕輕跳一下 */
let shownTurns = 0;
function renderTurns() {
  const n = state.turns;
  document.getElementById("turn-n").textContent = n;
  const badge = document.getElementById("turn-badge");
  if (n > shownTurns && !reduceMotion) {
    badge.classList.remove("pop"); void badge.offsetWidth; badge.classList.add("pop");
  }
  shownTurns = n;
}
function renderCards(added = []) {
  renderProgram(); renderControls(added);
  if (LEVEL.predTrigger && !running) { renderPrediction(); renderBoard(); }   // 程式內容改變 → 重新判斷要不要出預判
  if (!running) tutEmit("programChange", { items: program.length, units: cardCount(program), loopOpen: !!openLoop });
}

document.getElementById("hand").addEventListener("click", e => { const b = e.target.closest("button.card"); if (b) onHandClick(Number(b.dataset.id)); });
document.getElementById("program").addEventListener("click", e => {
  if (e.target.closest('[data-action="close-loop"]')) { closeLoop(); return; }
  const la = e.target.closest("[data-loopact]");   // 階段 4.2：按鈕模式的「結束迴圈」／「＋」繼續加入
  if (la) { setLoopOpen(Number(la.dataset.loop), la.dataset.loopact === "open"); return; }
  const b = e.target.closest("[data-path]");
  if (!b) return;
  if (isBtnMode()) selectSlot(b.dataset.path);   // Level 2：點一下選取（再用工具列移動或刪除）；"i.j" 是迴圈裡的指令
  else removeFromProgram(b.dataset.path);
});
// Level 2（階段 3）：指令卡、程式編輯工具列、等待一回合、停止執行
document.getElementById("btn-cards").addEventListener("click", e => { const b = e.target.closest("[data-btn]"); if (b) addButtonCard(b.dataset.btn); });
document.getElementById("prog-tools").addEventListener("click", e => { const b = e.target.closest("[data-pt]"); if (b) editProgram(b.dataset.pt); });
document.getElementById("btn-wait").addEventListener("click", openWaitDialog);
document.getElementById("wait-ok").addEventListener("click", waitOneTurn);
document.getElementById("wait-cancel").addEventListener("click", closeWaitDialog);
waitDlg.addEventListener("click", e => { if (e.target === waitDlg) closeWaitDialog(); });
waitDlg.addEventListener("keydown", e => { if (e.key === "Escape") closeWaitDialog(); });
document.getElementById("btn-stop").addEventListener("click", () => {
  if (!running || stopRequested) return;
  stopRequested = true;
  const b = document.getElementById("btn-stop"); b.disabled = true; b.textContent = "停止中…";
  if (continueResolver) continueResolver();   // 暫停中也可以直接停止
});
document.getElementById("btn-run").addEventListener("click", runProgram);
document.getElementById("btn-continue").addEventListener("click", () => { if (continueResolver) continueResolver(); });
document.querySelectorAll("button.cmd").forEach(b => b.addEventListener("click", () => addCommandToProgram(b.dataset.cmd)));
document.getElementById("btn-swap").addEventListener("click", toggleSwap);
document.getElementById("btn-cancel").addEventListener("click", cancelSwap);

// ===== 開發測試工具（Debug，只在教師模式或 #dev 可用） =====
// 直接測試移動函式；不經過手牌／RUN，不寫入正式紀錄，也不做任務完成判定。
const moveForward  = ship => moveShip(ship, +1);
const moveBackward = ship => moveShip(ship, -1);
const turnLeft     = ship => turnShip(ship, "left");
const turnRight    = ship => turnShip(ship, "right");
const DEBUG_FN = { forward: moveForward, backward: moveBackward, turnLeft, turnRight };

if (location.hash === "#dev") document.body.dataset.dev = "1";
const devtools = document.getElementById("devtools");
function devtoolsAvailable() { return document.body.dataset.mode === "teacher" || document.body.dataset.dev === "1"; }

function debugMsg(text, isErr = false) {
  const el = document.getElementById("t-msg");
  el.textContent = text; el.classList.toggle("err", isErr);
}
/** 只移動沙盒裡的測試船；第一次使用時從正式船的位置複製一份 */
function debugAction(action) {
  if (running || !devtoolsAvailable()) return;
  if (debug.stopped) { debugMsg("測試已停止：剛才發生重大錯誤，請按「重設本關」。", true); return; }
  if (!debug.ship) debug.ship = { ...state.ship };
  const res = DEBUG_FN[action](debug.ship);
  if (!res.ok && res.fatal) {
    debug.stopped = true;
    debugMsg(`重大錯誤：${errorText(res).replace("這次測試停止。按「重設」再試一次。", "請按「重設本關」。")}`, true);
  } else if (!res.ok && res.blocked === "ZONE") {
    debugMsg(`條件不成立：處理區不能開進去（測試船留在 ${cellName(debug.ship.x, debug.ship.y)}）`, true);
  } else if (!res.ok && res.blocked === "WASTE") {
    debugMsg(`條件不成立：${wasteBlockedText(action)}（測試船留在 ${cellName(debug.ship.x, debug.ship.y)}）`, true);
  } else {
    debug.ship = res.ship;
    debugMsg(`${ACTION_LABEL[action]} → 測試船在 ${cellName(debug.ship.x, debug.ship.y)}，${DIR_LABEL[debug.ship.dir]}。`);
  }
  renderBoard();
}
function clearDebugSandbox() {
  debug.ship = null; debug.stopped = false;
  debugMsg("");
  renderBoard();
}
function renderCargo() {
  const box = document.querySelector(".cargo");
  const cap = cargoCapacity();
  const currentSlots = box.querySelectorAll(".slotc").length;
  if (currentSlots !== cap) {
    const n = box.querySelector(".n");
    box.querySelectorAll(".slotc").forEach(el => el.remove());
    for (let i=0;i<cap;i++) { const sp=document.createElement("span"); sp.className="slotc"; sp.setAttribute("aria-label","空位"); box.insertBefore(sp,n); }
  }
  box.querySelectorAll(".slotc").forEach((el, i) => {
    const full = i < state.cargo.length;
    el.classList.toggle("full", full);
    const it = state.cargo[i];
    el.setAttribute("aria-label", full ? (it.label || WASTE_TYPES[it.kind].label) : "空位");
    el.innerHTML = full ? `<svg viewBox="0 0 40 40"><use href="#${it.icon || WASTE_TYPES[it.kind].icon}"/></svg>` : "";
  });
  box.querySelector(".n").textContent = `${state.cargo.length} / ${cap}`;
}
/** 重設本關：清掉測試船，並讓船、海廢、貨艙、任務進度回到正式初始狀態；手牌與牌堆不動 */
function resetLevel(msg) {
  if (running) return;
  debug.ship = null; debug.stopped = false; debugMsg("已重設本關。");
  Object.assign(state, createInitialState());
  clearSimCache();
  firstPickupTutorialDone = false;
  program = []; swapMode = false; swapSel = new Set(); resetBtnEditor();
  showHint(msg ? "ok" : "", "提示", msg || DEFAULT_HINT);
  renderBoard(); renderCargo(); renderCards();
  renderMissionStatus();
}
document.querySelectorAll(".testbar [data-act]").forEach(b => b.addEventListener("click", () => debugAction(b.dataset.act)));
document.getElementById("t-reset").addEventListener("click", () => resetLevel());
devtools.addEventListener("toggle", () => { if (!devtools.open) clearDebugSandbox(); });   // 收合時測試船消失
const KEYMAP = { ArrowUp: "forward", ArrowDown: "backward", ArrowLeft: "turnLeft", ArrowRight: "turnRight" };
document.addEventListener("keydown", e => {
  if (!devtoolsAvailable() || !devtools.open || !document.getElementById("tour").hidden || !document.getElementById("restart-dlg").hidden || !document.getElementById("settle-dlg").hidden) return;   // 學生模式或面板收合時，鍵盤完全不能動船
  if (e.target.closest("input, textarea, select")) return;
  if (KEYMAP[e.key]) { e.preventDefault(); debugAction(KEYMAP[e.key]); }
  else if (e.key === "r" || e.key === "R") resetLevel();
});

dealOpeningHand();
applyInputLayout();
renderBoard();
renderCards();
renderPrediction();
renderHistory();
showHint("", "提示", DEFAULT_HINT);   // 開局：顯示第一個任務提示

// 沙灘：在 A、B 區正下方畫碼頭木棧
const shore = document.getElementById("shore");
/** 依目前關卡更新：碼頭木棧、圖例、任務文字、教師資訊、選單文字 */
// ===== 階段 3.3：漸進式思考提示（Level 2-4） =====
// 放在既有「本關小提醒」摺疊區最上方；第 1 層打開就看得到，後面各層由學生按按鈕逐層解鎖。
// 一次只顯示一層（高度固定），已解鎖的層可以點數字回頭看。只改提示區的文字，不碰遊戲狀態。
const think = { unlocked: 1, view: 1 };
function resetThinkHints() { think.unlocked = 1; think.view = 1; renderThinkHints(); }
function renderThinkHints() {
  const box = document.getElementById("think"); if (!box) return;
  const hs = LEVEL.hints || [];
  box.hidden = !hs.length;
  if (!hs.length) return;
  const n = hs.length;
  document.getElementById("think-steps").innerHTML = hs.map((_, i) => {
    const k = i + 1, open = k <= think.unlocked;
    return `<button type="button" role="tab" class="think-step${k === think.view ? " on" : ""}" data-k="${k}" aria-selected="${k === think.view}" ${open ? "" : "disabled"} title="${open ? `第 ${k} 層提示` : "還沒解鎖"}">${open ? k : "🔒"}</button>`;
  }).join("");
  document.getElementById("think-text").textContent = `第 ${think.view} 層：${hs[think.view - 1]}`;
  const nb = document.getElementById("think-next");
  nb.disabled = think.unlocked >= n;
  nb.textContent = think.unlocked >= n ? "已看完全部提示" : `還想不出來？看第 ${think.unlocked + 1} 層提示`;
}
document.getElementById("think-next").addEventListener("click", () => {
  const n = (LEVEL.hints || []).length;
  if (think.unlocked < n) { think.unlocked++; think.view = think.unlocked; }
  renderThinkHints();
});
document.getElementById("think-steps").addEventListener("click", e => {
  const b = e.target.closest(".think-step"); if (!b || b.disabled) return;
  think.view = +b.dataset.k; renderThinkHints();
});
function renderLevelTexts() {
  shore.innerHTML = [LEVEL.zoneA[0], LEVEL.zoneB[0]]
    .map(x => `<div class="pier" style="grid-column:${x+1}"><span></span></div>`).join("");
  const infos = levelWasteInfos(), keys = infos.map(i => i.key);
  const types = keys;
  document.getElementById("legend-bag").hidden = !keys.includes("bag");
  document.getElementById("legend-cup").hidden = !keys.includes("cup");
  document.getElementById("legend-plastic").hidden = !keys.includes("plastic:clean");
  document.getElementById("legend-plastic-dirty").hidden = !keys.includes("plastic:dirty");
  document.getElementById("legend-foam").hidden = !keys.includes("foam:clean");
  document.getElementById("legend-foam-oily").hidden = !keys.includes("foam:oily");
  const infoOf = k => infos.find(i => i.key === k);
  const legendZones = document.getElementById("legend-zones");
  if (legendZones) legendZones.textContent = `碼頭（${ZONE_LABEL.A}／${ZONE_LABEL.B}）`;
  const list = t => LEVEL.wastes.filter(w => wasteInfoOf(w).key === t).map(([x, y]) => cellName(x, y)).join("、");
  const cnt = t => LEVEL.wastes.filter(w => wasteInfoOf(w).key === t).length;
  const goal = LEVEL.goal
    ? `可回收海廢 ${LEVEL.goal.A} 個送到回收區＋一般垃圾 ${LEVEL.goal.B} 個送到垃圾區（地圖可留下 ${LEVEL.wastes.length - LEVEL.goal.A - LEVEL.goal.B} 個；RUN 完整執行後才結算）`
    : LEVEL.goalTotal
    ? `正確卸載 ${LEVEL.goalTotal} 個海廢${LEVEL.goalKinds ? `（至少 ${Object.entries(LEVEL.goalKinds).map(([k, n]) => `${n} 個${WASTE_TYPES[k].label}`).join("、")}）` : ""}（地圖可留下 ${LEVEL.wastes.length - LEVEL.goalTotal} 個；RUN 完整執行後才結算）`
    : types.map(t => `${cnt(t)} 個${infoOf(t).label}送到 ${ZONE_LABEL[infoOf(t).zone]}`).join("；");
  document.getElementById("mission-student").innerHTML = LEVEL.missionStudent;
  document.getElementById("mission-teacher").textContent =
    types.map(t => `將 ${list(t)} 的${infoOf(t).label}卸載到 ${LEVEL.zoneNames[infoOf(t).zone]}（${cellName(...LEVEL[infoOf(t).zone === "A" ? "zoneA" : "zoneB"])}）`).join("；") + "。"
    + (LEVEL.goal ? `只要 A 類 ${LEVEL.goal.A} 個＋B 類 ${LEVEL.goal.B} 個卸載完成即可過關。` : "")
    + (LEVEL.goalTotal ? `只要正確卸載 ${LEVEL.goalTotal} 個${LEVEL.goalKinds ? `（至少 ${Object.entries(LEVEL.goalKinds).map(([k, n]) => `${n} 個${WASTE_TYPES[k].label}`).join("、")}）` : ""}即可過關。` : "");   // Stage 4.5C-1：額外挑戰寫在任務進度與「教師詳細資訊 → 額外挑戰」（不加長這段，1366×768 地圖才放得下）
  const s = LEVEL.ship;
  document.getElementById("mission-info").innerHTML = [
    ...(LEVEL.coordsTodo ? [["座標狀態", "暫定配置（TODO：待設計者確認）"]] : []),
    ["船起點", `${cellName(s.x, s.y)}（x=${s.x}, y=${s.y}），${DIR_LABEL[s.dir]}`],
    ...types.map(t => [`${infoOf(t).label}（→ ${ZONE_LABEL[infoOf(t).zone]}）`, list(t)]),
    ["礁石", LEVEL.reefs.map(([x, y]) => cellName(x, y)).join("、")],
    ...(LEVEL.reefBlock ? [["礁石阻擋", "礁石是一般障礙物：小船撞礁、出界 → 停在原格，條件不成立，後面的指令繼續執行（不會重大錯誤、不會停止 RUN）。回合結束被洋流推向礁石 → 小船停在原格，記為「洋流受礁石阻擋」。每次 RUN 只在第一次條件不成立時暫停"]] : []),
    [LEVEL.zoneNames.A, cellName(...LEVEL.zoneA)],
    [LEVEL.zoneNames.B, cellName(...LEVEL.zoneB)],
    ["貨艙容量", String(cargoCapacity())],
    isBtnMode()
      ? ["指令輸入", `指令卡按鈕：前進、後退、左轉、右轉、拾取、卸載${editorHas("loop") ? "、迴圈 ×2（整個迴圈算 1 個外部單位，裡面 1～5 個移動指令不另計，結束迴圈不計）" : ""}${editorHas("untangle") ? "、解纏" : ""}，可重複點選；${cmdLimit() === Infinity ? `至少 1 個指令即可 RUN；指令數量不設上限（超過 ${LONG_PROGRAM} 個提醒一次、RUN 自動加快，可按「停止執行」）` : `每回合 1～${cmdLimit()} 個指令單位即可 RUN（失敗的指令也佔額度；刪除後可重新加入；調整順序不佔額度）`}${LEVEL.current ? `；「等待一回合」保留程式不執行，${hasWeather() ? "只有洋流和風推動小船和海廢" : "只有洋流推動"}，算 1 回合` : ""}`]
      : ["牌庫", Object.entries(LEVEL.deck || DECK_RECIPE).map(([k, n]) => `${ACTION_LABEL[k]}×${n}`).join("、") + `，共 ${Object.values(LEVEL.deck || DECK_RECIPE).reduce((a, b) => a + b, 0)} 張；${LEVEL.openingGuarantee === false ? "不做第一手保底" : "第一手保底"}`],
    ...(LEVEL.deck && LEVEL.deck.loop ? [["迴圈規則", `至少包 1 個、只能包前進／後退／左轉／右轉，不可放拾取、卸載或另一個迴圈；包住的序列重複 ${LOOP_TIMES} 次${LEVEL.bonusLoop ? "；額外挑戰「有效迴圈」只算合格迴圈：至少 1 個移動指令、兩輪都沒有被擋或重大錯誤、兩輪都有前進或後退成功、結束時小船位置改變" : ""}`]] : []),
    ...(LEVEL.currentSeq ? [["洋流預報", `依序循環：${LEVEL.currentSeq.map((c, i) => `第 ${i + 1} 回合 ${c.label}`).join("→")}；畫面同時顯示本回合與下一回合`]] : []),
    ...(LEVEL.shipDrift ? [["小船漂移", hasWeather()
      ? "回合結束時，小船和海廢先被洋流、再被風同時推動（洋流 1 格；弱風 1 格；強風 2 格，每一格是獨立的一段，都依這一段開始前的位置計算）。小船不跨邊界，遇到邊緣、礁石、處理區或沒有移走的海廢就停在原格（強風第二格受阻時停在第一格）；漂移不改變船頭方向；環境阻擋不算重大錯誤。洋流與風造成的礁石阻擋分開記錄"
      : "回合結束時，小船和海廢被同一股洋流同時推 1 格（都依回合開始前的位置計算）；小船不跨邊界，遇到邊緣、礁石、處理區或沒有移走的海廢就停在原格；小船移走後，後面的海廢可以跟進空出的格子"]] : []),
    ...(LEVEL.current ? [["洋流", `${LEVEL.currentSeq ? "每回合方向依預報" : LEVEL.current.label}；每回合結束（${isBtnMode() ? "RUN 或等待一回合" : "RUN 或換牌"}）海上的海廢同步漂 1 格，超出邊界從另一側出現`],
      ["阻擋", "礁石、船、處理區、已滿的聚集 → 留在原格"], ["聚集上限", `${LEVEL.stackLimit || 2} 個（拾取時整個聚集一起撿）`]] : []),
    ...((LEVEL.wind || LEVEL.weatherSeq) ? [["風／天氣", "回合開始前顯示預報；回合結束固定先洋流、再風；霧只影響能見度，不改變實際位置規則"]] : []),
    [LEVEL.untangleTool ? "拾取／卸載／解纏" : "拾取／卸載", "右側相鄰格"],
    ...(LEVEL.reefBlock ? [] : [["重大錯誤", "撞礁、超出地圖 → 立即停止"]]),
    LEVEL.noPrediction ? ["預判", "本關不顯示獨立預判；學生透過洋流預報、排程式、RUN 與修正自行預想結果（引擎仍保留預測模擬，供自動測試核對）"] : ["預測題", predType().q],
    ["完成條件", `${goal}${LEVEL.goal || LEVEL.goalTotal ? "；數量是最低門檻，超過也算；分類錯誤的卸載不計" : ""}`],
    ...(bonusDef() ? [["額外挑戰", `${bonusDef().label} 1 次（${bonusDef().kind === "loop" ? "迴圈裡至少 1 個移動指令（單一前進或後退也可以）、兩輪都沒被擋且都有位移、終點和起點不同" : LEVEL.bonusPrediction === "fog" ? "霧天的預判答對" : "任何一次環境預判答對"}即達成）${LEVEL.bonusUntangle ? "；另有「成功解纏一次」（已纏住的塑膠袋在小船右側作業格時解纏成功；先把塑膠袋撿走也能過關）" : ""}；不影響通關與解鎖。完成後選「繼續清理」仍可挑戰，達成回合另外記錄，不改正式通關成績`]] : []),
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  document.getElementById("cmd-pickup-sub").textContent = `拾取船右邊相鄰格的${LEVEL.wasteWord}`;
  document.getElementById("cmd-untangle").hidden = !LEVEL.untangleTool;
  document.getElementById("menu-restart-sub").textContent = `從 ${LEVEL.name} 第一步重新玩`;
  document.getElementById("level-select").value = LEVEL.id;
  const levelPill = document.getElementById("current-level-pill"); if (levelPill) levelPill.textContent = LEVEL.name;
  // Level 2：本關規則（第一次進入的簡短教學之後，仍可在任務區隨時打開）
  const rf = document.getElementById("rules-fold");
  rf.hidden = !LEVEL.rules; rf.open = false;
  document.getElementById("rules-list").innerHTML = (LEVEL.rules || []).map(r => `<li>${r}</li>`).join("");
  const rm = document.getElementById("rules-more");
  rm.hidden = !(LEVEL.rulesMore || []).length; rm.open = false;
  document.getElementById("rules-more-body").innerHTML = (LEVEL.rulesMore || []).map(([h, t]) => `<p><b>${h}</b><br>${t}</p>`).join("");
  document.getElementById("rules-full").innerHTML = (LEVEL.rulesFull || []).map(r => `<li>${r}</li>`).join("");
  resetThinkHints();   // 階段 3.3：漸進式思考提示（只有關卡資料有 hints 時出現）
  // Level 2：藍綠配色、洋流資訊列、背景箭頭、預判卡移到 RUN 上方
  document.body.dataset.theme = LEVEL.theme || "";
  document.body.dataset.untangle = LEVEL.untangleTool ? "1" : "0";
  document.body.dataset.predInline = LEVEL.predInline ? "1" : "0";   // 階段 4.4B：Level 3（預判卡嵌在 RUN 上方）在中等寬度用較小的指令卡，讓 RUN 不被推出畫面
  document.getElementById("current-banner").hidden = !LEVEL.current;
  if (LEVEL.current) renderEnvironmentBanner();
  const bd = document.getElementById("board");
  bd.classList.toggle("has-current", !!LEVEL.current);
  bd.dataset.flow = LEVEL.current ? LEVEL.current.dir : "";
  const card = document.getElementById("pred-card");
  if (LEVEL.predInline) { document.getElementById("pred-slot").appendChild(card); card.classList.add("inline"); }
  else { document.getElementById("pred-home").after(card); card.classList.remove("inline", "glow", "lock-glow"); }
  document.getElementById("run-lock").hidden = true;
}
renderLevelTexts();
applyLevelBackground();

function applyLevelBackground() {
  const board = document.querySelector("#game-screen .board");
  if (!board) return;

  if (LEVEL.background) {
    board.style.setProperty(
      "--level-bg",
      `url("${LEVEL.background}")`
    );
  } else {
    board.style.removeProperty("--level-bg");
  }
}

// ===== 正式功能：重新開始本關（學生／教師模式都能用；和開發工具的 Debug 重設分開） =====
/** 海廢分類情報（資料來自 WASTE_TYPES／wasteInfo／variantZones）：
 *  沒有狀態的種類直接列出；有狀態的種類（塑膠袋、保麗龍）只在本關有出現時才列，而且要再點開才看得到細項 */
function renderGuide() {
  const el = document.getElementById("guide"), body = document.getElementById("guide-body");
  el.hidden = !LEVEL.guide;
  if (!LEVEL.guide) { el.open = false; body.innerHTML = ""; return; }
  const zoneTag = z => `<span class="z ${z}">→ ${LEVEL.zoneNames[z]}</span>`;
  const row = (icon, label, z) => `<div class="guide-row"><svg viewBox="0 0 40 40" aria-hidden="true"><use href="#${icon}"/></svg><span>${label}</span>${zoneTag(z)}</div>`;
  const levelKinds = new Set(LEVEL.wastes.map(w => w[2]));
  const plain = ["bottle", "cup", "bag"].filter(k => WASTE_TYPES[k] && !WASTE_TYPES[k].variants)
    .map(k => { const i = wasteInfo(k); return row(i.icon, i.label, i.zone); });
  const withState = Object.keys(WASTE_TYPES).filter(k => WASTE_TYPES[k].variants && levelKinds.has(k)).map(k => {
    const t = WASTE_TYPES[k];
    const rows = Object.keys(t.variants).map(v => { const i = wasteInfo(k, v); return row(i.icon, i.label, i.zone); }).join("");
    return `<details class="guide-sub" id="guide-${k}"><summary><svg viewBox="0 0 40 40" aria-hidden="true"><use href="#${t.icon}"/></svg><b>${t.label}</b><span class="ghint">${t.hint}</span></summary>${rows}</details>`;
  });
  body.innerHTML = plain.join("") + withState.join("");
  el.open = !!LEVEL.guide.open;   // 進入關卡／重新開始時回到預設狀態；學生自己收合後不會被強制打開
}
function restartLevel(msg) {
  if (running) return;                               // RUN 執行中不能中斷
  tutEmit("levelRestart", { id: LEVEL.id });         // 階段 4.5B-1：先清掉教學佇列，再重設（重設過程中的畫面更新不會帶出舊提示）
  Object.assign(state, createInitialState());        // 船回起點、海廢、貨艙、任務進度、完成狀態
  state.session = ++playSessionNo;                   // Stage 4.5C-1：新的遊玩場次（已完成場次的摘要靠它區分）
  clearSimCache();                                   // 重新開始／切換關卡：模擬暫存全部作廢
  firstPickupTutorialDone = false;                  // 第一個任務提示重新出現
  loopTutorialShown = false;                         // 1-4 第一次使用迴圈的提示可以再出現
  lv2.tips = { reef: false, cluster: false, clusterPickup: false, entangle: false, split: false, ship: false }; lv2.tutorPos = 0; lastPredGlow = null;   // Level 2 一次性提示／教學預判重新開始
  highlightCell = null;
  resetThinkHints();                                 // 思考提示回到第 1 層
  program = []; swapMode = false; swapSel = new Set();
  dealOpeningHand();                                 // 牌庫重建洗牌、棄牌堆清空、第一手保底
  resetBtnEditor();                                  // Level 2：清空指令卡程式、復原紀錄（不使用手牌）
  records.predictions = []; records.runHistory = []; records.runCount = 0; records.loopHits = []; records.untangleHits = []; pendingPrediction = null; runPrediction = undefined;
  feedbackShown.clear(); lastTurnWasWait = false; predOptIn = false; predOfferable = false;   // RC2-B
  renderMissionStatus();
  renderGuide();
  renderPrediction(); renderHistory();
  if (msg && typeof msg === "object") showHint("ok", msg.title, msg.text);
  else showHint("ok", "重新開始", msg || `${LEVEL.name} 已重新開始，加油！`);
  renderBoard(); renderCargo(); renderCards();
}
const moreBtn = document.getElementById("more-btn"), moreMenu = document.getElementById("more-menu");
const restartDlg = document.getElementById("restart-dlg");
function setMenu(open) {
  moreMenu.hidden = !open;
  moreBtn.setAttribute("aria-expanded", String(open));
  if (open) renderSpeedMenu();
  if (open) { document.getElementById("menu-restart").disabled = running; document.getElementById("menu-tour").disabled = running; const rv = document.getElementById("menu-review"); if (rv) rv.disabled = running; }
  // 階段 4.5B-8：窄螢幕（390）標題列換行後「更多」按鈕在左邊，選單靠右對齊會超出畫面左緣（文字被切掉）→ 改成靠左對齊
  moreMenu.style.left = ""; moreMenu.style.right = "";
  if (open && moreMenu.getBoundingClientRect().left < 4) { moreMenu.style.left = "0"; moreMenu.style.right = "auto"; }
}
let pendingLevel = null;   // 切換關卡時借用同一個確認視窗
let pendingNextLevel = false;   // Stage 4.5C-1：任務卡「進入下一關」的確認（走正常進入流程）
const resetRestartCancel = () => { document.getElementById("restart-cancel").textContent = "取消"; };
function openRestartDialog() {
  setMenu(false);
  if (running) return;
  pendingLevel = null; pendingNextLevel = false; resetRestartCancel();
  document.getElementById("restart-title").textContent = "重新開始本關";
  document.getElementById("restart-desc").textContent = `要重新開始 ${LEVEL.name} 嗎？目前的${isBtnMode() ? "程式" : "手牌"}、貨艙、地圖進度與本關紀錄都會重新開始。`;
  document.getElementById("restart-ok").textContent = "重新開始";
  restartDlg.hidden = false;
  document.getElementById("restart-cancel").focus();
}
function closeRestartDialog() {
  restartDlg.hidden = true;
  if (pendingNextLevel) { pendingNextLevel = false; pendingLevel = null; resetRestartCancel(); document.getElementById("mission-next").focus(); return; }
  if (pendingLevel) { pendingLevel = null; document.getElementById("level-select").value = LEVEL.id; document.getElementById("level-select").focus(); }
  else moreBtn.focus();
}
/** 切換關卡：換關卡資料後，用正式的「重新開始本關」完整重置 */

function switchLevel(id) {
  if (!LEVELS[id]) return;

  if (!isLevelUnlocked(id)) {
    document.getElementById("level-select").value = LEVEL.id;
    showHint(
      "",
      "關卡尚未解鎖",
      `先完成 ${LEVELS[LEVEL_ORDER[Math.max(0, LEVEL_ORDER.indexOf(id)-1)]].name}，就能繼續挑戰。`
    );
    return;
  }

  LEVEL = LEVELS[id];
  applyInputLayout();   // Level 2：指令卡按鈕版面；Level 1、3：原本的手牌版面

clearDebugSandbox();
renderLevelTexts();
applyLevelBackground();
restartLevel({ title: `${LEVEL.name} 出航`, text: "先看任務和預報，再排指令、按 RUN。" });   // RC3.1-C16：進入關卡不再顯示「重新開始」

  if (LEVEL.intro && !lv2.introShown[LEVEL.id]) {
    lv2.introShown[LEVEL.id] = true;
    // 階段 4.5B-4：教學層啟用時，2-1～2-3 的開場改由不鎖畫面的教學卡說明；停用時照舊播放原本的導覽
    if (!(window.SeaTutorial && window.SeaTutorial.handlesLevelIntro(LEVEL.id))) setTimeout(() => startTour(LEVEL.intro), 300);
  }
  // RC2-C：1-4、2-1、3-1 的互動練習（只顯示入口；這次網頁第一次進入時自動開啟）
  //   RC2-F：要在教學卡定位之前顯示／隱藏入口按鈕，否則版面在卡片定位後才移動，卡片頂端會被推出畫面
  if (window.SeaPractice) SeaPractice.onLevel(LEVEL.id);
  tutEmit("levelEnter", { id: LEVEL.id, via: "switch" });
  try { if (!gameScreen.hidden) { musicScene(); fitSoon(); } } catch (e) { /* 初始化時畫面元素尚未建立 */ }
}
const levelSelect = document.getElementById("level-select");
levelSelect.addEventListener("change", () => {
  const id = levelSelect.value;
  if (running || id === LEVEL.id) { levelSelect.value = LEVEL.id; return; }
  if (records.runCount === 0 && program.length === 0) { switchLevel(id); return; }
  pendingLevel = id; pendingNextLevel = false; resetRestartCancel();
  document.getElementById("restart-title").textContent = "切換關卡";
  document.getElementById("restart-desc").textContent = `要切換到 ${LEVELS[id].name} 嗎？目前 ${LEVEL.name} 的${isBtnMode() ? "程式" : "手牌"}、貨艙、地圖進度與本關紀錄都會重新開始。`;
  document.getElementById("restart-ok").textContent = "切換";
  restartDlg.hidden = false;
  document.getElementById("restart-cancel").focus();
});
moreBtn.addEventListener("click", e => { e.stopPropagation(); setMenu(moreMenu.hidden); });
document.addEventListener("click", e => { if (!moreMenu.hidden && !e.target.closest(".more")) setMenu(false); });
document.getElementById("menu-restart").addEventListener("click", openRestartDialog);
// ===== RC3-A2：清除遊戲紀錄（二次確認；只清本遊戲進度，聲音設定保留） =====
const clearDlg = document.getElementById("clear-dlg");
document.getElementById("menu-clear-progress").addEventListener("click", () => {
  setMenu(false); if (running) return;
  clearDlg.hidden = false; document.getElementById("clear-cancel").focus();
});
document.getElementById("clear-cancel").addEventListener("click", () => { clearDlg.hidden = true; moreBtn.focus(); });
clearDlg.addEventListener("keydown", e => { if (e.key === "Escape") { clearDlg.hidden = true; moreBtn.focus(); } });
function clearAllProgress() {
  if (window.SeaProgress) SeaProgress.clear();
  unlockedLevelIds.clear(); unlockedLevelIds.add("1-1"); completedLevelIds.clear(); badgeShown.clear();
  completedSessions.length = 0; endingShown = false;
  if (window.SeaStory && SeaStory.resetSeen) SeaStory.resetSeen();
  if (window.SeaTutorial && SeaTutorial.reset) SeaTutorial.reset();   // 教學紀錄（含保存的「跳過」）也回到初始
  refreshLevelOptions();
  switchLevel("1-1");
  setMainScreen("levels");
  showProgressNotice("遊戲紀錄已清除，從 Level 1-1 重新開始。");
}
document.getElementById("clear-ok").addEventListener("click", () => { clearDlg.hidden = true; clearAllProgress(); });
/** 進度狀態的提示（壞掉、舊版本、不能保存）：放在關卡地圖上方，不擋操作 */
function showProgressNotice(msg) {
  let el = document.getElementById("progress-notice");
  if (!el) { el = document.createElement("p"); el.id = "progress-notice"; el.className = "progress-notice"; el.setAttribute("role", "status"); document.querySelector("#level-screen .level-sub").after(el); }
  el.textContent = msg; el.hidden = !msg;
}
(function progressStatusNotice() {
  const st = window.SeaProgress && SeaProgress.status;
  const msg = { corrupt: "⚠️ 這台電腦上的遊戲紀錄無法讀取，已從 Level 1-1 開始。", old: "ℹ️ 已沿用舊版本的遊戲紀錄。", blocked: "ℹ️ 這個瀏覽器不允許保存紀錄：關閉網頁後進度不會保留。" }[st];
  if (msg) showProgressNotice(msg);
})();

// ===== 操作導覽（逐步聚焦；只是 UI 教學層，不抽牌、不動船、不改程式／預判／紀錄） =====
const TOUR_STEPS = [
  { sel: ".b-mission", title: "任務", text: "先看看這一關要完成什麼。<br>每一關都有不同的任務目標，完成指定條件就能過關。" },
  { sel: ".mapcard",   title: "海洋地圖", text: "這裡是海洋地圖。<br>地圖上會看到小船、海廢、礁石與處理區。<br>小船不能直接用滑鼠控制，只能透過指令行動。" },
  { sel: ".b-hand",    title: "手牌", text: "這些是移動指令卡。<br>點擊「前進、後退、左轉、右轉」等卡片，就能把指令加入下方的程式編排區。" },
  { sel: ".b-cmd",     title: "常駐指令", text: "拾取與卸載是隨時可以使用的常駐指令。<br>小船的右側是作業側。<br>拾取與卸載時，目標都必須位在船的右邊相鄰格。" },
  { sel: ".prog",      title: "程式排列區", text: "把指令排成你想執行的順序。<br>RUN 之後，系統會按照從左到右依序執行。<br>如果想修改，可以點已放入的卡片把它拿回。" },
  { sel: "#btn-run",   title: "RUN", text: "準備好了就按 RUN！<br>先想想小船會怎麼走，再看看實際執行結果。<br>如果結果和你想的不一樣，就調整程式再試一次。" },
];
// Level 2（階段 3）：指令卡按鈕版的操作說明
const TOUR_STEPS_BTN = [
  { sel: ".b-mission", title: "任務與洋流預報", text: "先看看這一關要完成什麼。<br>這裡也會顯示<b>本回合</b>和<b>下一回合</b>的洋流。" },
  { sel: ".mapcard",   title: "海洋地圖", text: "地圖上有小船、海廢、礁石與處理區。<br>小船只能透過指令行動；每回合結束時，小船和海廢會被洋流推動。" },
  { sel: ".b-btncards", title: "指令卡", text: "點一下指令卡，就會加入程式的最後面。<br>指令卡可以重複點，不會用完。<br>小船的<b>右側</b>是作業側：拾取、卸載的目標要在船的右邊相鄰格。" },
  { sel: ".prog",      title: "程式排列區", text: "指令會照編號順序執行。<b>每回合最多 5 個指令單位。</b><br>點一下已放入的指令可以選取，再用「往前／往後／刪除」調整。排錯了可以按「↶ 復原」退回上一步編輯（小船不會回到原位）。" },
  { sel: "#btn-run",   title: "RUN", text: "準備好了就按 RUN！程式全部執行完，洋流推動一次，算 1 回合。<br>結果和你想的不一樣，就修正程式再試一次。" },
  { sel: "#btn-wait",  title: "等待一回合", text: "想讓洋流先幫忙推一下？可以「等待一回合」。<br>程式會保留、不執行，只有洋流推動，也算 1 回合。" },
];
// 階段 4.3A：沒有洋流的按鈕關卡（Level 1）：不提洋流、不介紹等待一回合（完整教學留到 4.5）
const TOUR_STEPS_BTN_CALM = [
  { sel: ".b-mission", title: "任務", text: "先看看這一關要完成什麼。<br>每一關都有不同的任務目標，完成指定條件就能過關。" },
  { sel: ".mapcard",   title: "海洋地圖", text: "地圖上有小船、海廢、礁石與處理區。<br>小船不能直接用滑鼠控制，只能透過指令行動。" },
  TOUR_STEPS_BTN[2],
  TOUR_STEPS_BTN[3],
  { sel: "#btn-run",   title: "RUN", text: "準備好了就按 RUN！程式全部執行完，算 1 回合。<br>結果和你想的不一樣，就修正程式再試一次。" },
];
// 階段 4.5B-6：Level 3（有風）的按鈕版操作說明。Stage 4.5C-2：小船和海廢一起先被洋流、再被風推
const TOUR_STEPS_BTN_WEATHER = [
  { sel: ".b-mission", title: "任務與環境預報", text: "先看看這一關要完成什麼。<br>這裡也會顯示<b>下一回合</b>的洋流、風和霧。" },
  { sel: ".mapcard",   title: "海洋地圖", text: "地圖上有小船、海廢、礁石與處理區。<br>每回合結束時，<b>小船和海廢</b>會先被<b>洋流</b>推，再被<b>風</b>推；小船遇到障礙物會停住，船頭方向不變。" },
  TOUR_STEPS_BTN[2],
  TOUR_STEPS_BTN[3],
  { sel: "#btn-run",   title: "RUN", text: "準備好了就按 RUN！程式全部執行完，洋流和風各推動海廢一次，算 1 回合。<br>結果和你想的不一樣，就修正程式再試一次。" },
  { sel: "#btn-wait",  title: "等待一回合", text: "想讓環境先變化一下？可以「等待一回合」。<br>程式會保留、不執行，只有洋流和風推動小船和海廢，也算 1 回合。" },
];
/** 有迴圈的關卡：在「程式排列區」那一步補上迴圈怎麼算 */
const withLoopNote = steps => steps.map(st => {   // RC2-B：上限依關卡設定（Level 1：5、Level 2：6、Level 3：8）
  if (st !== TOUR_STEPS_BTN[3]) return st;
  let text = st.text.replace("每回合最多 5 個指令單位", `每回合最多 ${cmdLimit()} 個指令單位`);
  if (editorHas("loop")) text = text.replace("</b><br>", `</b><br>${LOOP_UNIT_NOTE}<br>`);
  return { ...st, text };
});
let tourSteps = TOUR_STEPS;
let onboardingShown = false;   // 只記在這次開啟的網頁裡（不存 localStorage，共用電腦也不會影響下一位學生）
let tourIndex = -1;
const tourEl = document.getElementById("tour");
const tourOpen = () => !tourEl.hidden;
function startTour(steps) {
  if (running) return;
  tourSteps = Array.isArray(steps) ? steps : (isBtnMode() ? withLoopNote(hasWeather() ? TOUR_STEPS_BTN_WEATHER : LEVEL.current ? TOUR_STEPS_BTN : TOUR_STEPS_BTN_CALM) : TOUR_STEPS);
  setMenu(false);
  tourEl.hidden = false;
  document.querySelector(".wrap").inert = true;   // 導覽期間暫時不能點到遊戲（狀態完全不動）
  showTourStep(0);
}
function endTour() {
  tourEl.hidden = true;
  tourIndex = -1;
  document.querySelector(".wrap").inert = false;
  window.removeEventListener("resize", placeTour);
  window.removeEventListener("scroll", placeTour, true);
}
function showTourStep(i) {
  tourIndex = i;
  const st = tourSteps[i], last = i === tourSteps.length - 1;
  document.getElementById("tour-step").textContent = `${i + 1} / ${tourSteps.length}`;
  document.getElementById("tour-title").textContent = st.title;
  document.getElementById("tour-text").innerHTML = st.text;
  document.getElementById("tour-prev").disabled = i === 0;
  document.getElementById("tour-next").textContent = last ? "開始任務" : "下一步";
  const target = document.querySelector(st.sel);
  // 依實際 DOM 位置聚焦（手機版順序不同也一樣），先捲到看得見的位置
  const r = target.getBoundingClientRect();
  if (r.top < 8 || r.bottom > innerHeight - 8) target.scrollIntoView({ block: r.height > innerHeight * .6 ? "start" : "center" });
  placeTour();
  window.addEventListener("resize", placeTour);
  window.addEventListener("scroll", placeTour, true);
  document.getElementById("tour-next").focus({ preventScroll: true });
}
/** 依目標區塊的實際位置放聚焦框與說明框；說明框一定留在螢幕內 */
function placeTour() {
  if (tourIndex < 0) return;
  const target = document.querySelector(tourSteps[tourIndex].sel);
  const r = target.getBoundingClientRect(), pad = 6, m = 12;
  const spot = document.getElementById("tour-spot"), pop = document.getElementById("tour-pop");
  Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  const pw = pop.offsetWidth, ph = pop.offsetHeight, vw = innerWidth, vh = innerHeight;
  let top, left;
  if (r.bottom + pad + m + ph <= vh) top = r.bottom + pad + m;                 // 放在下方
  else if (r.top - pad - m - ph >= 0) top = r.top - pad - m - ph;              // 放在上方
  else if (r.right + pad + m + pw <= vw) { left = r.right + pad + m; top = Math.max(m, Math.min(vh - ph - m, r.top)); }   // 放在右側
  else if (r.left - pad - m - pw >= 0) { left = r.left - pad - m - pw; top = Math.max(m, Math.min(vh - ph - m, r.top)); } // 放在左側
  else top = vh - ph - m;                                                       // 目標太大：貼在螢幕下緣
  if (left === undefined) left = r.left + r.width / 2 - pw / 2;
  left = Math.max(m, Math.min(vw - pw - m, left));
  top = Math.max(m, Math.min(vh - ph - m, top));
  pop.style.left = `${left}px`; pop.style.top = `${top}px`;
}
document.getElementById("tour-next").addEventListener("click", () => {
  if (tourIndex >= tourSteps.length - 1) endTour(); else showTourStep(tourIndex + 1);
});
document.getElementById("tour-prev").addEventListener("click", () => { if (tourIndex > 0) showTourStep(tourIndex - 1); });
document.getElementById("tour-skip").addEventListener("click", endTour);
document.getElementById("menu-tour").addEventListener("click", () => startTour());
document.addEventListener("keydown", e => {
  if (!tourOpen()) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); endTour(); }
}, true);
document.getElementById("restart-cancel").addEventListener("click", closeRestartDialog);
document.getElementById("restart-ok").addEventListener("click", () => {
  restartDlg.hidden = true;
  if (pendingNextLevel) { pendingNextLevel = false; pendingLevel = null; resetRestartCancel(); if (!running) goNextLevel(); return; }
  if (pendingLevel) { const id = pendingLevel; pendingLevel = null; switchLevel(id); return; }
  restartLevel(); moreBtn.focus();
});
restartDlg.addEventListener("click", e => { if (e.target === restartDlg) closeRestartDialog(); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!teacherDlg.hidden) closeTeacherDialog();
  else if (!restartDlg.hidden) closeRestartDialog();
  else if (!moreMenu.hidden) setMenu(false);
});


// ===== 首頁 / 關卡選擇 / 遊戲畫面 =====
const homeScreen = document.getElementById("home-screen");
const levelScreen = document.getElementById("level-screen");
const gameScreen = document.getElementById("game-screen");
/** Stage 5.1：背景音樂依畫面與 Level 切換（同一個 Level 內換關不會重播） */
function musicScene() {
  if (!window.SeaSound || typeof homeScreen === "undefined") return;
  const tier = Math.floor(LEVEL_ORDER.indexOf(LEVEL.id) / 5) + 1;
  SeaSound.scene(!homeScreen.hidden ? "home" : !levelScreen.hidden ? "select" : `level${tier}`);
}
function setMainScreen(name) {
  homeScreen.hidden = name !== "home";
  levelScreen.hidden = name !== "levels";
  gameScreen.hidden = name !== "game";
  if (name === "levels") renderLevelMap();
  musicScene();
  if (name === "game") fitSoon();
  window.scrollTo({ top: 0, behavior: "auto" });
}
// Stage 5.0：關卡選擇＝三大海域 × 五個任務站。顯示名稱只是任務摘要，不改變玩法（規則仍以 levels.js 為準）
const STATION_NAMES = {
  "1-1": "出航練習", "1-2": "分類送達", "1-3": "海廢搜查", "1-4": "迴圈航線", "1-5": "港口綜合挑戰",
  "2-1": "洋流預報", "2-2": "礁石海域", "2-3": "兩回合規劃", "2-4": "全部回收", "2-5": "洋流最終任務",
  "3-1": "風的推力", "3-2": "風力變化", "3-3": "霧中搜尋", "3-4": "解開纏繞", "3-5": "守護海洋",
};
const SEA_AREAS = [
  // RC3.2-C4／C5：徽章沿用原圖與取得條件；名稱對應「海洋能力護照」，skills＝這個海域練習過的重點（代表完成任務與練習經驗，不是能力評量）
  { tier: 1, title: "LEVEL 1", name: "海洋清理港", sub: "學習指令、分類與迴圈", island: "basic", badge: "basic", badgeName: "航線規劃家", skills: "序列・方向・分類・迴圈",
    think: "想一想：如果調整指令的順序，結果會有什麼不同？" },
  { tier: 2, title: "LEVEL 2", name: "洋流探索灣", sub: "看懂洋流預報，聰明規劃", island: "current", badge: "current", badgeName: "洋流探索家", skills: "觀察・預測・等待・規劃",
    think: "想一想：如果下一回合的洋流改變方向，你會怎麼調整計畫？" },
  { tier: 3, title: "LEVEL 3", name: "氣象觀測島", sub: "洋流、風與霧的綜合挑戰", island: "weather", badge: "weather", badgeName: "海洋策略家", skills: "分析・除錯・應變・解決問題",
    think: "想一想：當環境改變、原本的方法不再適用，你還能怎麼做？" },
];
const areaIds = tier => LEVEL_ORDER.slice((tier - 1) * 5, tier * 5);
/** RC3-A2：關卡地圖上顯示本機保存的最佳紀錄（教師模式不顯示學生紀錄以外的東西） */
const bestTxt = id => { const b = window.SeaProgress && completedLevelIds.has(id) && SeaProgress.data.best[id]; return b ? `・最佳 ${b.turns} 回合` : ""; };
const areaComplete = tier => areaIds(tier).every(id => completedLevelIds.has(id));
// RC3.1-B：教師模式＝「海洋教學中心」：十五關都是彩色、可直接進入；不顯示解鎖路線、學生完成狀態、徽章與最佳紀錄（只改顯示，共用同一套遊戲）
const LEVEL_HEAD = {
  student: { title: "海洋任務地圖", sub: "完成前一關，解鎖下一個任務站。" },
  teacher: { title: "海洋教學中心", sub: "教師模式：十五個任務站都可以直接進入示範，不會改動學生的闖關紀錄。" },
};
let levelMapHtml = "";   // RC3.1-A4：內容沒變就不重建（避免模式切換、換關時重複建立 18 張圖片造成平板卡頓）
function renderLevelHead() {
  const t = isTeacherMode(), h = LEVEL_HEAD[t ? "teacher" : "student"];
  const h1 = document.querySelector("#level-screen .level-head h1");
  if (h1 && h1.lastChild && h1.lastChild.nodeValue !== h.title) h1.lastChild.nodeValue = h.title;
  const sub = document.querySelector("#level-screen .level-sub");
  if (sub && sub.firstChild && sub.firstChild.nodeType === 3) sub.firstChild.nodeValue = h.sub;
  const lab = t ? "離開教師模式" : "教師入口";
  ["level-teacher", "home-teacher"].forEach(id => { const b = document.getElementById(id); if (b && b.textContent !== lab) { b.textContent = lab; b.setAttribute("aria-label", lab); } });
  const legend = document.querySelector("#level-screen .level-legend"); if (legend) legend.hidden = t;
}
function renderLevelMap() {
  const host = document.getElementById("level-map");
  if (!host) return;
  renderLevelHead();
  const teach = isTeacherMode();
  const html = SEA_AREAS.map(g => {
    const done = !teach && areaComplete(g.tier);
    return `<section class="level-group sea-area" data-tier="${g.tier}" aria-label="${g.title} ${g.name}">
    <div class="area-island">
      <img class="island-img" src="assets/stage5/islands/${g.island}.webp" alt="" width="320" height="320" loading="lazy" onerror="this.remove()">
      <h2 class="level-group-title"><span class="area-lv">${g.title}</span><span class="area-name">${g.name}</span><small>${g.sub}</small></h2>
      ${done ? `<img class="area-badge" src="assets/stage5/badges/${g.badge}.webp" alt="${g.badgeName}（${g.title} 五關全部完成）" title="${g.badgeName}" width="192" height="192" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'area-badge-txt',textContent:'🏅 ${g.badgeName}'}))">` : ""}
      ${done ? `<p class="area-passport">🏅 <b>${g.badgeName}</b><small>${g.skills}</small></p>` : ""}
    </div>
    <ol class="level-grid station-route">${areaIds(g.tier).map(id => {
      if (teach) return `<li><button type="button" class="level-node unlocked teach ${LEVEL.id === id ? "current" : ""}" data-level="${id}" data-tier="${g.tier}" data-st="teach" aria-label="${id} ${STATION_NAMES[id]}">
        <span class="station-disc" aria-hidden="true"><img class="mission-icon" src="assets/stage5/missions/${id}.webp" alt="" width="192" height="192" loading="lazy" onerror="this.remove()"></span>
        <span class="num">${id}</span><span class="node-label">${STATION_NAMES[id]}</span></button></li>`;
      const unlocked = isLevelUnlocked(id), completed = completedLevelIds.has(id), current = LEVEL.id === id;
      const st = completed ? "done" : unlocked ? "open" : "lock";
      const stText = completed ? "已完成" : unlocked ? "可挑戰" : "未解鎖";
      return `<li><button type="button" class="level-node ${unlocked ? "unlocked" : "locked"} ${completed ? "completed" : ""} ${current ? "current" : ""}" data-level="${id}" data-tier="${g.tier}" data-st="${st}" ${unlocked ? "" : "disabled"} aria-label="${id} ${STATION_NAMES[id]}，${stText}">
        <span class="station-disc" aria-hidden="true"><img class="mission-icon" src="assets/stage5/missions/${id}.webp" alt="" width="192" height="192" loading="lazy" onerror="this.remove()"></span>
        <span class="status" aria-hidden="true">${completed ? "✓" : unlocked ? "▶" : "🔒"}</span>
        <span class="num">${id}</span><span class="node-label">${STATION_NAMES[id]}</span><span class="st-text">${stText}${bestTxt(id)}</span></button></li>`;
    }).join("")}</ol>
  </section>`; }).join("");
  if (html === levelMapHtml && host.childElementCount) return;
  levelMapHtml = html;
  host.innerHTML = html;
}
function enterSelectedLevel(id) {
  if (!isLevelUnlocked(id) || running) return;
  if (id !== LEVEL.id) switchLevel(id);
  setMainScreen("game");
  if (LEVEL.id === "1-1" && !onboardingShown) {
    onboardingShown = true;
    // 階段 4.5B-2：教學層啟用時，第一次進入 1-1 改由九步新手教學引導；舊導覽仍可從「更多 → 操作說明」打開
    if (!(window.SeaTutorial && window.SeaTutorial.handlesOnboarding())) setTimeout(() => startTour(), 350);
  }
  tutEmit("levelEnter", { id: LEVEL.id, via: "enter" });
}
// ===== RC3.2-B1：自主出航（第一次以學生身分按 START 時選一次；記在本機進度，之後不再問） =====
// 新手出航：照原本流程（故事可跳過、1-1 新手教學）；立即出航：不播故事、不跑 1-1 主流程教學，直接進入目前要挑戰的關卡
// 兩種都從正常的學生進度開始（不解鎖任何關卡）；操作說明、互動練習、教學回顧、錯誤引導都照常
const launchTest = () => { const t = window.__TEST_CONFIG; return !t || t.launch === true; };
const needLaunch = () => launchTest() && !isTeacherMode() && !!window.SeaProgress && !SeaProgress.data.launch && completedLevelIds.size === 0;
function nextStudentLevel() { return LEVEL_ORDER.find(id => isLevelUnlocked(id) && !completedLevelIds.has(id)) || "1-1"; }
function buildLaunch() {
  if (document.getElementById("launch-dlg")) return;
  const d = document.createElement("div");
  d.className = "dlg-back launch-back"; d.id = "launch-dlg"; d.hidden = true;
  d.innerHTML = `<div class="dlg launch" role="dialog" aria-modal="true" aria-labelledby="launch-title">
    <img class="launch-cap" src="assets/stage5/captain/welcome.webp" alt="" onerror="this.remove()">
    <h2 id="launch-title">船長，準備好出航了嗎？</h2>
    <div class="launch-opts">
      <button type="button" class="launch-opt guided" id="launch-guided"><b>🧭 新手出航</b><span>跟著船長學習操作，完成第一個海洋任務！</span></button>
      <button type="button" class="launch-opt quick" id="launch-quick"><b>🚤 立即出航</b><span>自己探索操作方式，開始海洋救援任務！</span></button>
    </div></div>`;
  document.body.appendChild(d);
  document.getElementById("launch-guided").addEventListener("click", () => chooseLaunch("guided"));
  document.getElementById("launch-quick").addEventListener("click", () => chooseLaunch("quick"));
}
function openLaunch() { buildLaunch(); document.getElementById("launch-dlg").hidden = false; document.getElementById("launch-guided").focus(); }
function chooseLaunch(kind) {
  document.getElementById("launch-dlg").hidden = true;
  if (window.SeaProgress) SeaProgress.setLaunch(kind);
  if (kind === "guided") { setMainScreen("levels"); if (window.SeaStory && SeaStory.maybeAuto) SeaStory.maybeAuto(); return; }
  if (window.SeaStory && SeaStory.markSeen) SeaStory.markSeen();
  if (window.SeaTutorial && SeaTutorial.skipIntro) SeaTutorial.skipIntro();
  setMainScreen("levels");
  enterSelectedLevel(nextStudentLevel());
}
window.SeaLaunch = { isOpen: () => { const d = document.getElementById("launch-dlg"); return !!(d && !d.hidden); }, open: openLaunch, need: needLaunch };
document.getElementById("home-start").addEventListener("click", () => { if (needLaunch()) openLaunch(); else setMainScreen("levels"); });
document.getElementById("level-home").addEventListener("click", () => setMainScreen("home"));
document.getElementById("level-map").addEventListener("click", e => {
  const b = e.target.closest("[data-level]"); if (b && !b.disabled) enterSelectedLevel(b.dataset.level);
});
document.getElementById("menu-speed").addEventListener("click", () => setSpeedPref(speedPref === "fast" ? "normal" : "fast"));
renderSpeedMenu();
document.getElementById("menu-levels").addEventListener("click", () => { if (!running) { setMenu(false); setMainScreen("levels"); } });
document.getElementById("settle-levels").addEventListener("click", () => { settleDlg.hidden = true; setMainScreen("levels"); });
document.getElementById("home-how").addEventListener("click", () => {
  if (LEVEL.id !== "1-1") switchLevel("1-1");
  setMainScreen("game");
  onboardingShown = true;
  setTimeout(() => startTour(), 250);
});

// ===== 教師入口：學生畫面不顯示模式切換；教師碼只在這次頁面工作階段有效 =====
// 注意：這是前端防誤觸，不是真正安全的帳號驗證。正式部署若需要安全權限，應改用 GAS 後端驗證。
const TEACHER_CODE = "SEA2026";
const teacherDlg = document.getElementById("teacher-dlg");
const teacherCodeInput = document.getElementById("teacher-code");
function updateTeacherMenu() {
  const active = isTeacherMode();
  document.getElementById("menu-teacher").childNodes[0].nodeValue = active ? "離開教師模式" : "教師入口";
  document.getElementById("menu-teacher-sub").textContent = active ? "回到學生循序解鎖模式" : "輸入教師碼以開啟完整關卡";
}
function enterTeacherMode() {
  document.body.dataset.mode = "teacher";
  refreshLevelOptions();   // 已經包含 renderLevelMap（RC3.1-A4：不再重複呼叫）
  updateTeacherMenu();
  renderPrediction();
  showHint("ok", "教師模式已開啟", "所有關卡與教師資訊已開放；重新整理頁面後會自動回到學生模式。");
}
function leaveTeacherMode() {
  document.body.dataset.mode = "student";
  if (document.body.dataset.dev !== "1") { devtools.open = false; clearDebugSandbox(); }
  const target = unlockedLevelIds.has(LEVEL.id) ? LEVEL.id : highestUnlockedLevel();
  refreshLevelOptions();
  updateTeacherMenu();
  if (target !== LEVEL.id) switchLevel(target);
  else renderPrediction();
  showHint("", "已回到學生模式", "學生只能依序挑戰已解鎖的關卡。");
}
function openTeacherDialog() {
  setMenu(false);
  if (isTeacherMode()) { leaveTeacherMode(); return; }
  teacherCodeInput.value = "";
  document.getElementById("teacher-error").hidden = true;
  teacherDlg.hidden = false;
  setTimeout(() => teacherCodeInput.focus(), 0);
}
function closeTeacherDialog() { teacherDlg.hidden = true; teacherCodeInput.value = ""; moreBtn.focus(); }
document.getElementById("menu-teacher").addEventListener("click", openTeacherDialog);
document.getElementById("home-teacher").addEventListener("click", openTeacherDialog);
document.getElementById("level-teacher").addEventListener("click", openTeacherDialog);
document.getElementById("teacher-cancel").addEventListener("click", closeTeacherDialog);
document.getElementById("teacher-ok").addEventListener("click", () => {
  if (teacherCodeInput.value === TEACHER_CODE) { teacherDlg.hidden = true; teacherCodeInput.value = ""; enterTeacherMode(); }
  else { document.getElementById("teacher-error").hidden = false; teacherCodeInput.select(); }
});
teacherCodeInput.addEventListener("keydown", e => { if (e.key === "Enter") document.getElementById("teacher-ok").click(); });
teacherDlg.addEventListener("click", e => { if (e.target === teacherDlg) closeTeacherDialog(); });

refreshLevelOptions();
updateTeacherMenu();

// 首次開啟先停在 SEA SAVER 主畫面；進入 1-1 時才播放操作導覽。
renderLevelMap();
setMainScreen("home");


// ===== Stage 5.0：地圖依實際可用高度縮放（桌面 ≥861px）=====
// 原本只用 100vh 估算，任務說明較長（例如教師模式 3-4、3-5）時地圖底部會超出畫面。
// 這裡量地圖上緣到視窗底部的實際空間（扣掉地圖下方的貨艙列），只會「縮小」到放得下，不會放大超過原規則；學生模式最小 420px、教師模式最小 320px。
function fitBoard() {
  const root = document.body, stage = document.getElementById("board-stage");
  if (!stage || gameScreen.hidden || window.innerWidth <= 860) { root.style.removeProperty("--board-fit"); return; }
  const sr = stage.getBoundingClientRect();
  let top = sr.top + window.scrollY;
  // 嵌入的教學提示卡只是暫時出現：不因為它而縮放地圖（避免卡片出現、關閉時地圖忽大忽小）
  document.querySelectorAll(".coach.inline:not([hidden])").forEach(c => { const r = c.getBoundingClientRect(); if (r.bottom <= sr.top + 1) top -= r.height + 10; });
  const card = stage.closest(".mapcard"), bar = document.getElementById("map-bar");
  const below = (bar && !bar.hidden ? bar.getBoundingClientRect().height + 8 : 0) + (card ? parseFloat(getComputedStyle(card).paddingBottom) + 6 : 16) + 12;
  const floor = document.body.dataset.mode === "teacher" ? 320 : 420;   // 學生模式維持原本最小 420px；教師模式說明較長，可以再縮小以免超出
  const fit = Math.max(floor, Math.floor(window.innerHeight - top - below));
  const cur = root.style.getPropertyValue("--board-fit");
  if (cur !== fit + "px") root.style.setProperty("--board-fit", fit + "px");
}
var fitTimer = null;
function fitSoon() { clearTimeout(fitTimer); fitTimer = setTimeout(fitBoard, 30); }
window.addEventListener("resize", fitSoon);
if (window.ResizeObserver) { const ro = new ResizeObserver(fitSoon); const m = document.querySelector(".b-mission"); if (m) ro.observe(m); ro.observe(document.getElementById("game-screen")); }

// ===== RC2-D：品牌署名（首頁、關卡地圖、遊戲頁面；低調、不遮擋功能） =====
(function addBrandSign() {
  const make = cls => { const p = document.createElement("p"); p.className = "brand-sign " + cls; p.textContent = "MADE BY CHO BEAN"; return p; };
  const home = document.querySelector("#home-screen .home-stage"); if (home) home.appendChild(make("on-home"));
  const lv = document.querySelector("#level-screen .level-shell"); if (lv) lv.appendChild(make("on-levels"));
  const gs = document.getElementById("game-screen"); if (gs) gs.appendChild(make("on-game"));
})();
