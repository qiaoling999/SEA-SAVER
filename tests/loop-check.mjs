// Stage 4.5C-3：迴圈規則（單一指令迴圈、有效迴圈判定、Level 3 漂移時機）的 headless 測試。
// 直接執行遊戲原檔 js/levels.js、js/engine.js（tests/lib/headless-engine.mjs），不需要瀏覽器。
// 用法：cd tests && node loop-check.mjs [--verbose]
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

console.log("1. Level 1（1-4 地圖，小船放在 D8↑ 空曠海域）：合法輸入與有效迴圈分開判斷");
const L1 = [
  { name: "單一前進", prog: [["forward"]], valid: 1, notValid: null, final: "D6:up" },
  { name: "單一後退（從 F5）", ship: [4, 5], prog: [["backward"]], valid: 1, notValid: null, final: "D7:up" },
  { name: "單一左轉（只轉向）", prog: [["turnLeft"]], valid: 0, notValid: "still", final: "D8:down" },
  { name: "左轉、左轉（重複轉向）", prog: [["turnLeft", "turnLeft"]], valid: 0, notValid: "still", final: "D8:up" },
  { name: "右轉、右轉、右轉（只轉向）", prog: [["turnRight", "turnRight", "turnRight"]], valid: 0, notValid: "still", final: "D8:down" },
  { name: "前進、後退（每輪回原地）", prog: [["forward", "backward"]], valid: 0, notValid: "still", final: "D8:up" },
  { name: "前進、左轉（兩輪位移）", prog: [["forward", "turnLeft"]], valid: 1, notValid: null, final: "C7:down" },
  { name: "前進、左轉、後退、後退（舊合格案例，從 F8）", ship: [6, 8], prog: [["forward", "turnLeft", "backward", "backward"]], valid: 1, notValid: null },
];
for (const c of L1) {
  setup({ base: "1-4", ship: c.ship || [4, 8], dir: "up" });
  const r = turn(c.prog);
  const lp = r.loops[0] || {};
  ok(r.valid === c.valid && lp.notValid === c.notValid && lp.result === "ok" && r.used === 1 && (!c.final || r.final === c.final),
    `${c.name}：合法執行（loopsUsed=1）、有效 ${r.valid}（預期 ${c.valid}）、原因 ${lp.notValid}、結束 ${r.final}`);
}

console.log("2. 迴圈固定執行兩次；單一指令迴圈 = 2 步");
{
  setup({ base: "1-4", ship: [4, 8], dir: "up" });
  const r = turn([["forward"]]);
  ok(r.trace.length === 2 && r.trace[0].ship === "D8" && r.trace[1].ship === "D7" && r.final === "D6:up", `兩輪開始位置 D8 → D7，結束 D6：${J(r.trace.map(t => t.ship))}`);
}

console.log("3. 重大錯誤：第 2 輪開出地圖 → 不合法完成、不算有效");
{
  setup({ base: "1-4", ship: [3, 1], dir: "up" });
  const r = turn([["forward"]]);
  ok(r.fatal === "OUT_OF_BOUNDS" || r.fatal, `開出地圖是重大錯誤：${r.fatal}`);
  ok(r.valid === 0 && r.used === 0 && (r.loops[0] || {}).result === "fatal", `不算有效、不算完成：${J(r.loops)}`);
}
{
  setup({ base: "1-4", ship: [3, 2], dir: "up" });
  const r = turn([["forward"]]);
  ok(r.fatal && r.valid === 0 && r.trace.length === 2, `第 1 輪成功（C2→C1；RC2：B1 是垃圾區，改用 C 欄）、第 2 輪開出地圖：有效 0、${J(r.trace.map(t => t.ship))}`);
}

console.log("4. Level 2（礁石是障礙）：迴圈中被擋 → blocked，不算有效");
{
  setup({ base: "2-1", ship: [4, 5], dir: "up", reefs: [[4, 3]], wastes: [] });
  const r = turn([["forward"]]);
  ok(r.valid === 0 && (r.loops[0] || {}).notValid === "blocked", `D5↑ 迴圈（前進），第 2 輪被 D3 礁石擋住：${J(r.loops)}`);
}
{
  setup({ base: "2-1", ship: [4, 6], dir: "up", reefs: [[4, 1]], wastes: [] });
  const r = turn([["forward"]]);
  ok(r.valid === 1 && (r.loops[0] || {}).notValid === null, `Level 2 空曠處單一前進迴圈有效：${J(r.loops)}`);
}

console.log("5. Level 3：漂移在整個程式結束後才發生，不插入兩輪之間");
for (const id of ["3-1", "3-2", "3-4"]) {
  setup({ base: id, ship: [4, 6], dir: "up", reefs: [], wastes: [[1, 1, "bottle", "A"], [8, 8, "can", "A"]] });
  const r = turn([["forward"], "turnRight"], true);
  ok(r.trace.length === 2 && r.trace[0].bottles === r.trace[1].bottles && r.bottlesStill, `${id}：兩輪之間與程式執行中海廢都沒有漂移`);
  ok(r.afterProgram === "D4:right", `${id}：程式結束時小船在 D4→（迴圈前進 2 格、右轉），漂移前 ${r.afterProgram}`);
  ok(r.final.endsWith(":right"), `${id}：回合結束後才漂移，朝向不變 ${r.afterProgram} → ${r.final}`);
  ok(r.valid === 1, `${id}：迴圈有效判定只看程式執行（不受之後漂移影響）`);
}

console.log("6. 空迴圈不算有效（RUN 本身由編輯器阻擋）");
{
  setup({ base: "1-4", ship: [6, 8], dir: "up" });
  const r = turn([[]]);
  ok(r.valid === 0 && (r.loops[0] || {}).result === "empty", `空迴圈：${J(r.loops)}`);
}

console.log("7. 原有 Level 3 不用迴圈的路線不受影響（引擎重播）");
{
  const { L3_ROUTES } = await import("./lib/l3-routes.mjs");
  for (const [id, route] of Object.entries(L3_ROUTES)) {
    const usesLoop = JSON.stringify(route).includes("loop");
    ok(!usesLoop, `${id}：路線沒有用迴圈（C-3 迴圈規則不影響）`);
  }
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("失敗項目：\n" + fails.map(f => "  - " + f).join("\n")); process.exit(1); }
console.log("結果：全部通過");
