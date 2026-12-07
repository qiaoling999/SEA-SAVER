// Stage 4.5C-2：Level 3 環境規則（小船與海廢一起被洋流與風推動）的規則測試。
// 第 1～9 節不用瀏覽器：直接執行遊戲原檔 js/levels.js、js/engine.js（tests/lib/headless-engine.mjs），
//   用依規格事先寫好的預期值檢查每一種碰撞與阻擋。
// 第 10 節：隨機狀態的不變量檢查（不重疊、不消失、不重複、朝向不變、統計不混淆）。
// 動畫方向與真實畫面另在 env-anim-check.mjs（瀏覽器）。
// 用法：cd tests && node env-check.mjs
import { createEngine } from "./lib/headless-engine.mjs";
const E = createEngine();
let checks = 0; const fails = [];
const VERBOSE = process.argv.includes("--verbose");
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (VERBOSE) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);

// 在引擎環境裡建一個測試關卡：以 3-2 為底（有風、小船漂移、聚集上限 2），覆寫地圖與環境
E.run(String.raw`
var T = {};
T.setup = function (o) {
  const base = LEVELS[o.base || "3-2"];
  LEVEL = Object.assign({}, base, {
    reefs: o.reefs || [], wastes: o.wastes || [], zoneA: o.zoneA || [7, 1], zoneB: o.zoneB || [2, 1],
    current: { dir: o.current || "right", label: "" }, currentSeq: undefined,
    weatherSeq: [{ wind: o.wind === null ? null : { dir: (o.wind || {}).dir || "up", strength: (o.wind || {}).strength || 1, label: "" }, fog: false }],
    shipDrift: o.shipDrift !== false, allowEntangle: o.allowEntangle !== false, allowSplitEntangle: o.allowSplitEntangle !== false,
  });
  delete LEVEL.wind;
  state = createInitialState();
  state.ship = { x: o.ship[0], y: o.ship[1], dir: o.dir || "up" };
  state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(0, 4); a.id = i; a.entangled = !!b[4]; return a; });
  state.turns = 0;
};
// 執行一回合：程式（指令序列）＋回合結束環境；回傳每一階段的結果
T.turn = function (seq) {
  const cards = new Map(); let nid = 1;
  const item = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
  const run = executeProgramSync((seq || []).map(item), id => cards.get(id));
  state.turns++;
  const phases = [];
  for (const ph of endOfTurnPhases(state.turns)) {
    const res = computePhase(ph);
    commitPhase(ph, res);
    phases.push({ type: ph.type, dir: ph.dir, step: ph.step, ship: res.ship ? res.ship.event : null, shipAt: cellName(state.ship.x, state.ship.y),
      bottles: state.bottles.map(w => [w.id, cellName(w[0], w[1]), !!w.entangled]), moves: res.moves.length, blocks: res.blocks.map(b => b.reason) });
  }
  return { fatal: run.fatal ? run.fatal.error : null, phases, ship: cellName(state.ship.x, state.ship.y) + ":" + state.ship.dir,
    bottles: state.bottles.map(w => [w.id, cellName(w[0], w[1]), !!w.entangled]), cur: state.currentReefBlocks, wind: state.windReefBlocks || 0, cargo: state.cargo.length, untangles: state.untangles };
};
T.sim = function (seq) {   // 預判模擬（不改 state）
  const cards = new Map(); let nid = 1;
  const item = t => (t === "pickup" || t === "unload" || t === "untangle") ? { kind: "cmd", type: t } : (cards.set(nid, t), { kind: "card", id: nid++ });
  const r = simulateTurnCore((seq || []).map(item), id => cards.get(id), state.turns + 1);
  return { ship: cellName(r.final.ship.x, r.final.ship.y) + ":" + r.final.ship.dir, bottles: r.final.bottles.map(b => [b[0], cellName(b[1], b[2]), b[3]]) };
};
`);
const setup = o => E.run(`T.setup(${J(o)})`);
const turn = seq => E.run(`T.turn(${J(seq || [])})`);
const sim = seq => E.run(`T.sim(${J(seq || [])})`);
const cn = (x, y) => "ABCDEFGH"[x - 1] + y;
const step = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

console.log("1. 四種洋流方向：小船漂 1 格、朝向不變（無風）");
for (const d of ["up", "right", "down", "left"]) for (const dir of ["up", "left"]) {
  setup({ ship: [4, 5], dir, current: d, wind: null });
  const r = turn();
  ok(r.ship === `${cn(4 + step[d][0], 5 + step[d][1])}:${dir}` && r.phases.length === 1 && r.phases[0].ship === "drift", `洋流 ${d}、船頭 ${dir} → ${r.ship}`);
}
console.log("2. 四種風向、弱風 1 格、強風 2 格（洋流向右）");
for (const d of ["up", "right", "down", "left"]) for (const s of [1, 2]) {
  setup({ ship: [4, 4], dir: "right", current: "right", wind: { dir: d, strength: s } });
  const r = turn();
  const x = 4 + 1 + step[d][0] * s, y = 4 + step[d][1] * s;
  ok(r.ship === `${cn(x, y)}:right` && r.phases.length === 1 + s && r.phases.every(p => p.ship === "drift"), `洋流 → ＋${s === 1 ? "弱" : "強"}風 ${d} → ${r.ship}（預期 ${cn(x, y)}）階段 ${J(r.phases.map(p => p.type + (p.step || "") + ":" + p.shipAt))}`);
}
console.log("3. 洋流與風同向、反向、垂直");
for (const [name, cur, wind, want] of [["同向", "up", { dir: "up", strength: 2 }, "D2"], ["反向", "up", { dir: "down", strength: 1 }, "D5"], ["反向強風", "up", { dir: "down", strength: 2 }, "D6"], ["垂直", "up", { dir: "left", strength: 1 }, "C4"]]) {
  setup({ ship: [4, 5], dir: "down", current: cur, wind });
  const r = turn();
  ok(r.ship === `${want}:down`, `${name}（洋流 ${cur}、風 ${wind.dir}×${wind.strength}）→ ${r.ship}（預期 ${want}）`);
}
console.log("4. 阻擋：礁石、邊界、處理區、海廢（洋流與風分開統計）");
{
  setup({ ship: [4, 5], current: "right", wind: null, reefs: [[5, 5]] });
  let r = turn();
  ok(r.ship === "D5:up" && r.phases[0].ship === "reef" && r.cur === 1 && r.wind === 0, `洋流推向礁石 → 停在原格，洋流阻擋 1、風阻擋 0 ${J(r)}`);
  setup({ ship: [4, 5], current: "down", wind: { dir: "right", strength: 1 }, reefs: [[5, 6]] });
  r = turn();
  ok(r.ship === "D6:up" && r.phases[1].ship === "reef" && r.cur === 0 && r.wind === 1, `風推向礁石 → 停住，記在風阻擋（不混進洋流阻擋）${J({ ship: r.ship, cur: r.cur, wind: r.wind })}`);
  setup({ ship: [8, 4], current: "right", wind: { dir: "right", strength: 2 } });
  r = turn();
  ok(r.ship === "H4:up" && r.phases.every(p => p.ship === "edge"), `推向地圖邊界：小船不跨邊界，停在原格 ${J(r.phases.map(p => p.ship))}`);
  setup({ ship: [7, 3], current: "up", wind: { dir: "up", strength: 2 } });   // G3：往上 G2、再往上 G1 是處理區
  r = turn();
  ok(r.ship === "G2:up" && r.phases.map(p => p.ship).join() === "drift,zone,zone", `洋流到 G2，風推向處理區 G1 → 停在 G2 ${J(r.phases.map(p => p.ship + "@" + p.shipAt))}`);
  // 海廢沒有移走（被礁石擋住）→ 小船被擋
  setup({ ship: [3, 5], current: "right", wind: null, wastes: [[4, 5, "bottle"]], reefs: [[5, 5]] });
  r = turn();
  ok(r.ship === "C5:up" && r.phases[0].ship === "waste" && J(r.bottles) === J([[0, "D5", false]]), `前方海廢被礁石擋住 → 小船也停住，不重疊 ${J(r)}`);
  // 海廢同一階段移走 → 小船跟進空出的格子
  setup({ ship: [3, 5], current: "right", wind: null, wastes: [[4, 5, "bottle"]] });
  r = turn();
  ok(r.ship === "D5:up" && J(r.bottles) === J([[0, "E5", false]]), `前方海廢同時移走 → 小船跟進 D5、海廢到 E5 ${J(r)}`);
  // 小船被擋住 → 後面的海廢不能進入小船的格子
  setup({ ship: [4, 5], current: "right", wind: null, wastes: [[3, 5, "bottle"]], reefs: [[5, 5]] });
  r = turn();
  ok(r.ship === "D5:up" && J(r.bottles) === J([[0, "C5", false]]), `小船被礁石擋住 → 後面的海廢被小船擋住，不重疊 ${J(r)}`);
  // 小船移走 → 後面的海廢跟進小船空出的格子（同一階段）
  setup({ ship: [4, 5], current: "right", wind: null, wastes: [[3, 5, "bottle"]] });
  r = turn();
  ok(r.ship === "E5:up" && J(r.bottles) === J([[0, "D5", false]]), `小船移走 → 海廢跟進 D5 ${J(r)}`);
  // 海廢跨邊界，小船不跨
  setup({ ship: [8, 6], current: "right", wind: null, wastes: [[8, 5, "bottle"]] });
  r = turn();
  ok(r.ship === "H6:up" && J(r.bottles) === J([[0, "A5", false]]), `海廢跨邊界到 A5，小船停在 H6 ${J(r)}`);
}
console.log("5. 強風：第一格成功、第二格受阻 → 停在第一格");
{
  setup({ ship: [4, 6], dir: "left", current: "up", wind: { dir: "up", strength: 2 }, reefs: [[4, 3]] });   // 洋流 D5，風第 1 格 D4，第 2 格 D3 是礁石
  const r = turn();
  ok(r.ship === "D4:left" && r.phases.map(p => p.ship).join() === "drift,drift,reef" && r.wind === 1, `D6 → 洋流 D5 → 風 D4 → 第 2 格 D3 礁石：停在 D4、不回退 ${J(r.phases.map(p => p.ship + "@" + p.shipAt))}`);
  setup({ ship: [4, 6], current: "up", wind: { dir: "up", strength: 2 }, wastes: [[4, 3, "bottle"]], reefs: [[4, 2]] });   // 第 2 格的海廢被礁石擋住
  const r2 = turn();
  ok(r2.ship === "D4:up" && J(r2.bottles) === J([[0, "D3", false]]), `第 2 格的海廢被擋住沒移走 → 小船停在 D4 ${J(r2)}`);
}
console.log("6. 重大錯誤後仍然漂移；等待一回合也漂移");
{
  setup({ ship: [4, 5], dir: "up", current: "right", wind: { dir: "up", strength: 1 }, reefs: [[4, 4]] });
  let r = turn(["forward", "turnLeft"]);
  ok(r.fatal === "REEF" && r.ship === "E4:up", `前進撞礁（重大錯誤、後面的左轉不執行）→ 回合結束仍被洋流、風推到 E4，朝向不變 ${J(r)}`);
  setup({ ship: [4, 5], dir: "right", current: "left", wind: { dir: "down", strength: 2 } });
  r = turn([]);
  ok(r.ship === "C7:right", `等待一回合（沒有程式）：洋流 ← 1、強風 ↓ 2 → C7 ${J(r.ship)}`);
}
console.log("7. 聚集、拆分、纏繞、解纏（小船也在漂）");
{
  // 聚集：兩個海廢漂進同一格，小船跟在後面
  setup({ ship: [3, 5], current: "right", wind: null, wastes: [[4, 5, "bottle"], [5, 5, "cup"]], reefs: [[6, 5]] });
  let r = turn();
  ok(r.ship === "D5:up" && J(r.bottles) === J([[0, "E5", false], [1, "E5", false]]), `聚集：寶特瓶漂進 E5 和紙杯聚集（紙杯被礁石擋）；小船跟進 D5 ${J(r)}`);
  // 纏繞：塑膠袋被風推向礁石 → 纏住，小船被纏住的塑膠袋擋住
  setup({ base: "3-4", ship: [4, 6], current: "up", wind: { dir: "up", strength: 1 }, wastes: [[4, 4, "plastic", "clean"]], reefs: [[4, 2]] });
  r = turn();
  ok(J(r.bottles) === J([[0, "D2", true]]) && r.ship === "D4:up", `塑膠袋 D4 → D3 → 被風推向礁石 D2 纏住；小船 D6 → D5 → D4 ${J(r)}`);
  // 拆分：含塑膠袋的聚集撞礁
  setup({ base: "3-4", ship: [1, 8], current: "right", wind: null, wastes: [[4, 5, "plastic", "clean"], [4, 5, "bottle"]], reefs: [[5, 5]] });
  r = turn();
  ok(J(r.bottles) === J([[0, "E5", true], [1, "D5", false]]), `拆分：塑膠袋纏在 E5，寶特瓶留在 D5 ${J(r.bottles)}`);
  // 解纏：塑膠袋纏在 E5（礁石），小船在 E6 朝左（右邊是 E5）→ 解纏、拾取；之後小船仍被環境推動
  setup({ base: "3-4", ship: [5, 6], dir: "left", current: "right", wind: { dir: "up", strength: 1 }, wastes: [[5, 5, "plastic", "clean", true]], reefs: [[5, 5]] });
  r = turn(["untangle", "pickup"]);
  ok(r.untangles === 1 && r.cargo === 1 && r.bottles.length === 0 && r.ship === "F5:left", `解纏＋同一回合拾取成功；小船之後被洋流、風推到 F5 ${J(r)}`);
  // 解纏後沒拾取 → 同一回合結束又被推回礁石纏住（4.5B 已知情況，仍然存在）
  setup({ base: "3-4", ship: [4, 6], dir: "up", current: "right", wind: null, wastes: [[5, 6, "plastic", "clean", true]], reefs: [[5, 6], [6, 6]] });
  r = turn(["untangle"]);
  ok(r.untangles === 1 && J(r.bottles) === J([[0, "F6", true]]), `解纏後沒有拾取 → 回合結束被洋流推向 F6 礁石又纏住 ${J(r)}`);
}
console.log("8. 預判模擬＝實際執行（同一套引擎；含小船漂移、強風、重大錯誤）");
{
  const cases = [
    [{ ship: [4, 6], dir: "left", current: "up", wind: { dir: "up", strength: 2 }, reefs: [[4, 3]], wastes: [[2, 2, "bottle"], [6, 6, "cup"]] }, []],
    [{ ship: [4, 5], dir: "up", current: "right", wind: { dir: "up", strength: 1 }, reefs: [[4, 4]], wastes: [[5, 4, "bottle"]] }, ["forward", "turnLeft"]],
    [{ ship: [3, 5], current: "right", wind: { dir: "down", strength: 2 }, wastes: [[4, 5, "bottle"], [5, 5, "cup"]], reefs: [[6, 5]] }, ["turnRight", "pickup"]],
  ];
  for (const [o, seq] of cases) { setup(o); const s = sim(seq); const r = turn(seq); ok(s.ship === r.ship && J(s.bottles) === J(r.bottles), `模擬 ${s.ship} ＝ 實際 ${r.ship}；海廢 ${J(r.bottles)}`); }
}
console.log("9. Level 1、2 規則不變；Level 3 五關都是小船漂移");
{
  const d = E.run(`JSON.stringify(Object.fromEntries(Object.keys(LEVELS).map(id => [id, { drift: !!LEVELS[id].shipDrift, wind: !!(LEVELS[id].wind || LEVELS[id].weatherSeq) }])))`);
  const m = JSON.parse(d);
  ok(["3-1", "3-2", "3-3", "3-4", "3-5"].every(id => m[id].drift && m[id].wind), "Level 3 五關：shipDrift 與風");
  ok(["2-1", "2-2", "2-3", "2-4", "2-5"].every(id => m[id].drift && !m[id].wind), "Level 2 五關：shipDrift、沒有風（不變）");
  ok(["1-1", "1-2", "1-3", "1-4", "1-5"].every(id => !m[id].drift), "Level 1：沒有漂移（不變）");
  const ph = E.run(`LEVEL = LEVELS["2-1"]; state = createInitialState(); JSON.stringify(endOfTurnPhases(1).map(p => p.type + ":" + p.withShip))`);
  ok(ph === J(["current:true"]), `Level 2 回合結束只有洋流階段 ${ph}`);
}
console.log("10. 隨機狀態的不變量（3-1～3-5 地圖，5 種環境，600 回合）");
{
  const r = JSON.parse(E.run(String.raw`(function () {
    let seed = 11; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const T6 = ["forward", "backward", "turnLeft", "turnRight", "pickup", "unload", "untangle"];
    const bad = []; let turns = 0, drifts = 0, blocks = 0, windBlocks = 0, curBlocks = 0;
    for (const id of ["3-1", "3-2", "3-3", "3-4", "3-5"]) for (let g = 0; g < 12; g++) {
      LEVEL = LEVELS[id]; state = createInitialState(); state.bottles = LEVEL.wastes.map((b, i) => { const a = b.slice(); a.id = i; return a; }); state.turns = 0;
      for (let t = 0; t < 10; t++) {
        const before = { dir: null, n: state.bottles.length + state.cargo.length + state.delivered };
        const seq = Array.from({ length: rnd(6) }, () => T6[rnd(LEVEL.untangleTool ? 7 : 6)]);
        const cards = new Map(); let nid = 1;
        const item = x => (x === "pickup" || x === "unload" || x === "untangle") ? { kind: "cmd", type: x } : (cards.set(nid, x), { kind: "card", id: nid++ });
        const c0 = state.currentReefBlocks, w0 = state.windReefBlocks || 0;
        const sim = simulateTurnCore(seq.map(item), id2 => cards.get(id2), state.turns + 1);
        executeProgramSync(seq.map(item), id2 => cards.get(id2));
        state.turns++; turns++;
        before.dir = state.ship.dir;
        for (const ph of endOfTurnPhases(state.turns)) {
          const res = computePhase(ph); commitPhase(ph, res);
          if (res.ship) { if (res.ship.event === "drift") drifts++; else blocks++; }
          if (state.bottles.some(w => w[0] === state.ship.x && w[1] === state.ship.y)) bad.push(id + " 小船與海廢重疊 t" + state.turns + " " + ph.type);
          if (!isInsideMap(state.ship.x, state.ship.y) || isReef(state.ship.x, state.ship.y) || getZoneAt(state.ship.x, state.ship.y)) bad.push(id + " 小船在不能停的格子");
          const cnt = new Map(); state.bottles.forEach(w => { const k = w[0] + "," + w[1]; if (!isReef(w[0], w[1])) cnt.set(k, (cnt.get(k) || 0) + 1); });
          if ([...cnt.values()].some(n => n > (LEVEL.stackLimit || 2))) bad.push(id + " 聚集超過上限");
          if (new Set(state.bottles.map(w => w.id)).size !== state.bottles.length) bad.push(id + " 海廢重複");
        }
        if (state.ship.dir !== before.dir) bad.push(id + " 漂移改變了朝向");
        if (state.bottles.length + state.cargo.length + state.delivered !== before.n) bad.push(id + " 海廢數量不守恆");
        const fin = { ship: state.ship, bottles: state.bottles.map(b => [b.id, b[0], b[1], !!b.entangled]) };
        if (JSON.stringify({ ship: sim.final.ship, bottles: sim.final.bottles }) !== JSON.stringify(fin)) bad.push(id + " 模擬≠實際 t" + state.turns);
        curBlocks += state.currentReefBlocks - c0; windBlocks += (state.windReefBlocks || 0) - w0;
      }
    }
    return JSON.stringify({ bad: bad.slice(0, 10), nbad: bad.length, turns, drifts, blocks, curBlocks, windBlocks });
  })()`));
  ok(r.nbad === 0, `${r.turns} 回合：小船漂移 ${r.drifts} 次、被擋 ${r.blocks} 次（洋流礁石 ${r.curBlocks}、風礁石 ${r.windBlocks}）；不重疊、不在礁石／處理區／地圖外、聚集不超過上限、不重複、數量守恆、朝向不變、模擬＝實際 ${r.nbad ? J(r.bad) : ""}`);
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { console.log("結果：失敗"); process.exit(1); } else console.log("結果：全部通過");
