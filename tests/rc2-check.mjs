// RC2：核心規則的 headless 測試（處理區不可進入、指令上限、迴圈非必要、解纏）。
// 直接執行遊戲原檔 js/levels.js、js/engine.js（tests/lib/headless-engine.mjs），不需要瀏覽器。
// 用法：cd tests && node rc2-check.mjs [--verbose]
import { createEngine } from "./lib/headless-engine.mjs";
const E = createEngine();
let checks = 0; const fails = [];
const VERBOSE = process.argv.includes("--verbose");
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (VERBOSE) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);

E.run(String.raw`
var LT = {};
LT.setup = function (o) {
  const base = LEVELS[o.base];
  LEVEL = Object.assign({}, base, o.reefs ? { reefs: o.reefs } : {}, o.wastes ? { wastes: o.wastes } : {});
  state = createInitialState();
  state.ship = { x: o.ship[0], y: o.ship[1], dir: o.dir || "up" };
  state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(0, 4); a.id = i; a.entangled = !!b[4]; return a; });
  state.turns = 0;
};
// 程式：字串＝指令；陣列＝迴圈（裡面是移動指令）
LT.turn = function (prog, withEnv) {
  const cards = new Map(); let nid = 1;
  const one = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
  const items = prog.map(p => Array.isArray(p) ? { kind: "loop", id: 900 + nid, body: p.map(t => (cards.set(nid, t), { id: nid++ })) } : one(p));
  const bottlesBefore = J(state.bottles.map(w => [w[0], w[1]]));
  const ev = []; const g = executeProgram(items, id => cards.get(id));
  let r = g.next(); const trace = [];
  while (!r.done) {
    const e = r.value;
    if (e.ev === "loopPass") trace.push({ pass: e.pass, ship: cellName(state.ship.x, state.ship.y), bottles: J(state.bottles.map(w => [w[0], w[1]])) });
    if (e.ev === "loopEnd") ev.push({ result: e.result, valid: e.valid, notValid: e.notValid || null, ship: cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir });
    r = g.next();
  }
  const afterProgram = cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir;
  const bottlesAfterProgram = J(state.bottles.map(w => [w[0], w[1]]));
  state.turns++;
  if (withEnv) for (const ph of endOfTurnPhases(state.turns)) commitPhase(ph, computePhase(ph));
  return { loops: ev, trace, afterProgram, final: cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir, valid: state.loopsValid || 0, used: state.loopsUsed,
    fatal: r.value && r.value.fatal ? r.value.fatal.error : null, bottlesStill: bottlesBefore === bottlesAfterProgram };
};
function J(v) { return JSON.stringify(v); }
`);
const setup = o => E.run(`LT.setup(${J(o)})`);
const turn = (p, env) => E.run(`LT.turn(${J(p)}, ${!!env})`);

console.log("A-2. 小船不能開進處理區（回收區 G1、垃圾區 B1）");
for (const lv of ["1-1", "1-4", "2-2", "3-1"]) {
  // G2 朝上前進 → G1 是回收區
  setup({ base: lv, ship: [7, 2], dir: "up", reefs: [], wastes: [] });
  let r = turn(["forward"]);
  ok(r.final === "G2:up" && !r.fatal, `${lv}：G2↑ 前進 → 停在 G2（不進回收區、不是重大錯誤）${r.final}`);
  setup({ base: lv, ship: [2, 2], dir: "down", reefs: [], wastes: [] });
  r = turn(["backward"]);
  ok(r.final === "B2:down" && !r.fatal, `${lv}：B2↓ 後退 → 停在 B2（不進垃圾區）${r.final}`);
  setup({ base: lv, ship: [7, 3], dir: "up", reefs: [], wastes: [] });
  r = turn([["forward"]]);
  ok(r.final === "G2:up" && !r.fatal && (r.loops[0] || {}).notValid === "blocked", `${lv}：G3↑ 迴圈（前進）第 2 輪被處理區擋住 → 停在 G2、迴圈不算數（${r.final} ${JSON.stringify(r.loops)}）`);
}
{
  const warn = E.run(`(() => { LT.setup({ base: "1-1", ship: [7, 2], dir: "up", reefs: [], wastes: [] }); const items = [{ kind: "card", id: 1 }]; const g = executeProgram(items, () => "forward"); let r = g.next(), ev = []; while (!r.done) { ev.push(r.value); r = g.next(); } return ev.filter(e => e.ev === "move").map(e => e.status + ":" + (e.code || "")); })()`);
  ok(JSON.stringify(warn) === JSON.stringify(["warn:ZONE"]), `前進撞處理區：條件不成立 ZONE（${JSON.stringify(warn)}）`);
}
for (const lv of ["2-2", "3-1"]) {
  // 洋流／風把小船推向處理區：停住，不算錯誤
  setup({ base: lv, ship: [7, 2], dir: "right", reefs: [], wastes: [] });
  const r = E.run(`(() => { const out = []; for (let t = 0; t < 12; t++) { state.ship = { x: 7, y: 2, dir: "right" }; const phs = endOfTurnPhases(t + 1); for (const ph of phs) { const f = computePhase(ph); if (f.ship) out.push(ph.type + ":" + ph.dir + ":" + f.ship.event); } } return out; })()`);
  const up = r.filter(x => /:up:/.test(x));
  ok(up.length === 0 || up.every(x => x.endsWith(":zone")), `${lv}：環境往北推時小船被處理區擋住（${JSON.stringify(up.slice(0, 3))}）`);
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("失敗項目：\n" + fails.map(f => "  - " + f).join("\n")); process.exit(1); }
console.log("結果：全部通過");
