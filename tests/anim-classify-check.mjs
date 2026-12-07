// 4.5B-8：anim-sync 三種判定（PASS／FAIL／INCONCLUSIVE）的單元檢查：用 anim-sampler.js 的同一個判定函式
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright"); import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const pg = await (await b.newContext()).newPage();
await pg.addInitScript({ path: path.join(HERE, "lib/anim-sampler.js") }); await pg.goto("about:blank");
const cell = 60, med = 16.7;
const cases = [
  ["正常取樣、跨邊界換位置時不透明度 0（遊戲的跨邊界）", { x: 0, y: 0, op: 0 }, { x: 420, y: 0, op: .08 }, 17, "ok"],
  ["正常取樣、兩個影格都看得見的大位移（真的瞬移）", { x: 0, y: 0, op: .9 }, { x: 420, y: 0, op: .9 }, 17, "jump"],
  ["正常取樣、淡淡看得見的瞬移（不透明度 0.1／0.1）", { x: 0, y: 0, op: .1 }, { x: 420, y: 0, op: .1 }, 17, "jump"],
  ["取樣間隔異常（51ms）、兩邊都淡（0.1／0.1）", { x: 0, y: 0, op: .1 }, { x: 420, y: 0, op: .1 }, 51, "unsure"],
  ["取樣間隔異常（51ms）、兩邊都看得見（0.8／0.9）：資料不足，要重新取樣", { x: 0, y: 0, op: .8 }, { x: 420, y: 0, op: .9 }, 51, "unsure"],
  ["取樣間隔異常（117ms）、正常移動一格中的海廢（不透明度 1）：資料不足", { x: 0, y: 0, op: 1 }, { x: 25, y: 0, op: 1 }, 117, "unsure"],
  ["取樣間隔正常、正常移動（每格 17ms 移動幾 px）", { x: 0, y: 0, op: 1 }, { x: 4, y: 0, op: 1 }, 17, "ok"],
  ["取樣間隔剛好 1.5 倍（25ms）、淡（0.1／0.1）", { x: 0, y: 0, op: .1 }, { x: 420, y: 0, op: .1 }, 25, "jump"],
  ["小位移（< 0.3 格）", { x: 0, y: 0, op: 1 }, { x: 10, y: 0, op: 1 }, 51, "ok"],
  ["其中一邊完全看不見（不透明度 0.04）", { x: 0, y: 0, op: .04 }, { x: 420, y: 0, op: .9 }, 17, "ok"],
];
let bad = 0;
for (const [label, a, c, gap, want] of cases) {
  const got = await pg.evaluate(([a, c, gap, med, cell]) => window.__animClassify(a, c, gap, med, cell), [a, c, gap, med, cell]);
  console.log(`${got === want ? "✓" : "✗"} ${label}：${got}`); if (got !== want) bad++;
}
await b.close();
console.log(`\n檢查 ${cases.length} 項，${bad ? `失敗 ${bad} 項` : "全部通過"}`);
process.exit(bad ? 1 : 0);
