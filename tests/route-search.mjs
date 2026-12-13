// RC2-B：任何關卡的有限路線搜尋（由 l3-route-search.mjs 擴充；研究工具，不在固定回歸中）。
// 規則：處理區不能開進去（RC2-A）、迴圈不是必要條件（RC2-B）；搜尋只用不含迴圈、≤ --len 個單位的程式（≤ 各關上限，所以找到的路線在新上限下一定合法）。
// 規則完全來自遊戲原檔（tests/lib/headless-engine.mjs 載入 js/levels.js、js/engine.js）。
// 方法：逐回合的「束搜尋」（beam search）
//   ・每回合列舉所有 0～5 個單位的指令序列（前進、後退、左轉、右轉、拾取、卸載；3-4、3-5 加解纏；不用迴圈）
//     去掉明顯多餘的序列（左轉後馬上右轉、前進後馬上後退、連續 3 次同向轉），0 個指令＝等待一回合
//   ・每個序列用引擎執行「程式＋本回合洋流與風」（和實際 RUN、預判模擬同一套），重大錯誤的序列不要
//   ・結果相同的狀態只留一個；依啟發式分數留下最好的 W 個，進入下一回合
//   ・找到第一個「主要任務完成」的狀態就停止
// 這只是有限搜尋：找不到不代表無解，找到的也不保證是最少回合。
// 用法：node route-search.mjs [--levels 1-5,3-2] [--beam 40] [--turns 16] [--len 5] [--out 檔案]
import fs from "node:fs";
import { createEngine } from "./lib/headless-engine.mjs";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LEVEL_IDS = arg("--levels", "1-1,1-2,1-3,1-4,1-5,2-1,2-2,2-3,2-4,2-5,3-1,3-2,3-3,3-4,3-5").split(",");
const BEAM = +arg("--beam", 40), MAX_TURNS = +arg("--turns", 16), OUT = arg("--out", null), LEN = +arg("--len", 5);
const PREFIX = JSON.parse(arg("--prefix", "[]")), NO_UNTANGLE = process.argv.includes("--no-untangle");   // --no-untangle：不使用解纏（RC3-B 驗證「不解纏也能過關」）   // RC3-B：先照這些回合執行（例如 RC2 報告的 3-5 先撿兩袋案例），再從那個狀態繼續搜尋
const E = createEngine();

const SEARCH = String.raw`
(function search(levelId, BEAM, MAX_TURNS, LEN, PREFIX, NO_UNTANGLE) {
  LEVEL = LEVELS[levelId];
  state = createInitialState();
  state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(); a.id = i; return a; });
  const T = ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload"].concat(LEVEL.untangleTool && !NO_UNTANGLE ? ["untangle"] : []);
  const bad = s => { for (let i = 1; i < s.length; i++) { const p = s[i - 1], c = s[i];
      if ((p === "turnLeft" && c === "turnRight") || (p === "turnRight" && c === "turnLeft") || (p === "forward" && c === "backward") || (p === "backward" && c === "forward")) return true;
      if (i >= 2 && c === p && s[i - 2] === c && (c === "turnLeft" || c === "turnRight")) return true; } return false; };
  const SEQS = [[]];
  for (let len = 1; len <= Math.min(LEN, LEVEL.cmdLimit || 5); len++) for (const s of SEQS.filter(x => x.length === len - 1)) for (const t of T) { const n = s.concat(t); if (!bad(n)) SEQS.push(n); }
  // 指令卡：和遊戲一樣，移動卡用 id 對應種類；拾取、卸載、解纏是常駐指令
  const cards = new Map(); let nid = 1;
  const item = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
  const typeOf = id => cards.get(id);
  const FIELDS = SIM_FIELDS;
  const clone = st => {
    const o = {};
    FIELDS.forEach(k => { const v = st[k]; o[k] = k === "bottles" ? v.map(w => { const a = w.slice(); a.id = w.id; a.entangled = !!w.entangled; return a; })
      : k === "cargo" ? v.map(c => ({ ...c })) : (v && typeof v === "object") ? { ...v } : v; });
    o.turns = st.turns; return o;
  };
  const load = s => { const c = clone(s); FIELDS.forEach(k => { state[k] = c[k]; }); state.turns = s.turns; };
  const zoneHave = s => LEVEL.goal ? Object.entries(LEVEL.goal).reduce((n, [z, v]) => n + Math.min(v, s.deliveredByZone[z] || 0), 0) : null;
  const goal = s => {
    if (LEVEL.requireUntangle && !s.untangles) return false;
    if (LEVEL.goal) return Object.entries(LEVEL.goal).every(([z, v]) => (s.deliveredByZone[z] || 0) >= v);
    if (LEVEL.goalKinds && !Object.entries(LEVEL.goalKinds).every(([k, n]) => (s.deliveredByKind[k] || 0) >= n)) return false;
    return s.delivered >= (LEVEL.goalTotal || LEVEL.wastes.length);
  };
  const key = s => JSON.stringify([s.ship, s.bottles.map(w => [w.id, w[0], w[1], !!w.entangled]).sort((a, b) => a[0] - b[0]), s.cargo.map(c => c.key), s.delivered, s.untangles]);
  const zoneCell = z => LEVEL[z === "A" ? "zoneA" : "zoneB"];
  const zoneOf = w => (LEVEL.variantZones && w[3] && LEVEL.variantZones[w[2] + ":" + w[3]]) || (typeof wasteZone === "function" ? wasteZone(w) : (WASTE_TYPES[w[2]] || {}).zone);
  const man = (a, b) => Math.abs(a.x - b[0]) + Math.abs(a.y - b[1]);
  const score = s => {
    const need = LEVEL.goal ? Object.values(LEVEL.goal).reduce((a, b) => a + b, 0) - zoneHave(s) : (LEVEL.goalTotal || LEVEL.wastes.length) - s.delivered;
    const kNeed = LEVEL.goalKinds ? Object.entries(LEVEL.goalKinds).reduce((n, [k, v]) => n + Math.max(0, v - (s.deliveredByKind[k] || 0)), 0) : 0;
    const plasticInCargo = s.cargo.filter(c => c.kind === "plastic").length;
    const zoneNeed = z => LEVEL.goal ? Math.max(0, LEVEL.goal[z] - (s.deliveredByZone[z] || 0)) : 1;
    let sc = (LEVEL.goal ? zoneHave(s) : s.delivered) * 1000 + s.cargo.length * 220 + Math.min(plasticInCargo, kNeed) * 250 - kNeed * 300;
    if (LEVEL.requireUntangle) sc += Math.min(s.untangles, 1) * 1500;
    const cap = LEVEL.cargoCapacity || 2;
    const free = s.bottles.filter(w => !w.entangled && zoneNeed(zoneOf(w)) > 0);
    let targets;
    if (LEVEL.requireUntangle && !s.untangles && s.bottles.some(w => w.entangled)) targets = s.bottles.filter(w => w.entangled).map(w => [w[0], w[1]]);
    else if (s.cargo.length && (s.cargo.length >= cap || s.cargo.length >= need || !free.length)) targets = [zoneCell(s.cargo[0].zone)];
    else if (kNeed > plasticInCargo && free.some(w => w[2] === "plastic")) targets = free.filter(w => w[2] === "plastic").map(w => [w[0], w[1]]);
    else targets = free.map(w => [w[0], w[1]]);
    if (targets.length) sc -= 14 * Math.min(...targets.map(t => man(s.ship, t)));
    return sc;
  };
  state.turns = 0;
  for (const seq of PREFIX || []) {   // 前置回合：用和搜尋相同的方式執行（程式＋本回合洋流與風）
    cards.clear(); nid = 1;
    const run = executeProgramSync(seq.map(item), typeOf);
    if (run.fatal) return { level: levelId, found: false, reason: "前置回合發生重大錯誤" };
    for (const ph of endOfTurnPhases(state.turns + 1)) commitPhase(ph, computePhase(ph));
    state.turns++;
  }
  let beam = [{ s: clone(state), path: (PREFIX || []).slice() }];
  let expanded = 0;
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const next = new Map();
    for (const node of beam) {
      for (const seq of SEQS) {
        load(node.s);
        cards.clear(); nid = 1;
        const run = executeProgramSync(seq.map(item), typeOf);
        if (run.fatal) continue;
        for (const ph of endOfTurnPhases(node.s.turns + 1)) commitPhase(ph, computePhase(ph));
        const s = clone(state); s.turns = node.s.turns + 1; expanded++;
        const k = key(s);
        const cand = { s, path: node.path.concat([seq]), sc: score(s) };
        if (goal(s)) return { level: levelId, found: true, turns: s.turns, path: cand.path, expanded, final: { delivered: s.delivered, byKind: s.deliveredByKind, untangles: s.untangles, windReefBlocks: s.windReefBlocks || 0, currentReefBlocks: s.currentReefBlocks || 0 } };
        const old = next.get(k);
        if (!old || old.path.reduce((n, x) => n + x.length, 0) > cand.path.reduce((n, x) => n + x.length, 0)) next.set(k, cand);
      }
    }
    beam = [...next.values()].sort((a, b) => b.sc - a.sc).slice(0, BEAM);
    if (!beam.length) return { level: levelId, found: false, turns: turn, expanded, reason: "沒有不會重大錯誤的下一步" };
  }
  return { level: levelId, found: false, turns: MAX_TURNS, expanded, best: { delivered: beam[0].s.delivered, untangles: beam[0].s.untangles, path: beam[0].path } };
})`;
const fn = E.run(SEARCH);
const out = [];
for (const id of LEVEL_IDS) {
  const t0 = Date.now();
  const r = fn(id, BEAM, MAX_TURNS, LEN, PREFIX, NO_UNTANGLE);
  r.ms = Date.now() - t0; r.beam = BEAM;
  if (r.found) { r.runs = r.path.filter(p => p.length).length; r.waits = r.path.filter(p => !p.length).length; r.units = r.path.reduce((n, p) => n + p.length, 0); }
  out.push(r);
  console.log(`${id}: ${r.found ? `找到：${r.turns} 回合（RUN ${r.runs}、等待 ${r.waits}、指令單位 ${r.units}）` : `沒有找到（${r.reason || `${MAX_TURNS} 回合內`}）`} 展開 ${r.expanded} 個狀態、${(r.ms / 1000).toFixed(1)} 秒`);
  if (r.found) r.path.forEach((p, i) => console.log(`  ${i + 1}. ${p.length ? p.join(" ") : "（等待一回合）"}`));
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
