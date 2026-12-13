// Stage 4.5C-2（D-10）：3-4、3-5「必須成功解纏 1 次」有沒有可能變成無法補救（研究工具，不在固定回歸中）。
// 規則來自遊戲原檔（tests/lib/headless-engine.mjs）。
// 無法補救的狀態＝還沒有成功解纏，而且地圖上已經沒有塑膠袋（全部被撿走或送達）→ 之後再也沒有東西可以解纏。
// 方法：有限束搜尋，刻意朝這個狀態走——分數＝撿走的塑膠袋數（越多越好），已經纏住的塑膠袋扣分；
//   每回合列舉 0～5 個單位的序列（含等待），寬度 W、最多 N 回合。找到就印出路線；找不到只代表在這個範圍內沒有找到。
// 另外統計：在新路線與隨機遊玩中，解纏後同一回合沒拾取時又被纏住的比例（「解纏後再纏繞」的難度）。
// 用法：node l3-untangle-search.mjs [--beam 80] [--turns 8]
import { createEngine } from "./lib/headless-engine.mjs";
import { L3_ROUTES } from "./lib/l3-routes.mjs";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BEAM = +arg("--beam", 80), TURNS = +arg("--turns", 8), LEN = +arg("--len", 5), MOVES_ONLY = process.argv.includes("--moves-only");   // RC2-B：上限 8 時用 --len 8 --moves-only（只列舉移動與拾取，數量才跑得完）
const E = createEngine();
const fn = E.run(String.raw`(function (levelId, BEAM, TURNS, LEN, MOVES_ONLY) {
  LEVEL = LEVELS[levelId];
  state = createInitialState(); state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(); a.id = i; return a; }); state.turns = 0;
  const T = MOVES_ONLY ? ["forward", "backward", "turnLeft", "turnRight", "pickup"] : ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload", "untangle"];
  const badSeq = s => { for (let i = 1; i < s.length; i++) { const p = s[i - 1], c = s[i];
    if ((p === "turnLeft" && c === "turnRight") || (p === "turnRight" && c === "turnLeft") || (p === "forward" && c === "backward") || (p === "backward" && c === "forward")) return true; } return s.includes("untangle"); };   // 不解纏（要找的是「沒有解纏就把塑膠袋清光」）
  const SEQS = [[]]; for (let len = 1; len <= LEN; len++) for (const s of SEQS.filter(x => x.length === len - 1)) for (const t of T) { const n = s.concat(t); if (!badSeq(n)) SEQS.push(n); }
  const cards = new Map(); let nid = 1;
  const item = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
  const clone = st => { const o = {}; SIM_FIELDS.forEach(k => { const v = st[k]; o[k] = k === "bottles" ? v.map(w => { const a = w.slice(); a.id = w.id; a.entangled = !!w.entangled; return a; }) : k === "cargo" ? v.map(c => ({ ...c })) : (v && typeof v === "object") ? { ...v } : v; }); o.turns = st.turns; return o; };
  const load = s => { const c = clone(s); SIM_FIELDS.forEach(k => { state[k] = c[k]; }); state.turns = s.turns; };
  const plastics = s => s.bottles.filter(w => w[2] === "plastic");
  const key = s => JSON.stringify([s.ship, s.bottles.map(w => [w.id, w[0], w[1], !!w.entangled]), s.cargo.length]);
  const total = LEVEL.wastes.filter(w => w[2] === "plastic").length;
  let beam = [{ s: clone(state), path: [] }], expanded = 0, bestRemoved = 0, everTangledFree = 0;
  for (let t = 1; t <= TURNS; t++) {
    const next = new Map();
    for (const node of beam) for (const seq of SEQS) {
      load(node.s); cards.clear(); nid = 1;
      const run = executeProgramSync(seq.map(item), id => cards.get(id)); if (run.fatal) continue;
      for (const ph of endOfTurnPhases(node.s.turns + 1)) commitPhase(ph, computePhase(ph));
      const s = clone(state); s.turns = node.s.turns + 1; expanded++;
      const left = plastics(s), tangled = left.filter(w => w.entangled).length, removed = total - left.length;
      bestRemoved = Math.max(bestRemoved, removed);
      if (!left.length && !s.untangles) return { level: levelId, dead: true, turns: s.turns, path: node.path.concat([seq]), expanded };
      if (tangled === left.length && left.length) continue;   // 剩下的塑膠袋全都纏住了 → 這條路一定要解纏，不是要找的狀態
      const sc = removed * 1000 - tangled * 400 - Math.min(...left.filter(w => !w.entangled).map(w => Math.abs(w[0] - s.ship.x) + Math.abs(w[1] - s.ship.y))) * 10;
      const k = key(s); if (!next.has(k)) next.set(k, { s, path: node.path.concat([seq]), sc });
    }
    beam = [...next.values()].sort((a, b) => b.sc - a.sc).slice(0, BEAM);
    if (!beam.length) return { level: levelId, dead: false, turns: t, expanded, bestRemoved, note: "每一條路的塑膠袋都已經全部纏住（之後一定要解纏才能撿）" };
  }
  return { level: levelId, dead: false, turns: TURNS, expanded, bestRemoved };
})`);
for (const id of ["3-4", "3-5"]) {
  const t0 = Date.now(); const r = fn(id, BEAM, TURNS, LEN, MOVES_ONLY);
  console.log(`${id}：${r.dead ? `找到無法補救的狀態：第 ${r.turns} 回合，還沒解纏，塑膠袋已全部被撿走` : `在寬度 ${BEAM}、${TURNS} 回合內沒有找到（最多撿走 ${r.bestRemoved} 個塑膠袋${r.note ? "；" + r.note : ""}）`}；展開 ${r.expanded} 個狀態、${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  if (r.dead) r.path.forEach((p, i) => console.log(`  ${i + 1}. ${p.length ? p.join(" ") : "（等待）"}`));
}

// 解纏後再纏繞：新路線裡每一次解纏，那個塑膠袋是同一回合被撿走、還是又纏住
const stat = E.run(String.raw`(function (routes) {
  const out = {};
  for (const id of ["3-4", "3-5"]) {
    LEVEL = LEVELS[id]; state = createInitialState(); state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(); a.id = i; return a; }); state.turns = 0;
    const cards = new Map(); let nid = 1;
    const item = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
    let untangles = 0, pickedSameTurn = 0, retangled = 0, firstTangle = {};
    for (const seq of routes[id]) {
      const u0 = state.untangles, tangled0 = state.bottles.filter(w => w.entangled).map(w => w.id);
      executeProgramSync(seq.map(item), x => cards.get(x)); state.turns++;
      const freed = tangled0.filter(i => state.bottles.some(w => w.id === i && !w.entangled));
      const picked = tangled0.filter(i => !state.bottles.some(w => w.id === i));
      for (const ph of endOfTurnPhases(state.turns)) commitPhase(ph, computePhase(ph));
      untangles += state.untangles - u0; pickedSameTurn += picked.length;
      retangled += freed.filter(i => state.bottles.some(w => w.id === i && w.entangled)).length;
      state.bottles.filter(w => w.entangled).forEach(w => { if (firstTangle[w.id] == null) firstTangle[w.id] = state.turns; });
    }
    out[id] = { untangles, pickedSameTurn, retangled, firstTangle };
  }
  return JSON.stringify(out);
})`)(L3_ROUTES);
console.log("新路線的解纏：" + stat);
