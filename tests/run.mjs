#!/usr/bin/env node
// SEA SAVER 回歸測試
//   node run.mjs            依基準檔重播每一回合，逐回合比對遊戲結果
//   node run.mjs --update   重新產生基準檔（只在確認行為「應該改變」時使用）
//   node run.mjs --only 1-4 只跑名稱包含 1-4 的情境
// 環境變數：CHROME_PATH（指定瀏覽器）、TEST_SPEED（計時器加速倍數，預設 20）
import http from "node:http";
import { L3_ROUTES as L3_ROUTES_C2 } from "./lib/l3-routes.mjs";
import { RC2_ROUTES } from "./lib/rc2-routes.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const CAP5_PATHS = JSON.parse(fs.readFileSync(path.join(here, "l2-cap5-paths.json"), "utf8"));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); }
catch { playwright = require(process.env.PLAYWRIGHT_PATH || "playwright"); }

const args = process.argv.slice(2);
const UPDATE = args.includes("--update");
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const SPEED = Number(process.env.TEST_SPEED || 20);
const LEGACY_DIRS = { v1: "level2-v1", v2: "level2-v2-snag", l1cards: "level1-cards", l3cards: "level3-cards" };
const BASE_DIR = path.join(here, "baseline", ...(args.includes("--legacy") ? ["history", LEGACY_DIRS[args[args.indexOf("--legacy") + 1]] || "level2-v1"] : [])), OUT_DIR = path.join(here, "results");
fs.mkdirSync(BASE_DIR, { recursive: true }); fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------- 情境 ----------
const L1 = ["1-1", "1-2", "1-3", "1-4", "1-5"], L2 = ["2-1", "2-2", "2-3", "2-4", "2-5"], L3 = ["3-1", "3-2", "3-3", "3-4", "3-5"];
// 階段 4.3B：Level 1 按鈕版的完整路線（跨回合求解器的最少 RUN 解法，已在真實遊戲重播過關；1-4 起點 F8↑）
const L1_ROUTES = {
  "1-1": [["forward", "turnLeft", "pickup", "turnLeft", "backward"], ["backward", "backward", "backward", "turnLeft", "backward"], ["turnRight", "pickup", "backward", "turnRight", "backward"], ["backward", "backward", "unload", "turnLeft", "forward"], ["forward", "pickup", "backward", "backward", "turnRight"], ["unload"]],
  "1-2": [["forward", "forward", "pickup", "forward", "turnLeft"], ["forward", "turnLeft", "backward", "backward", "pickup"], ["turnLeft", "forward", "forward", "forward", "turnLeft"], ["forward", "turnLeft", "unload", "turnLeft", "forward"], ["forward", "pickup", "forward", "turnLeft", "backward"], ["backward", "backward", "backward", "pickup", "turnRight"], ["backward", "backward", "backward", "backward", "unload"]],
  "1-3": [["forward", "forward", "turnLeft", "forward", "turnRight"], ["forward", "pickup", "turnRight", "backward", "pickup"], ["backward", "turnLeft", "forward", "forward", "forward"], ["turnLeft", "unload", "backward", "turnRight", "backward"], ["pickup", "turnLeft", "backward", "backward", "backward"], ["turnRight", "pickup", "forward", "forward", "unload"]],
  "1-4": [[{ loop: ["forward", "turnLeft", "backward", "backward"] }], ["turnRight", "pickup", "turnLeft", "backward", "backward"], ["pickup", "backward", "turnRight", "unload", "forward"], ["forward", "turnLeft", "pickup", "turnRight", "forward"], ["forward", { loop: ["forward", "turnLeft"] }, "pickup"], ["turnLeft", "forward", "turnLeft", "unload"]],
  "1-5": [["forward", "turnLeft", "forward", "turnLeft", "backward"], ["backward", "backward", "turnRight", "pickup", "turnRight"], ["forward", "pickup", "forward", "forward", "unload"], ["backward", "backward", "turnLeft", "backward", "backward"], ["backward", "backward", "turnRight", "backward", "pickup"], ["turnRight", "forward", "forward", "pickup"], ["turnLeft", "forward", "forward", "turnLeft", "unload"]],   // RC2-B：舊路線經過處理區（RC2-A 起不能開進去）；改用 route-search.mjs 的新路線（不用迴圈）
};
// 1-4 不用迴圈的最少 RUN 路線（7 次；送達 4 個，但沒有合格迴圈）
const L1_NOLOOP_14 = [["forward", "turnLeft", "backward", "turnLeft", "backward"], ["backward", "turnRight", "pickup", "turnLeft", "backward"], ["backward", "pickup", "backward", "turnRight", "unload"], ["forward", "forward", "turnLeft", "pickup", "turnLeft"], ["backward", "backward", "backward", "turnLeft", "backward"], ["turnRight", "pickup", "turnLeft", "forward", "turnLeft"], ["unload"]];
// 階段 4.4B：Level 3 按鈕版的完整過關路線（回合求解器找到、已在真實遊戲重播過關；每回合 ≤ 5 單位；預判一律答對）
const L3_ROUTES_45B = {   // Stage 4.5C-2：小船漂移後這些路線全部失效（保留紀錄，不再執行；基準封存在 baseline/history/level3-c2-before/）
  "3-1": [["forward", "forward", "turnLeft", "backward", "pickup"], ["backward", "backward", "turnRight", "forward", "pickup"], [{ loop: ["forward", "forward"] }, "pickup", "backward"], ["turnLeft", "turnLeft", "pickup", "turnRight", "unload"], ["turnLeft", "pickup", "turnRight", "unload"]],
  "3-2": [["forward", "forward", "turnLeft", "pickup", "turnLeft"], [{ loop: ["backward", "backward"] }, "turnRight", "pickup"], ["turnLeft", "pickup", "backward", "backward", "pickup"], ["turnLeft", "forward", "forward", "turnLeft", "unload"], ["turnRight", { loop: ["backward", "backward"] }, "pickup"], [{ loop: ["forward", "forward"] }, "turnLeft", "unload"]],
  "3-3": [[{ loop: ["turnLeft", "backward", "backward", "backward"] }], ["pickup", "turnLeft", "pickup", "backward", "backward"], ["turnRight", { loop: ["backward", "backward"] }, "pickup"], ["pickup", "turnLeft", "forward", "turnLeft", "unload"], ["turnRight", "backward", "backward", "backward", "pickup"], ["forward", "forward", "forward", "turnLeft", "unload"]],
  "3-4": [["forward", "turnLeft", "pickup", "turnLeft", "backward"], ["backward", "backward", "turnRight", "untangle", "pickup"], ["turnRight", { loop: ["turnRight", "backward", "backward"] }], ["backward", "pickup", "turnLeft", "forward", "forward"], ["forward", "forward", "turnLeft", "unload", "turnRight"], ["pickup", { loop: ["backward", "backward"] }, "pickup"], [{ loop: ["forward", "forward"] }, "turnLeft", "unload"]],
  "3-5": [["forward", "pickup", "turnLeft", "pickup", "backward"], ["backward", "turnRight", "forward", "untangle", "pickup"], ["forward", { loop: ["forward", "forward"] }, "unload"], ["turnRight", "pickup", "backward", "backward", "turnLeft"], ["backward", "turnRight", "untangle", "pickup", "backward"], ["pickup", "turnRight", "pickup", "backward", "turnLeft"], ["forward", "forward", "forward", "turnLeft", "unload"]],
};
// Stage 4.5C-2：Level 3 小船也被洋流與風推動後的完整過關路線（和 completion-check 共用，見 tests/lib/l3-routes.mjs）
const L3_ROUTES = L3_ROUTES_C2;

// 封存：Level 3 抽牌時代的情境（基準在 baseline/history/level3-cards/；改成按鈕輸入後無法重播，只保留紀錄）
const ARCHIVED_L3_CARDS = [
  ...L3.map((id, i) => ({ name: `${id}-play`, level: id, seed: 1000 + (i + 5) * 17, turns: 16, kind: "play" })),
  { name: "3-2-deck", level: "3-2", seed: 31337, turns: 10, kind: "deck" },
];
// 封存：Level 1 抽牌時代的情境（基準在 baseline/history/level1-cards/；Level 1 改成按鈕輸入後無法重播，只保留紀錄）
const ARCHIVED_L1_CARDS = [
  ...L1.map((id, i) => ({ name: `${id}-play`, level: id, seed: 1000 + i * 17, turns: 14, kind: "play" })),
  { name: "1-1-deck", level: "1-1", seed: 4242, turns: 12, kind: "deck" },
  { name: "1-4-deck", level: "1-4", seed: 777, turns: 10, kind: "deck" },
  { name: "opening-guarantee", level: "1-1", seed: 9, kind: "deal" },
];
// ── Level 2 v1（階段 0～1：纏繞礁石＋撞礁重大錯誤）的情境與基準，只作歷史比較：node run.mjs --legacy v1
// 基準在 baseline/history/level2-v1/。階段 2 起 Level 2 規則已改變，這些情境預期會失敗。
const LEGACY_V1 = [
  ...L2.map((id, i) => ({ name: `${id}-play`, level: id, seed: 2000 + i * 13, turns: 14, kind: "play" })),
  { name: "2-2-deck", level: "2-2", seed: 2222, turns: 12, kind: "deck" },
  { name: "2-2-snag-rules", level: "2-2", seed: 15, kind: "script", actions: [
    { run: ["forward", "forward", "forward"] },                                   // D5，本回合洋流 ↑ → 推向 D4 纏繞礁石 → 纏住
    { run: ["forward", "pickup", "turnLeft"] },                                   // 纏住：全部條件不成立；補牌保底
    { run: ["untangle", "turnRight", "forward"] },                                // 解纏 → 同回合繼續移動
    { run: ["untangle", "turnLeft"] },                                            // 沒被纏住 → 解纏不成立
    { setup: { ship: { x: 4, y: 5, dir: "up" }, snag: false }, run: ["forward"] },             // 自己開進纏繞礁石 → 重大錯誤
    { swap: [0] },                                                                // 換牌：洋流＋小船漂移
    { setup: { ship: { x: 8, y: 8, dir: "up" }, snag: false }, run: ["turnRight"] },           // 邊緣：小船不跨邊界
  ] },
  { name: "2-1-forecast-rules", level: "2-1", seed: 16, kind: "script", actions: [
    { run: ["turnLeft"] }, { run: ["turnRight"] }, { run: ["turnRight"] }, { run: ["turnLeft"] }, { run: ["turnLeft"] },   // 預報 → → ↑ ← 循環
    { setup: { ship: { x: 6, y: 5, dir: "up" } }, run: ["turnLeft"] },            // 小船被礁石擋住
  ] },
];

// ── Level 2 v2（階段 2，礁石纏住＋解纏）：已被 v3 取代，只作歷史比較：node run.mjs --legacy v2 ──
// expect：逐回合直接檢查規格（不依賴基準）。statuses 為每一步的結果；pauses 為這次 RUN 暫停（按「繼續執行」）的次數。
const NO_WASTE = [];
const LEGACY_V2 = [
  ...L2.map((id, i) => ({ name: `l2v2-${id}-play`, level: id, seed: 5000 + i * 31, turns: 14, kind: "play", trackPauses: true })),
  { name: "l2v2-2-2-deck", level: "2-2", seed: 5222, turns: 12, kind: "deck", trackPauses: true },
  { name: "l2v2-reef-rules", level: "2-2", seed: 21, kind: "script", trackPauses: true, actions: [
    // 第 1 回合（洋流 ↑）：主動撞礁 → 停在 E7 纏住；後面的指令照樣讀取但不生效；只暫停 1 次；纏住後不漂移
    { setup: { ship: { x: 5, y: 8, dir: "up" }, wastes: NO_WASTE }, run: ["forward", "forward", "turnLeft", "forward"],
      expect: { ship: "E7:up", snag: true, statuses: ["ok", "warn", "warn", "warn"], pauses: 1, reefHits: 1 } },
    // 第 2 回合（→）：連續多個條件不成立（移動、拾取、轉向），只暫停 1 次
    { run: ["forward", "pickup", "turnRight"], expect: { ship: "E7:up", snag: true, statuses: ["warn", "warn", "warn"], pauses: 1 } },
    // 第 3 回合（↑）：解纏後後續指令正常執行；回合結束正常漂移 F6 → F5
    { run: ["untangle", "turnRight", "forward", "turnLeft", "forward"], expect: { ship: "F5:up", snag: false, statuses: ["ok", "ok", "ok", "ok", "ok"], pauses: 0, shipUntangles: 1 } },
    // 第 4 回合（←）：撞礁 → 解纏 → 再次撞礁
    { run: ["forward", "untangle", "forward"], expect: { ship: "F5:up", snag: true, statuses: ["warn", "ok", "warn"], pauses: 1, reefHits: 3, shipUntangles: 2 } },
    // 第 5 回合（↑）：解纏後移到 D5，回合結束被洋流推向 D4 礁石 → 纏住
    { run: ["untangle", "turnLeft", "forward", "forward"], expect: { ship: "D5:left", snag: true, statuses: ["ok", "ok", "ok", "ok"], pauses: 0 } },
    // 第 6 回合（→）：解纏後漂移 D5 → E5
    { run: ["untangle"], expect: { ship: "E5:left", snag: false, statuses: ["ok"], pauses: 0 } },
    // 第 7 回合（↑）：未纏住時解纏、出界都只是條件不成立，RUN 不停止
    { setup: { ship: { x: 1, y: 5, dir: "left" } }, run: ["untangle", "forward", "turnRight", "forward"],
      expect: { ship: "A3:up", snag: false, statuses: ["warn", "warn", "ok", "ok"], pauses: 1 } },
    // 第 8 回合（←）：迴圈中撞礁 → 迴圈第 2 次纏住，迴圈與後續指令不生效
    { setup: { ship: { x: 5, y: 8, dir: "up" } }, run: [{ loop: ["forward"] }, "turnLeft"],
      expect: { ship: "E7:up", snag: true, steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "warn"], ["迴圈 ×2", "warn"], ["左轉", "warn"]], pauses: 1 } },
    // 第 9 回合（↑）：纏住時換牌 → 不漂移；保底補到解纏卡
    { swap: [0], expect: { ship: "E7:up", snag: true, handHas: "untangle" } },
    // 第 10 回合（→）：地圖邊緣 → 小船停住，不纏住
    { setup: { ship: { x: 8, y: 8, dir: "up" }, snag: false }, run: ["turnLeft", "turnRight"], expect: { ship: "H8:up", snag: false, statuses: ["ok", "ok"], pauses: 0 } },
  ] },
  { name: "l2v2-loop-rules", level: "2-2", seed: 23, kind: "script", trackPauses: true, actions: [
    // 第 1 回合（↑）：迴圈第 2 次撞礁 → 迴圈未完整成功；RUN 不中止，後面解纏、轉向、前進都正常執行
    { setup: { ship: { x: 5, y: 8, dir: "up" }, wastes: NO_WASTE }, run: [{ loop: ["forward"] }, "untangle", "turnRight", "forward"],
      expect: { ship: "F6:right", snag: false, pauses: 1, loopsUsed: 0, loopsIncomplete: 1, reefHits: 1,
        steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "warn"], ["迴圈 ×2", "warn"], ["解纏", "ok"], ["右轉", "ok"], ["前進", "ok"]] } },
    // 第 2 回合（→）：迴圈第 2 次被海廢擋住 → 未完整成功；後面的指令正常執行
    { setup: { ship: { x: 2, y: 8, dir: "up" }, wastes: [[2, 6, "bottle"]] }, run: [{ loop: ["forward"] }, "turnRight", "forward"],
      expect: { ship: "D7:right", snag: false, pauses: 1, loopsUsed: 0, loopsIncomplete: 2,
        steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "warn"], ["迴圈 ×2", "warn"], ["右轉", "ok"], ["前進", "ok"]] } },
    // 第 3 回合（↑）：迴圈第 1 次出界 → 第 2 次照常執行；迴圈未完整成功；後面的指令正常執行
    { setup: { ship: { x: 1, y: 8, dir: "left" }, wastes: NO_WASTE }, run: [{ loop: ["forward", "turnRight"] }, "forward"],
      expect: { ship: "B6:right", snag: false, pauses: 1, loopsUsed: 0, loopsIncomplete: 3,
        steps: [["前進（迴圈第 1 次）", "warn"], ["右轉（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "ok"], ["右轉（迴圈第 2 次）", "ok"], ["迴圈 ×2", "warn"], ["前進", "ok"]] } },
    // 第 4 回合（←）：全部成功的迴圈 → 記為完整成功
    { setup: { ship: { x: 8, y: 8, dir: "up" } }, run: [{ loop: ["forward"] }, "turnLeft"],
      expect: { ship: "G6:left", snag: false, pauses: 0, loopsUsed: 1, loopsIncomplete: 3,
        steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "ok"], ["迴圈 ×2", "ok"], ["左轉", "ok"]] } },
  ] },
  { name: "l2v2-warn-types", level: "2-2", seed: 22, kind: "script", trackPauses: true, actions: [
    // 不同種類的條件不成立：海廢擋住、出界、右側沒有東西可拾取 → 各自記錄，只暫停 1 次
    { setup: { ship: { x: 5, y: 8, dir: "up" }, wastes: [[5, 7, "bottle"]] }, run: ["forward", "backward", "pickup", "turnLeft"],
      expect: { ship: "E8:left", snag: false, statuses: ["warn", "warn", "warn", "ok"], pauses: 1 } },
    // Level 2 不再有重大錯誤：撞礁後同一次 RUN 繼續讀取到最後
    { setup: { ship: { x: 4, y: 6, dir: "up" }, wastes: NO_WASTE }, run: ["forward", "forward", "untangle", "turnRight", "forward"],
      expect: { ship: "F5:right", snag: false, statuses: ["ok", "warn", "ok", "ok", "ok"], pauses: 1, reefHits: 1 } },   // E5，回合結束洋流 → 漂到 F5
  ] },
];

// ── Level 2 v3（現行規則）：礁石是一般障礙物。撞礁、出界 → 停在原格，條件不成立，RUN 繼續；
//    洋流把小船推向礁石 → 停在原格（洋流受礁石阻擋）；沒有纏住與解纏；每次 RUN 只在第一次條件不成立時暫停。
// expect 依規格事先寫好（不是錄下程式輸出）：船位置、每一步狀態、暫停次數、撞礁／洋流受阻／迴圈統計、預報、預判。
// 2-2 地圖：礁石 C3 F4 G5 E6 H3 D4 G7；處理區 G1、B1；洋流第 1 回合 ↑、2 →、3 ↑、4 ←，之後循環。
const L2V3 = [
  ...L2.map((id, i) => ({ name: `l2v3-${id}-play`, level: id, seed: 7000 + i * 29, turns: 14, kind: "play", trackPauses: true })),
  { name: "l2v3-reef-rules", level: "2-2", seed: 31, kind: "script", trackPauses: true, actions: [
    // 1. 主動撞礁停在原格；2. 撞礁後仍可轉向、移動（第 1 回合 ↑：F7 漂到 F6）
    { setup: { ship: { x: 5, y: 8, dir: "up" }, wastes: NO_WASTE }, run: ["forward", "forward", "turnRight", "forward"],
      expect: { ship: "F6:right", statuses: ["ok", "warn", "ok", "ok"], pauses: 1, reefHits: 1, currentReefBlocks: 0 } },
    // 撞礁結束這次 RUN（第 2 回合 →：E7 漂到 F7）
    { setup: { ship: { x: 5, y: 7, dir: "up" } }, run: ["forward"],
      expect: { ship: "F7:up", statuses: ["warn"], pauses: 1, reefHits: 2 } },
    // 7. 撞礁後下一次 RUN 直接移動；3. 洋流（↑）推向 F4 礁石 → 停在 F5；4. 預報正常更新到第 4 回合
    { run: ["forward", "forward"],
      expect: { ship: "F5:up", statuses: ["ok", "ok"], pauses: 0, reefHits: 2, currentReefBlocks: 1, forecastNow: ["第 4 回合", "← 西"], forecastNext: ["↑ 北"] } },
    // 5. 多個條件不成立（撞礁、撞礁、右側沒有海廢）只暫停一次，之後轉向前進正常（第 4 回合 ←：E5 漂到 D5）
    { run: ["forward", "forward", "pickup", "turnLeft", "forward"],
      expect: { ship: "D5:left", statuses: ["warn", "warn", "warn", "ok", "ok"], pauses: 1, reefHits: 4, forecastNow: ["第 5 回合", "↑ 北"] } },
    // 3. 洋流（↑）推向 D4 礁石 → 停在 D5；預測模擬與實際一致（階段 3 起不顯示預判，改由 simCheck 核對）
    { run: ["turnRight"],
      expect: { ship: "D5:up", statuses: ["ok"], pauses: 0, currentReefBlocks: 2, forecastNow: ["第 6 回合", "→ 東"] } },
    // 8. 出界停在原格，後續指令正常（第 6 回合 →：A4 漂到 B4）
    { setup: { ship: { x: 1, y: 5, dir: "left" } }, run: ["forward", "turnRight", "forward"],
      expect: { ship: "B4:up", statuses: ["warn", "ok", "ok"], pauses: 1 } },
    // 洋流推向地圖邊緣：停在原格，不算洋流受礁石阻擋（第 7 回合 ↑）
    { setup: { ship: { x: 4, y: 1, dir: "up" } }, run: ["turnLeft", "turnRight"],
      expect: { ship: "D1:up", statuses: ["ok", "ok"], pauses: 0, currentReefBlocks: 2 } },
  ] },
  { name: "l2v3-loop-rules", level: "2-2", seed: 32, kind: "script", trackPauses: true, actions: [
    // 6. 規格測試：迴圈第 1 次前進撞礁 → 第 2 次仍被阻擋 → 迴圈結束 → 右轉 → 前進（第 1 回合 ↑：F7 漂到 F6）
    { setup: { ship: { x: 5, y: 7, dir: "up" }, wastes: NO_WASTE }, run: [{ loop: ["forward"] }, "turnRight", "forward"],
      expect: { ship: "F6:right", pauses: 1, loopsUsed: 0, loopsIncomplete: 1, reefHits: 2,
        steps: [["前進（迴圈第 1 次）", "warn"], ["前進（迴圈第 2 次）", "warn"], ["迴圈 ×2", "warn"], ["右轉", "ok"], ["前進", "ok"]] } },
    // 迴圈第 2 次被海廢擋住 → 未完整成功，後面正常（第 2 回合 →：C7 漂到 D7）
    { setup: { ship: { x: 2, y: 8, dir: "up" }, wastes: [[2, 6, "bottle"]] }, run: [{ loop: ["forward"] }, "turnRight", "forward"],
      expect: { ship: "D7:right", pauses: 1, loopsUsed: 0, loopsIncomplete: 2,
        steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "warn"], ["迴圈 ×2", "warn"], ["右轉", "ok"], ["前進", "ok"]] } },
    // 迴圈第 1 次出界，第 2 次照常（第 3 回合 ↑：B7 漂到 B6）
    { setup: { ship: { x: 1, y: 8, dir: "left" }, wastes: NO_WASTE }, run: [{ loop: ["forward", "turnRight"] }, "forward"],
      expect: { ship: "B6:right", pauses: 1, loopsUsed: 0, loopsIncomplete: 3,
        steps: [["前進（迴圈第 1 次）", "warn"], ["右轉（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "ok"], ["右轉（迴圈第 2 次）", "ok"], ["迴圈 ×2", "warn"], ["前進", "ok"]] } },
    // 全部成功的迴圈（第 4 回合 ←：H6 漂到 G6）
    { setup: { ship: { x: 8, y: 8, dir: "up" } }, run: [{ loop: ["forward"] }, "turnLeft"],
      expect: { ship: "G6:left", pauses: 0, loopsUsed: 1, loopsIncomplete: 3,
        steps: [["前進（迴圈第 1 次）", "ok"], ["前進（迴圈第 2 次）", "ok"], ["迴圈 ×2", "ok"], ["左轉", "ok"]] } },
  ] },
  // 洋流同步漂移：小船與海廢依回合開始前的位置一起計算、一起更新（程式只轉向，不移動小船）
  { name: "l2v3-sync-rules", level: "2-2", seed: 34, kind: "script", trackPauses: true, actions: [
    // 第 1 回合 ↑：同方向同步漂移（船 A7→A6，海廢 C7→C6）
    { setup: { ship: { x: 1, y: 7, dir: "up" }, wastes: [[3, 7, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "A6:up", wastes: ["C6"], statuses: ["ok", "ok"], currentReefBlocks: 0 } },
    // 第 2 回合 →：小船受礁石阻擋（F5 前方 G5 礁石），海廢正常漂移（B8→C8）
    { setup: { ship: { x: 6, y: 5, dir: "right" }, wastes: [[2, 8, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "F5:right", wastes: ["C8"], currentReefBlocks: 1 } },
    // 第 3 回合 ↑：海廢受礁石阻擋（E7 前方 E6 礁石），小船正常漂移（A8→A7）
    { setup: { ship: { x: 1, y: 8, dir: "up" }, wastes: [[5, 7, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "A7:up", wastes: ["E7"], currentReefBlocks: 1 } },
    // 第 4 回合 ←：多個海廢同時漂移與聚集（F6 被 E6 礁石擋住；G6→F6 形成聚集；H6→G6 跟進）；小船在左邊緣停住
    { setup: { ship: { x: 1, y: 8, dir: "left" }, wastes: [[6, 6, "bottle"], [7, 6, "cup"], [8, 6, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "A8:left", wastes: ["F6", "F6", "G6"], currentReefBlocks: 1 } },
    // 第 5 回合 ↑：海廢邊界循環（C1→C8），小船同時漂移（E2→E1）
    { setup: { ship: { x: 5, y: 2, dir: "up" }, wastes: [[3, 1, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "E1:up", wastes: ["C8"] } },
    // 第 6 回合 →：海廢跟在小船後面 → 進入小船空出的格子（船 B5→C5，海廢 A5→B5）
    { setup: { ship: { x: 2, y: 5, dir: "right" }, wastes: [[1, 5, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "C5:right", wastes: ["B5"] } },
    // 第 7 回合 ↑：海廢跨邊界回到小船空出的格子（船 C8→C7，海廢 C1→C8）
    { setup: { ship: { x: 3, y: 8, dir: "up" }, wastes: [[3, 1, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "C7:up", wastes: ["C8"] } },
    // 第 8 回合 ←：小船在邊緣沒移走 → 後面的海廢被小船擋住（船 A5，海廢 B5）
    { setup: { ship: { x: 1, y: 5, dir: "left" }, wastes: [[2, 5, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "A5:left", wastes: ["B5"] } },
    // 第 9 回合 ↑：海廢在前、小船在後 → 兩者一起前進（海廢 B5→B4，船 B6→B5）
    { setup: { ship: { x: 2, y: 6, dir: "up" }, wastes: [[2, 5, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "B5:up", wastes: ["B4"] } },
    // 第 10 回合 →：海廢在前但被礁石擋住 → 小船也被海廢擋住（海廢 F7 前方 G7 礁石；船 E7）
    { setup: { ship: { x: 5, y: 7, dir: "up" }, wastes: [[6, 7, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "E7:up", wastes: ["F7"] } },
    // 第 11 回合 ↑：小船被礁石擋住沒移走 → 後面的海廢也被小船擋住（船 E7 前方 E6 礁石；海廢 E8）
    { setup: { ship: { x: 5, y: 7, dir: "up" }, wastes: [[5, 8, "bottle"]] }, run: ["turnLeft", "turnRight"],
      expect: { ship: "E7:up", wastes: ["E8"] } },
  ] },
  // 階段 3.1：研究報告中「每回合最多 5 張」的五條過關路徑（已在正式遊戲重播驗證）→ 新上限不能讓它們失效
  // RC2-A：2-5 的研究路線會開進處理區（舊引擎沒有擋），新規則下不再成立 → 不執行（2-5 改由 rc2-route-2-5 驗證可通關）
  ...Object.entries(CAP5_PATHS).filter(([k]) => /^2-\d$/.test(k) && k !== "2-5").map(([id, turns]) => ({ name: `l2cap5-path-${id}`, level: id, seed: 50, kind: "script", trackPauses: true,
    actions: turns.map(t => ({ ...(t.run ? { run: t.run } : { wait: true }), expect: { ...t.expect, refused: 0, ...(t.run ? { pauses: 0 } : {}) } })) })),
  // 階段 3：指令卡按鈕操作（全部透過真的點擊畫面）：RUN、等待一回合、指令編輯、預判移除、大量指令、停止執行、L1 版面不受影響
  { name: "l2s3-ui-2-2", level: "2-2", seed: 41, kind: "ui" },
  { name: "l2s3-ui-2-1", level: "2-1", seed: 42, kind: "ui" },
  // 階段 3.3：新版 2-4（方案 C）研究報告的六回合展示路線。期望值依報告逐回合紀錄事先寫好；操作是真的點指令卡與「等待一回合」
  { name: "l2s33-2-4-route", level: "2-4", seed: 60, kind: "script", trackPauses: true, actions: [
    { run: ["forward"],
      expect: { ship: "D6:up", wastes: ["A3", "A4", "E5", "H7"], cargo: [], delivered: 0, completed: false, refused: 0, pauses: 0, statuses: ["ok"],
        forecastNow: ["第 2 回合", "↑ 北"], forecastNext: ["↑ 北"] } },
    { run: ["turnLeft", "backward", "pickup", "backward", "backward"],
      expect: { ship: "G5:left", wastes: ["A2", "A3", "H6"], cargo: ["紙飲料杯"], completed: false, refused: 0, pauses: 0, statuses: ["ok", "ok", "ok", "ok", "ok"],
        forecastNow: ["第 3 回合", "↑ 北"], forecastNext: ["← 西"] } },
    { run: ["turnRight", "backward", "pickup", "forward", "forward"],
      expect: { ship: "G3:up", wastes: ["A1", "A2"], cargo: ["紙飲料杯", "寶特瓶"], completed: false, refused: 0, pauses: 0, statuses: ["ok", "ok", "ok", "ok", "ok"],
        currentReefBlocks: 0, forecastNow: ["第 4 回合", "← 西"], forecastNext: ["↑ 北"] } },
    // 第 4 回合 ←：等待。F3 礁石擋住小船（洋流受礁石阻擋 1 次）；塑膠袋、寶特瓶跨左邊界到 H1、H2
    { wait: true,
      expect: { ship: "G3:up", wastes: ["H1", "H2"], cargo: ["紙飲料杯", "寶特瓶"], completed: false, currentReefBlocks: 1, forecastNow: ["第 5 回合", "↑ 北"], forecastNext: ["↑ 北"] } },
    { run: ["forward", "pickup", "turnLeft", "backward", "pickup"],
      expect: { ship: "H1:left", wastes: [], cargo: ["紙飲料杯", "寶特瓶", "寶特瓶", "乾淨塑膠袋"], completed: false, refused: 0, pauses: 0, statuses: ["ok", "ok", "ok", "ok", "ok"],
        forecastNow: ["第 6 回合", "↑ 北"], forecastNext: ["↑ 北"] } },
    // 第 6 回合：H1 朝下，右側是 G1 的 A 回收區 → 卸載全部 4 個 → 過關
    { run: ["turnLeft", "unload"],
      expect: { ship: "H1:down", cargo: [], delivered: 4, completed: true, refused: 0, pauses: 0, statuses: ["ok", "ok"] } },
  ] },
  // 階段 3.3：新版 2-4 的規則檢查（只送 3 個不過關、五張上限、右側拾取、F3 礁石、跨邊界）
  { name: "l2s33-2-4-rules", level: "2-4", seed: 61, kind: "script", trackPauses: true, actions: [
    // 第 1 回合 ↑：RC2-B 起 Level 2 上限 6 個單位仍有效（第 7 個被擋下，只執行 6 個）
    { run: ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft"],
      expect: { ship: "D7:up", refused: 1, statuses: ["ok", "ok", "ok", "ok", "ok", "ok"], pauses: 0, wastes: ["A3", "A4", "E5", "H7"] } },
    // 第 2 回合 ↑：拾取只看右側（右側是 D6 的海廢才算）；左側 C7 的海廢撿不到
    { setup: { ship: { x: 4, y: 7, dir: "up" }, wastes: [[3, 7, "bottle"]] }, run: ["pickup"],
      expect: { ship: "D6:up", cargo: [], statuses: ["warn"], pauses: 1, wastes: ["C6"] } },
    // 第 3 回合 ↑：在 G4 朝上連續拾取 3 個（H4、H3、H2），只有 3 個海廢在地圖上
    { setup: { ship: { x: 7, y: 4, dir: "up" }, wastes: [[8, 2, "plastic", "clean"], [8, 3, "bottle"], [8, 4, "bottle"]] }, run: ["pickup", "forward", "pickup", "forward", "pickup"],
      expect: { ship: "G2:up", cargo: ["寶特瓶", "寶特瓶", "乾淨塑膠袋"], statuses: ["ok", "ok", "ok", "ok", "ok"], pauses: 0, wastes: [] } },
    // 第 4 回合 ←：只送達 3 個（含塑膠袋）→ 不能過關；G2 朝左時右側是 G1；洋流 ← 把小船推到 F2
    { run: ["turnLeft", "unload"],
      expect: { ship: "F2:left", delivered: 3, completed: false, statuses: ["ok", "ok"], pauses: 0 } },
    // 第 5 回合 ↑：G3 的小船被 F3 礁石擋不到（洋流 ↑ 推到 G2）；海廢跨上邊界：H1 → H8
    { setup: { ship: { x: 7, y: 3, dir: "up" }, wastes: [[8, 1, "cup"]] }, run: ["turnRight", "turnLeft"],
      expect: { ship: "G2:up", wastes: ["H8"], completed: false } },
    // 第 6～8 回合 ↑：等待（只有洋流推動，H8 的紙杯往上漂）
    { wait: true, expect: { ship: "G2:up", wastes: ["H7"] } },   // G2 往上是處理區 G1 → 小船被擋住
    { wait: true, expect: { wastes: ["H6"] } },
    { wait: true, expect: { wastes: ["H5"], forecastNow: ["第 9 回合", "← 西"] } },
    // 第 9 回合 ←：小船停在 G3 等待 → F3 礁石擋住小船（不被推走）；A2 的海廢跨左邊界到 H2
    { setup: { ship: { x: 7, y: 3, dir: "up" }, wastes: [[1, 2, "bottle"]] }, wait: true, expect: { ship: "G3:up", wastes: ["H2"], completed: false } },
  ] },
  { name: "l2s33-ui-2-4", level: "2-4", seed: 62, kind: "ui24" },
  { name: "l2v3-warn-types", level: "2-2", seed: 33, kind: "script", trackPauses: true, actions: [
    // 海廢擋住、出界、右側沒有海廢：各自記錄，只暫停 1 次。回合結束 E7 寶特瓶被 E6 礁石擋住、小船被寶特瓶擋住
    { setup: { ship: { x: 5, y: 8, dir: "up" }, wastes: [[5, 7, "bottle"]] }, run: ["forward", "backward", "pickup", "turnLeft"],
      expect: { ship: "E8:left", statuses: ["warn", "warn", "warn", "ok"], pauses: 1, currentReefBlocks: 0 } },
    // Level 2 沒有重大錯誤：撞礁後同一次 RUN 讀取到最後（第 2 回合 →：E5 漂到 F5）
    { setup: { ship: { x: 4, y: 6, dir: "up" }, wastes: NO_WASTE }, run: ["forward", "forward", "turnRight", "forward"],
      expect: { ship: "F5:right", statuses: ["ok", "warn", "ok", "ok"], pauses: 1, reefHits: 1 } },
  ] },
];

const LEGACY_ARG = args.includes("--legacy") ? (args[args.indexOf("--legacy") + 1] || "v1") : null;
const SCENARIOS = LEGACY_ARG ? (LEGACY_ARG === "v2" ? LEGACY_V2 : LEGACY_ARG === "l1cards" ? ARCHIVED_L1_CARDS : LEGACY_ARG === "l3cards" ? ARCHIVED_L3_CARDS : LEGACY_V1) : [
  // 階段 4.3B：Level 1 改成按鈕輸入。原本依賴抽牌的 1-x-play、1-1-deck、1-4-deck、opening-guarantee 封存到
  //   baseline/history/level1-cards/（定義在 ARCHIVED_L1_CARDS），改由下面的按鈕版隨機遊玩與完整路線取代。
  // 階段 4.4B：Level 3 改成按鈕輸入。原本依賴抽牌的 3-x-play、3-2-deck 封存到 baseline/history/level3-cards/（定義在 ARCHIVED_L3_CARDS），
  //   改由下面的按鈕版隨機遊玩（含等待一回合）與完整過關路線（含預判、霧天預判、解纏、迴圈）取代。
  ...L3.map((id, i) => ({ name: `l3b-${id}-play`, level: id, seed: 9500 + i * 41, turns: 16, kind: "play", trackPauses: true })),
  ...Object.entries(L3_ROUTES).map(([id, runs]) => ({ name: `l3b-${id}-route`, level: id, seed: 80, kind: "script", trackPauses: true,
    actions: runs.map((r, k) => ({ run: r, answer: "correct", expect: { completed: k === runs.length - 1 } })) })),
  ...L1.map((id, i) => ({ name: `l1b-${id}-play`, level: id, seed: 9000 + i * 37, turns: 14, kind: "play", trackPauses: true })),
  // 完整路線：跨回合求解器找到的最少 RUN 解法（每次 RUN 最多 5 個單位；1-4、1-5 含合格迴圈），最後一回合必須過關
  ...Object.entries(L1_ROUTES).map(([id, runs]) => ({ name: `l1b-${id}-route`, level: id, seed: 70, kind: "script", trackPauses: true,
    actions: runs.map((r, k) => ({ run: r, ...(k === runs.length - 1 ? { expect: { completed: true } } : { expect: { completed: false } }) })) })),
  // 1-4：海廢全部送達，但沒有合格迴圈 → 不能過關（不用迴圈、或迴圈結束時位置沒變）
  // RC2-B：迴圈改為額外挑戰 → 不用迴圈、海廢送達 4 個就過關（舊規則：不能過關）
  { name: "l1b-1-4-noloop", level: "1-4", seed: 71, kind: "script", trackPauses: true, actions: L1_NOLOOP_14.map((r, k, a) => ({ run: r, ...(k === a.length - 1 ? { expect: { delivered: 4, completed: true } } : {}) })) },
  // RC2-B：迴圈只轉向不算有效迴圈，但迴圈已不是通關條件 → 一樣過關
  { name: "l1b-1-4-still-loop", level: "1-4", seed: 72, kind: "script", trackPauses: true, actions: L1_NOLOOP_14.map((r, k, a) => ({ run: k === a.length - 1 ? [{ loop: ["turnLeft", "turnRight"] }, ...r] : r, ...(k === a.length - 1 ? { expect: { delivered: 4, completed: true, loopsUsed: 1 } } : {}) })) },
  // RC2-B：新規則（處理區不能進入、迴圈非必要、上限 5／6／8）下 Level 1、2 每一關都有可行路線（Level 3 見 l3b-*-route）
  ...Object.entries(RC2_ROUTES).filter(([id]) => !id.startsWith("3-")).map(([id, runs]) => ({ name: `rc2-route-${id}`, level: id, seed: 120, kind: "script", trackPauses: true,
    actions: runs.map((r, k) => ({ run: r, expect: { completed: k === runs.length - 1 } })) })),
  ...L2V3,
  // ── 規則情境：固定操作，逐條檢查規則 ──
  { name: "1-1-rules", level: "1-1", seed: 11, kind: "script", actions: [
    { run: ["forward", "forward"] },                                              // E7，再前進 E6 有海廢 → 條件不成立
    { setup: { ship: { x: 5, y: 7, dir: "left" } }, run: ["forward", "turnRight", "forward", "forward"] },   // D7 → 朝上撞 D6 礁石 → 重大錯誤，後面未執行
    { setup: { ship: { x: 1, y: 8, dir: "left" } }, run: ["forward", "turnRight"] },                        // A8 往左出界 → 重大錯誤
    { setup: { faceWaste: 0 }, run: ["pickup", "pickup", "turnLeft", "turnRight"] },                       // 撿 E6 寶特瓶；再撿一次右側沒東西
    { setup: { faceWaste: 1 }, run: ["pickup", "turnLeft", "turnRight"] },                                 // 撿 F4，貨艙 2/2
    { setup: { faceWaste: 2 }, run: ["pickup", "turnLeft", "turnRight"] },                                 // 貨艙已滿
    { setup: { ship: { x: 2, y: 2, dir: "left" } }, run: ["unload", "turnLeft", "turnRight"] },            // B 區卸寶特瓶 → 卸錯區
    { setup: { ship: { x: 7, y: 2, dir: "left" } }, run: ["unload", "unload", "turnLeft", "turnRight"] },  // A 區卸載成功；再卸一次貨艙空
    { setup: { faceWaste: 2 }, run: ["pickup", "turnLeft", "turnLeft"] },
    { setup: { ship: { x: 7, y: 2, dir: "left" } }, run: ["unload", "turnLeft", "turnRight"] },            // 三個都送到 → 過關
  ] },
  { name: "1-4-loop-rules", level: "1-4", seed: 12, kind: "script", actions: [
    { setup: { ship: { x: 7, y: 8, dir: "up" } }, run: [{ loop: ["forward"] }, "turnLeft"] },   // G8 → G6，左轉（階段 4.3B：1-4 起點改 F8，這裡明確放回 G8，維持原本要測的內容）
    { setup: { ship: { x: 6, y: 8, dir: "up" } }, run: [{ loop: ["forward"] }, "turnRight"] },   // F7 → 第 2 次撞 F6 礁石，迴圈中斷
    { setup: { ship: { x: 1, y: 8, dir: "up" } }, run: [{ loop: ["forward", "turnRight"] }, "forward"] },   // 迴圈包 2 張
    { setup: { ship: { x: 8, y: 8, dir: "up" } }, run: [{ loop: ["forward", "forward"] }, "pickup"] },
    { run: [{ loop: ["turnLeft"] }, { loop: ["turnLeft"] }, "unload"] },          // 兩個迴圈
  ] },
  { name: "3-1-env-rules", level: "3-1", seed: 13, kind: "script", actions: [
    { run: ["turnLeft"] },                                                        // 原地：看洋流＋風
    { setup: { ship: { x: 8, y: 8, dir: "right" } }, run: ["forward", "turnLeft"] },   // 出界重大錯誤，環境仍更新
    { setup: { ship: { x: 6, y: 7, dir: "up" } }, run: ["forward", "forward", "turnLeft"] },   // F6 → 撞 F5 礁石：重大錯誤，環境仍更新
    { wait: true },                                                               // 等待一回合也會更新環境（階段 4.4B：抽牌時代是「換牌」，基準另存於 history/level3-cards）
    { setup: { faceWaste: 5 }, run: ["pickup", "turnLeft", "turnRight"] },
    { run: ["turnLeft", "turnLeft"] },
  ] },
  { name: "3-4-entangle-rules", level: "3-4", seed: 14, kind: "script", actions: [
    { run: ["turnLeft"] },                                                        // F6 塑膠袋被洋流推向 G6 礁石
    { run: ["turnRight"] },
    { setup: { faceWaste: 1 }, run: ["pickup", "turnLeft", "turnRight"] },                                 // 纏住的塑膠袋不能直接拾取
    { setup: { faceWaste: 1 }, run: ["untangle", "pickup", "turnLeft", "turnRight"] },                     // 解纏後拾取
    { setup: { ship: { x: 1, y: 8, dir: "up" } }, run: ["untangle", "turnLeft", "turnRight"] },            // 右側沒有纏住的海廢 → 解纏不成立
    { setup: { faceWaste: 0 }, run: ["pickup", "turnLeft"] },
  ] },
];

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const MOVES = ["forward", "forward", "forward", "backward", "turnLeft", "turnRight"];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function randomSpec(r, info) {
  const spec = [];
  let cardsLeft = 1 + Math.floor(r() * 5);
  if (info.hasLoop && r() < 0.35 && cardsLeft >= 2) {
    const body = Array.from({ length: Math.min(cardsLeft - 1, 1 + Math.floor(r() * 2)) }, () => pick(r, MOVES));
    spec.push({ loop: body }); cardsLeft -= 1 + body.length;
  }
  while (cardsLeft-- > 0) spec.splice(Math.floor(r() * (spec.length + 1)), 0, pick(r, MOVES));
  if (r() < 0.35) spec.splice(Math.floor(r() * (spec.length + 1)), 0, "pickup");
  if (r() < 0.25) spec.push("unload");
  if (info.untangle && r() < 0.25) spec.splice(Math.floor(r() * (spec.length + 1)), 0, "untangle");
  return spec;
}
/** 有迴圈卡的關卡：把開頭兩個相同的移動改成「迴圈×2 包一張」，讓自動玩家也會用到迴圈 */
function loopify(spec, info) {
  if (!info.hasLoop) return spec;
  const i = spec.findIndex((t, k) => typeof t === "string" && MOVES.includes(t) && spec[k + 1] === t);
  return i < 0 ? spec : [...spec.slice(0, i), { loop: [spec[i]] }, ...spec.slice(i + 2)];
}

// ---------- 靜態伺服器 ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/index.html`;

const browser = await playwright.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const driverSrc = fs.readFileSync(path.join(here, "lib/driver.js"), "utf8");

async function openLevel(sc) {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1400, height: 1000 } });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG=${JSON.stringify({ seed: sc.seed, speed: SPEED })};` });
  await ctx.addInitScript({ content: driverSrc });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e.message)));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|fonts\.g/.test(m.text())) errors.push("console: " + m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(URL0);
  await page.evaluate(id => { enterTeacherMode(); enterSelectedLevel(id); }, sc.level);
  await sleep(150);
  await closeOverlays(page);
  return { ctx, page, errors };
}
async function closeOverlays(page) {
  for (let k = 0; k < 4; k++) {
    if (await page.isVisible("#tour-skip").catch(() => false)) { await page.click("#tour-skip"); await sleep(40); continue; }
    break;
  }
}
let pauseCount = 0;
async function waitTurn(page) {
  const t0 = Date.now();
  pauseCount = 0;
  while (Date.now() - t0 < 30000) {
    await sleep(25);
    if (await page.isVisible("#btn-continue").catch(() => false)) { await page.click("#btn-continue").catch(() => {}); pauseCount++; }
    if (!(await page.evaluate(() => running))) return true;
  }
  return false;
}

async function doAction(page, act, sc) {
  const rec = { action: act };
  if (act.setup) rec.setupAt = await page.evaluate(su => __T.setup(su), act.setup);
  if (act.run || act.handRun) {
    if (act.run) { rec.entered = await page.evaluate(spec => __T.buildProgram(spec), act.run); const rf = await page.evaluate(() => __T.refused || 0); if (rf) rec.refused = rf; }
    else rec.entered = await page.evaluate(({ idx, cmds }) => {
      program = []; openLoop = null;
      const ids = idx.map(i => cards.hand[i].id);
      for (const id of ids) { addToProgram(id); if (openLoop && findCard(id).type !== "loop") closeLoop(); }
      for (const c of cmds || []) addCommandToProgram(c);
      return __T.programSpec();
    }, { idx: act.handRun, cmds: act.cmds });
    rec.answer = await page.evaluate(a => a === "correct" ? __T.answerCorrect() : __T.answerPrediction(), act.answer);   // 階段 4.4B：answer:"correct" 依模擬回答正確位置（完整路線用）
    rec.sim = await page.evaluate(() => LEVEL.current ? __T.simulateFull() : null);
    const can = await page.evaluate(() => canRun());
    if (!can) { rec.skipped = "canRun=false"; delete rec.sim; rec.outcome = await page.evaluate(() => __T.outcome()); return rec; }
    await page.click("#btn-run");
    rec.timeout = !(await waitTurn(page)) || undefined;
    if (sc.trackPauses) rec.pauses = pauseCount;
    rec.steps = await page.evaluate(() => __T.lastSteps());
    rec.prediction = await page.evaluate(() => __T.lastPrediction());
  } else if (act.wait || (act.swap && await page.evaluate(() => isBtnMode()))) {
    // Level 2（階段 3 起）：「等待一回合」（舊基準裡的換牌回合也改成等待）→ 確認視窗 → 只有洋流推動
    await page.click("#btn-wait");
    await page.click("#wait-ok");
    rec.timeout = !(await waitTurn(page)) || undefined;
    rec.waited = true;
  } else if (act.swap) {
    await page.evaluate(idx => { toggleSwap(); idx.forEach(i => swapSel.add(cards.hand[i].id)); renderCards(); }, act.swap);
    await page.click("#btn-swap");
    rec.timeout = !(await waitTurn(page)) || undefined;
  }
  rec.outcome = await page.evaluate(() => __T.outcome());
  rec.forecast = await page.evaluate(() => LEVEL.currentSeq ? [document.getElementById("fc-now").textContent, document.getElementById("fc-next").textContent, ...(document.getElementById("ship-status") ? [document.getElementById("ship-status").textContent] : [])] : undefined);
  if (sc.kind === "deck") rec.cards = await page.evaluate(() => __T.cardsState());
  if (rec.sim && rec.sim.final) {
    const o = rec.outcome, f = rec.sim.final;
    const simBottles = f.bottles.map(([id, x, y, ent]) => `${id}@${x},${y}${ent ? "!" : ""}`).sort().join(" ");
    const realBottles = await page.evaluate(() => state.bottles.map(w => `${w.id}@${w[0]},${w[1]}${w.entangled ? "!" : ""}`).sort().join(" "));
    const simShip = `${f.ship.x},${f.ship.y},${f.ship.dir}`, realShip = await page.evaluate(() => `${state.ship.x},${state.ship.y},${state.ship.dir}`);
    const realSnag = await page.evaluate(() => !!state.shipSnagged);
    rec.simCheck = { match: simBottles === realBottles && simShip === realShip && !!f.snagged === realSnag && JSON.stringify(f.cargo) === JSON.stringify(o.cargo) && f.delivered === o.delivered };
    if (!rec.simCheck.match) rec.simCheck.diff = { simBottles, realBottles, simShip, realShip, simCargo: f.cargo, realCargo: o.cargo, simDelivered: f.delivered, realDelivered: o.delivered };
  }
  delete rec.sim;
  // 規則不變量：小船永遠不會和海廢在同一格（Level 2 每回合都檢查）
  const overlap = await page.evaluate(() => LEVEL.shipDrift && state.bottles.some(w => w[0] === state.ship.x && w[1] === state.ship.y));
  if (overlap) rec.overlap = true;
  if (act.expect) {
    const ex = act.expect, o = rec.outcome, bad = [];
    const chk = (k, want, got) => { if (JSON.stringify(want) !== JSON.stringify(got)) bad.push(`${k}：規格 ${JSON.stringify(want)}，實際 ${JSON.stringify(got)}`); };
    if (ex.ship) chk("船", ex.ship, o.ship);
    if (ex.snag != null) chk("纏住", ex.snag, o.shipSnagged);
    if (ex.statuses) chk("每一步狀態", ex.statuses, (rec.steps || []).map(s => s[1]));
    if (ex.steps) chk("每一步", ex.steps, rec.steps);
    if (ex.pauses != null) chk("暫停次數", ex.pauses, rec.pauses);
    if (ex.reefHits != null) chk("撞礁次數", ex.reefHits, o.reefHits);
    if (ex.wastes) { const got = (o.bottles || []).map(b => b[1]).sort(); chk("海廢位置", ex.wastes.slice().sort(), got); }
    if (ex.currentReefBlocks != null) chk("洋流受礁石阻擋次數", ex.currentReefBlocks, o.currentReefBlocks);
    if (ex.forecastNow) for (const w of ex.forecastNow) if (!(rec.forecast || [])[0]?.includes(w)) bad.push(`本回合預報應包含「${w}」，實際「${(rec.forecast || [])[0]}」`);
    if (ex.forecastNext) for (const w of ex.forecastNext) if (!(rec.forecast || [])[1]?.includes(w)) bad.push(`下一回合預報應包含「${w}」，實際「${(rec.forecast || [])[1]}」`);
    if (ex.predTarget != null) chk("預判目標", ex.predTarget, rec.prediction && rec.prediction.targetId);
    if (ex.predMatch != null) chk("預判與實際一致", ex.predMatch, rec.prediction && rec.prediction.match);
    if (ex.completed != null) chk("過關", ex.completed, o.completed);
    if (ex.cargo) chk("貨艙", ex.cargo, o.cargo);
    if (ex.delivered != null) chk("送達數", ex.delivered, o.delivered);
    if (ex.refused != null) chk("被上限擋下的張數", ex.refused, rec.refused || 0);
    if (ex.loopsUsed != null) chk("完整成功的迴圈", ex.loopsUsed, o.loopsUsed);
    if (ex.loopsIncomplete != null) chk("未完整成功的迴圈", ex.loopsIncomplete, o.loopsIncomplete);
    if (ex.shipUntangles != null) chk("解纏成功次數", ex.shipUntangles, o.shipUntangles);
    if (ex.handHas) { const hand = await page.evaluate(() => cards.hand.map(c => c.type)); if (!hand.includes(ex.handHas)) bad.push(`手牌應有 ${ex.handHas}，實際 ${hand.join(",")}`); }
    if (rec.simCheck && !rec.simCheck.match) bad.push("預判模擬與實際執行不一致");
    rec.expectFail = bad.length ? bad : undefined;
  }
  rec.settle = await page.isVisible("#settle-dlg").catch(() => false);
  return rec;
}

// ---------- 階段 3：Level 2 指令卡介面操作測試（真的點擊；每一步依規格檢查） ----------
async function uiScenario(page) {
  const recs = [];
  const st = () => page.evaluate(() => ({
    program: __T.programSpec(), sel: selIdx, runEnabled: !document.getElementById("btn-run").disabled,
    waitEnabled: !document.getElementById("btn-wait").disabled, turn: state.turns, waits: state.waitCount, runs: records.runCount,
    predHidden: document.getElementById("pred-card").hidden, runLockHidden: document.getElementById("run-lock").hidden,
    picking: document.getElementById("board").classList.contains("picking"),
    handVisible: getComputedStyle(document.querySelector(".b-hand")).display !== "none",
    cardsVisible: getComputedStyle(document.querySelector(".b-btncards")).display !== "none",
    swapVisible: !!document.getElementById("btn-swap").offsetParent,
    progInSide: !!document.querySelector("aside.side section.prog"),
    tools: Object.fromEntries(["up", "down", "del", "undo", "clear"].map(k => [k, !document.getElementById("pt-" + k).disabled])),
    hintTitle: document.getElementById("hint-title").textContent, forecast: document.getElementById("fc-now").textContent,
    ship: `${cellName(state.ship.x, state.ship.y)}:${state.ship.dir}`, slots: document.querySelectorAll("#program .bslot[data-path]").length,
    count: document.getElementById("prog-count").textContent, countFull: document.getElementById("prog-count").classList.contains("full"),
    hintMsg: document.getElementById("hint-msg").textContent, phases: window.__phases || 0,
    capNote: !document.getElementById("cap-note").hidden, nextSlot: !!document.querySelector("#program .bslot.next"),
    waitVisible: !!document.getElementById("btn-wait").offsetParent,
    cardsDisabled: [...document.querySelectorAll("#btn-cards .bcard")].some(b => b.disabled),
    undoMax: window.__undoMax || 0, undoArmed: document.getElementById("pt-undo").classList.contains("armed"),
    imgs: [...document.querySelectorAll("#btn-cards img")].map(i => i.complete && i.naturalWidth === 400 && i.naturalHeight === 460).every(Boolean),
  }));
  const card = t => page.click(`#btn-cards [data-btn="${t}"]`);
  const tool = k => page.click(`#pt-${k}`);
  const slot = i => page.click(`#program [data-path="${i}"]`);
  page.setDefaultTimeout(8000);
  async function step(name, fn, expect) {
    const bad = [];
    if (fn) { try { await fn(); } catch (e) { bad.push(`操作失敗：${String(e.message).split("\n")[0]}`); } }
    const got = await st();
    for (const [k, v] of Object.entries(expect || {})) {
      const g = k.split(".").reduce((o, x) => o == null ? o : o[x], got);
      if (JSON.stringify(g) !== JSON.stringify(v)) bad.push(`${k}：規格 ${JSON.stringify(v)}，實際 ${JSON.stringify(g)}`);
    }
    recs.push({ action: { ui: name }, state: got, expectFail: bad.length ? bad : undefined });
  }
  const lv = await page.evaluate(() => LEVEL.id);
  // 計算回合結束時洋流實際寫入幾次（每次 RUN／等待都必須剛好 1 次）
  await page.evaluate(() => { const o = window.commitPhase; window.__phases = 0; window.commitPhase = function () { window.__phases++; return o.apply(this, arguments); }; });
  await step("進入關卡：指令卡、沒有手牌與預判", null, { program: [], runEnabled: false, waitEnabled: true, predHidden: true, runLockHidden: true, picking: false,
    handVisible: false, cardsVisible: true, swapVisible: false, progInSide: true, imgs: true, "tools.undo": false, "tools.clear": false, "tools.del": false });
  await step("只放 1 個拾取也可以 RUN", () => card("pickup"), { program: ["pickup"], runEnabled: true });
  // RC3.1：「找回程式」改回「↶ 復原」＝退回上一步程式編輯（RUN 之後清除這一輪的編輯紀錄）
  await step("清除全部 → 不能 RUN；可以「復原」", () => tool("clear"), { program: [], runEnabled: false, "tools.undo": true });
  await step("復原 → 退回清除前", () => tool("undo"), { program: ["pickup"], runEnabled: true });
  await step("再清除一次", () => tool("clear"), { program: [], runEnabled: false });
  await step("同一張卡可以重複點", async () => { for (const t of ["forward", "forward", "turnRight", "forward", "unload"]) await card(t); },
    { program: ["forward", "forward", "turnRight", "forward", "unload"], slots: 5 });
  await step("選取第 3 個（右轉）", () => slot(2), { sel: 2, "tools.up": true, "tools.down": true, "tools.del": true });
  await step("往前移", () => tool("up"), { program: ["forward", "turnRight", "forward", "forward", "unload"], sel: 1 });
  await step("往前移到第 1 個 → 不能再往前", () => tool("up"), { program: ["turnRight", "forward", "forward", "forward", "unload"], sel: 0, "tools.up": false });
  await step("往後移", () => tool("down"), { program: ["forward", "turnRight", "forward", "forward", "unload"], sel: 1 });
  await step("刪除", () => tool("del"), { program: ["forward", "forward", "forward", "unload"], sel: 1 });
  await step("刪除後可以復原（RC3.1）", () => tool("undo"), { program: ["forward", "turnRight", "forward", "forward", "unload"], "tools.undo": true });
  await step("再點一次取消選取", () => slot(1), { sel: null, "tools.del": false, "tools.up": false });
  await step("改成要測的程式", async () => { await tool("clear"); for (const t of ["turnLeft", "turnRight"]) await card(t); }, { program: ["turnLeft", "turnRight"] });
  // 等待一回合：取消 → 沒變；確認 → 回合 +1、程式保留、預報換下一回合
  const before = await st();
  await step("等待一回合 → 取消", async () => { await page.click("#btn-wait"); await page.click("#wait-cancel"); }, { turn: before.turn, waits: 0, program: ["turnLeft", "turnRight"] });
  await step("等待一回合 → 確認（程式保留、不執行）", async () => { await page.click("#btn-wait"); await page.click("#wait-ok"); await waitTurn(page); },
    { turn: before.turn + 1, waits: 1, runs: 0, program: ["turnLeft", "turnRight"], hintTitle: "本回合結束（等待）", runEnabled: true });
  // 第一次 RUN：不需要預判
  await step("第一次 RUN（不需要預判）→ 執行完程式清空", async () => { await page.click("#btn-run"); await waitTurn(page); },
    { turn: before.turn + 2, runs: 1, waits: 1, program: [], runEnabled: false, predHidden: true, "tools.undo": false });   // RC3.1：RUN 後清除編輯紀錄，復原不能按
  // 階段 3.1：每回合最多 5 張
  await card("turnLeft");
  const r0 = await st();
  await step("1 張就能 RUN（洋流只作用 1 次）", async () => { await page.click("#btn-run"); await waitTurn(page); },
    { runs: 2, turn: before.turn + 3, phases: r0.phases + 1, program: [] });
  await step("額度顯示：0 張", null, { count: "本回合指令 0/6", countFull: false });
  await step("RC2：Level 2 上限 6 → 加到 6 張 → 6/6 已滿、仍可 RUN", async () => { for (const t of ["forward", "turnLeft", "forward", "turnRight", "pickup", "backward"]) await card(t); },
    { program: ["forward", "turnLeft", "forward", "turnRight", "pickup", "backward"], count: "本回合指令 6/6 已滿", countFull: true, runEnabled: true });
  await step("選取第 3 個", () => slot(2), { sel: 2 });
  await step("點第 7 張 → 不加入、順序與選取不變、指令卡仍可點、出現提示", () => card("unload"),
    { program: ["forward", "turnLeft", "forward", "turnRight", "pickup", "backward"], sel: 2, cardsDisabled: false, capNote: true, nextSlot: false, hintTitle: "本回合指令 6/6 已滿", hintMsg: "這回合最多 6 個指令單位。可以先 RUN，或刪掉一個指令再加入。", count: "本回合指令 6/6 已滿" });
  await step("連點多張也不會加入", async () => { for (const t of ["unload", "forward", "turnLeft"]) await card(t); },
    { program: ["forward", "turnLeft", "forward", "turnRight", "pickup", "backward"], sel: 2 });
  await step("重新排序不消耗額度", () => tool("down"), { program: ["forward", "turnLeft", "turnRight", "forward", "pickup", "backward"], sel: 3, count: "本回合指令 6/6 已滿" });
  await step("刪除一張 → 5/6（已滿提示收起、出現下一格）", () => tool("del"), { program: ["forward", "turnLeft", "turnRight", "pickup", "backward"], count: "本回合指令 5/6", countFull: false, capNote: false, nextSlot: true });
  await step("刪除後可以重新加入", () => card("unload"), { program: ["forward", "turnLeft", "turnRight", "pickup", "backward", "unload"], count: "本回合指令 6/6 已滿" });
  await step("復原 → 退回剛剛加入的卸載（RC3.1）", async () => { await tool("undo"); },
    { program: ["forward", "turnLeft", "turnRight", "pickup", "backward"], count: "本回合指令 5/6" });
  await step("排回 6 張", async () => { if (!(await page.isDisabled("#pt-clear"))) await tool("clear"); for (const t of ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"]) await card(t); }, { count: "本回合指令 6/6 已滿" });
  const w0 = await st();
  await step("6 張時等待一回合 → 6 張保留、可編輯、回合 +1、洋流 1 次、預報更新", async () => { await page.click("#btn-wait"); await page.click("#wait-ok"); await waitTurn(page); },
    { program: ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"], count: "本回合指令 6/6 已滿", turn: w0.turn + 1, waits: 2, phases: w0.phases + 1, "tools.clear": true, runEnabled: true });
  const w1 = await st();
  if (w1.forecast === w0.forecast) recs.push({ action: { ui: "等待後預報要換到下一回合" }, state: { before: w0.forecast, after: w1.forecast }, expectFail: ["預報沒有更新"] });
  await step("6 張 RUN（從等待後的新位置執行）→ 洋流 1 次、程式清空", async () => { await page.click("#btn-run"); await waitTurn(page); },
    { runs: 3, turn: w0.turn + 2, phases: w0.phases + 2, program: [], count: "本回合指令 0/6" });
  await step("RUN 後復原不能按（RC3.1：RUN 清除編輯紀錄）；重新排 6 張", async () => { for (const t of ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"]) await card(t); },
    { program: ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"], count: "本回合指令 6/6 已滿" });
  await step("再點一張 → 仍被擋下", () => card("forward"), { program: ["turnLeft", "turnRight", "turnLeft", "turnRight", "turnLeft", "turnRight"], hintTitle: "本回合指令 6/6 已滿" });
  await step("RUN 後按停止執行 → 後面不執行、回合 +1、洋流只作用 1 次", async () => {
    // 階段 4.5B-8：測試平常用 20 倍速（每一步約 32ms），電腦忙時「停止執行」常在 RUN 已經跑完後才按到（偶發失敗）。
    // 這一步改用正常速度執行，讓「執行中按停止」真的發生在執行中；驗收條件（有未執行的指令、提示文字、回合 +1、洋流 1 次）不變。
    const speed0 = await page.evaluate(() => { const s = window.__TEST_CONFIG.speed; window.__TEST_CONFIG.speed = 1; return s; });
    await page.click("#btn-run");
    await page.waitForFunction(() => document.querySelector("#program .bslot.active"), null, { timeout: 20000, polling: 5 });
    await page.click("#btn-stop");
    await page.evaluate(s => { window.__TEST_CONFIG.speed = s; }, speed0);
    await waitTurn(page);
  }, { runs: 4, turn: w0.turn + 3, phases: w0.phases + 3, program: [] });
  const last = await page.evaluate(() => ({ st: (records.runHistory[0] && records.runHistory[0].steps || []).map(s => s.status), msg: document.getElementById("hint-msg").textContent }));
  recs.push({ action: { ui: "停止後的執行紀錄與提示" }, state: { executed: last.st.filter(x => x === "ok").length, skipped: last.st.filter(x => x === "skipped").length },
    expectFail: last.st.length === 6 && last.st.filter(x => x === "skipped").length >= 1 && last.msg.includes("已停止剩下的指令。本回合仍然結束，洋流照常作用一次。") ? undefined : [`停止後應有未執行的指令與提示文字，實際 ${JSON.stringify(last)}`] });
  // 階段 3.4b：Level 1 也使用 split 版面（程式區在右欄）
  // 階段 4.3B：Level 1 改成按鈕輸入（指令卡按鈕、沒有手牌與換牌）；Level 1 沒有洋流，不顯示「等待一回合」
  await step("切到 Level 1-1：按鈕輸入（split，程式區在右欄，沒有等待一回合）", () => page.evaluate(() => switchLevel("1-1")),
    { handVisible: false, cardsVisible: true, swapVisible: false, waitVisible: false, progInSide: true, count: "本回合指令 0/5" });
  await step(`切回 ${lv}：指令卡版面`, async () => { await page.evaluate(l => switchLevel(l), lv); await closeOverlays(page); },
    { handVisible: false, cardsVisible: true, progInSide: true, program: [], predHidden: true, turn: 0, count: "本回合指令 0/6", "tools.undo": false });
  return recs;
}

// ---------- 階段 3.3：Level 2-4 漸進式思考提示與等待（真的點擊；每一步依規格檢查） ----------
async function uiHints24Scenario(page) {
  const recs = [];
  page.setDefaultTimeout(8000);
  const st = () => page.evaluate(() => ({
    level: LEVEL.id, thinkShown: !document.getElementById("think").hidden,
    text: document.getElementById("think-text").textContent, next: document.getElementById("think-next").textContent,
    nextEnabled: !document.getElementById("think-next").disabled,
    steps: [...document.querySelectorAll("#think-steps .think-step")].map(b => (b.disabled ? "鎖" : "開") + (b.classList.contains("on") ? "*" : "")),
    game: JSON.stringify({ o: __T.outcome(), b: state.bottles.map(w => [w.id, w[0], w[1]]), t: state.turns }),
    program: __T.programSpec(), turn: state.turns, waits: state.waitCount, fold: document.getElementById("rules-fold").open,
    mapTop: Math.round(document.getElementById("board").getBoundingClientRect().top + scrollY),
  }));
  async function step(name, fn, expect, check) {
    const bad = [];
    if (fn) { try { await fn(); } catch (e) { bad.push(`操作失敗：${String(e.message).split("\n")[0]}`); } }
    const got = await st();
    for (const [k, v] of Object.entries(expect || {})) if (JSON.stringify(got[k]) !== JSON.stringify(v)) bad.push(`${k}：規格 ${JSON.stringify(v)}，實際 ${JSON.stringify(got[k])}`);
    if (check) { const m = check(got); if (m) bad.push(m); }
    recs.push({ action: { ui: name }, state: { ...got, game: undefined }, expectFail: bad.length ? bad : undefined });
    return got;
  }
  const H = await page.evaluate(() => LEVEL.hints);
  // 提示不洩漏答案：不出現座標、回合編號、具體指令序列或「一定要按等待」
  const leak = H.map((h, i) => [/[A-H][1-8]/.test(h) && "座標", /第\s*\d+\s*回合/.test(h) && "回合編號", /(前進|後退|左轉|右轉|拾取|卸載)、/.test(h) && "指令序列", /等待一回合/.test(h) && "按等待"].filter(Boolean).map(x => `第 ${i + 1} 層含${x}`)).flat();
  recs.push({ action: { ui: "四層提示文字不含座標、回合編號、指令序列" }, state: { hints: H }, expectFail: leak.length ? leak : undefined });
  const g0 = await step("進入 2-4：第 1 層可直接看到，其餘鎖住", () => page.click("#rules-fold > summary"),
    { thinkShown: true, fold: true, steps: ["開*", "鎖", "鎖", "鎖"], text: `第 1 層：${H[0]}`, nextEnabled: true });
  let prev = g0;
  for (let k = 2; k <= 4; k++) {
    prev = await step(`解鎖第 ${k} 層：遊戲狀態不變、地圖不移動`, () => page.click("#think-next"),
      { steps: ["開", "開", "開", "開"].map((x, i) => i + 1 <= k ? x + (i + 1 === k ? "*" : "") : "鎖"), text: `第 ${k} 層：${H[k - 1]}`, nextEnabled: k < 4 },
      got => got.game !== g0.game ? "提示改變了遊戲狀態" : got.mapTop !== prev.mapTop ? `地圖移動 ${got.mapTop - prev.mapTop}px` : null);
  }
  await step("回頭看第 2 層：狀態不變", () => page.click('#think-steps [data-k="2"]'), { text: `第 2 層：${H[1]}`, steps: ["開", "開*", "開", "開"] },
    got => got.game !== g0.game ? "提示改變了遊戲狀態" : null);
  // 等待一回合：已排列的指令保留、只推進一回合
  await page.evaluate(() => document.getElementById("rules-fold").open = false);
  for (const t of ["forward", "turnLeft", "pickup"]) await page.click(`#btn-cards [data-btn="${t}"]`);
  await step("排 3 張後按「等待一回合」：程式保留、回合 +1", async () => { await page.click("#btn-wait"); await page.click("#wait-ok"); await waitTurn(page); },
    { program: ["forward", "turnLeft", "pickup"], turn: 1, waits: 1 });
  for (const t of ["forward", "forward", "forward", "forward"]) await page.click(`#btn-cards [data-btn="${t}"]`);
  await step("RC2-B：六個單位上限仍有效：第 7 個不加入", null, { program: ["forward", "turnLeft", "pickup", "forward", "forward", "forward"] },
    () => null);
  await step("重新開始：提示回到第 1 層", async () => { await page.evaluate(() => restartLevel()); await closeOverlays(page); },
    { steps: ["開*", "鎖", "鎖", "鎖"], text: `第 1 層：${H[0]}`, turn: 0, program: [] });
  await page.evaluate(() => document.getElementById("rules-fold").open = true); await page.click("#think-next");   // 先解鎖第 2 層，再切關卡
  await step("切到 2-2：沒有 2-4 的思考提示", async () => { await page.evaluate(() => switchLevel("2-2")); await closeOverlays(page); }, { level: "2-2", thinkShown: false });
  await step("切到 1-1：沒有思考提示", async () => { await page.evaluate(() => switchLevel("1-1")); await closeOverlays(page); }, { level: "1-1", thinkShown: false });
  await step("切回 2-4：提示從第 1 層開始", async () => { await page.evaluate(() => switchLevel("2-4")); await closeOverlays(page); },
    { level: "2-4", thinkShown: true, steps: ["開*", "鎖", "鎖", "鎖"], turn: 0 });
  return recs;
}

async function runScenario(sc, baseline) {
  const { ctx, page, errors } = await openLevel(sc);
  const out = { name: sc.name, level: sc.level, seed: sc.seed, turns: [] };
  try {
    if (sc.kind === "deal") {
      out.deal = await page.evaluate(() => {
        let bad = 0, n = 300;
        for (let i = 0; i < n; i++) { dealOpeningHand(); if (!isValidOpeningHand(cards.hand)) bad++; }
        return { n, bad };
      });
      return out;
    }
    if (sc.kind === "ui") { out.turns = await uiScenario(page); return out; }
    if (sc.kind === "ui24") { out.turns = await uiHints24Scenario(page); return out; }
    const info = await page.evaluate(() => ({ hasLoop: !!(LEVEL.deck && LEVEL.deck.loop), untangle: !!(LEVEL.untangleTool || (LEVEL.deck && LEVEL.deck.untangle)) }));
    out.opening = await page.evaluate(() => __T.cardsState());
    const r = rng(sc.seed * 7 + 3);
    const plan = baseline ? baseline.turns.map(t => t.action) : sc.actions || null;
    const total = plan ? plan.length : sc.turns;
    for (let t = 0; t < total; t++) {
      let act = plan ? plan[t] : null;
      if (!act) {
        const x = r();
        if (sc.kind === "deck") {
          const hand = await page.evaluate(() => cards.hand.length);
          if (x < 0.25) act = { swap: [...new Set([Math.floor(r() * hand), Math.floor(r() * hand)])].sort() };
          else act = { handRun: [...new Set(Array.from({ length: 1 + Math.floor(r() * hand) }, () => Math.floor(r() * hand)))], cmds: r() < 0.4 ? ["pickup"] : [] };
        } else if (x < 0.1 && await page.evaluate(() => !isBtnMode() || !!LEVEL.current)) act = (await page.evaluate(() => isBtnMode())) ? { wait: true } : { swap: [0] };   // 階段 4.3B：Level 1 按鈕模式沒有等待一回合 → 改成 RUN
        else if (x < 0.75) {
          const b = await page.evaluate(v => __T.botSpec(v), r());
          act = { run: b ? loopify(b, info) : randomSpec(r, info) };
        } else act = { run: randomSpec(r, info) };
      }
      const rec = await doAction(page, act, sc);
      out.turns.push(rec);
      if (rec.settle || rec.timeout) break;
    }
  } finally {
    out.errors = errors;
    await ctx.close();
  }
  return out;
}

// ---------- 比對 ----------
function firstDiff(a, b, p = "") {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstDiff(a[k], b[k], p ? `${p}.${k}` : k); if (d) return d; }
  }
  return { path: p, expected: a, actual: b };
}

const report = [];
const coverage = { runs: 0, swaps: 0, steps: {}, fatal: 0, warn: 0, pickups: 0, unloadsOk: 0, loops: 0, untangles: 0, completed: [], predictions: 0, predMatch: 0, simChecks: 0, simMismatch: [] };
const scenarios = SCENARIOS.filter(s => !ONLY || s.name.includes(ONLY));
let failed = 0;
for (const sc of scenarios) {
  const file = path.join(BASE_DIR, `${sc.name}.json`);
  const base = !UPDATE && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  const t0 = Date.now();
  const res = await runScenario(sc, base);
  fs.writeFileSync(path.join(OUT_DIR, `${sc.name}.json`), JSON.stringify(res, null, 1));
  let status = "ok", detail = "";
  if (res.errors.length) { status = "FAIL"; detail = "頁面錯誤：" + res.errors.slice(0, 3).join(" / "); }
  if (sc.kind === "deal" && res.deal.bad) { status = "FAIL"; detail = `開局保證失敗 ${res.deal.bad}/${res.deal.n}`; }
  if (res.turns.some(t => t.timeout)) { status = "FAIL"; detail = "回合逾時（可能卡住）"; }
  if ((res.turns || []).some(t => t.overlap)) { status = "FAIL"; detail = "小船與海廢出現在同一格"; }
  const exFail = (res.turns || []).map((t, k) => t.expectFail ? `第 ${k + 1} 回合 ${t.expectFail.join("；")}` : null).filter(Boolean);
  if (exFail.length) { status = "FAIL"; detail = "不符合規格：\n      " + exFail.join("\n      "); }
  if ((res.turns || []).some(t => t.simCheck && !t.simCheck.match) && sc.name.startsWith("l2v3")) { status = "FAIL"; detail = (detail ? detail + "\n    " : "") + "預判模擬與實際執行不一致"; }
  if (sc.kind === "ui" || sc.kind === "ui24") { /* 介面操作測試：每一步依規格檢查（expectFail），不需要基準檔 */ }
  else if (UPDATE) { if (status === "ok") fs.writeFileSync(file, JSON.stringify(res, null, 1)); status = status === "ok" ? "基準已更新" : status; }
  else if (!base) { status = "FAIL"; detail = detail ? detail + "\n    （另外：沒有基準檔，請先執行 --update）" : "沒有基準檔，請先執行 --update"; }
  else if (status === "ok") {
    // 比對遊戲結果；turns[].sim 是測試工具的內部暫存（舊基準在無法 RUN 的回合誤存），不參與比對
    const strip = x => { const c = JSON.parse(JSON.stringify({ ...x, errors: undefined })); (c.turns || []).forEach(t => { delete t.sim; }); return c; };
    const d = firstDiff(strip(base), strip(res));
    if (d) { status = "FAIL"; const m = d.path.match(/^turns\.(\d+)/); detail = `${m ? `第 ${+m[1] + 1} 回合 ` : ""}${d.path}\n      基準：${JSON.stringify(d.expected)}\n      實際：${JSON.stringify(d.actual)}`; }
  }
  if (status === "FAIL") failed++;
  // 覆蓋率統計
  for (const t of res.turns || []) {
    if (t.action.ui) continue;
    if (t.action.swap || t.waited) coverage.swaps++; else if (!t.skipped) coverage.runs++;
    for (const [label, st] of t.steps || []) {
      coverage.steps[st] = (coverage.steps[st] || 0) + 1;
      if (st === "ok" && label === "拾取") coverage.pickups++;
      if (st === "ok" && label === "卸載") coverage.unloadsOk++;
      if (st === "ok" && /^迴圈/.test(label)) coverage.loops++;
      if (st === "ok" && label === "解纏") coverage.untangles++;
    }
    if (t.prediction && t.prediction.status === "answered") { coverage.predictions++; if (t.prediction.match) coverage.predMatch++; }
    if (t.simCheck) { coverage.simChecks++; if (!t.simCheck.match) coverage.simMismatch.push(`${sc.name} 第 ${res.turns.indexOf(t) + 1} 回合`); }
    if (t.settle) coverage.completed.push(sc.name);
  }
  const line = `${status === "FAIL" ? "✗" : "✓"} ${sc.name.padEnd(18)} ${String(res.turns?.length ?? "-").padStart(2)} 回合  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${status}${detail ? "\n    " + detail : ""}`;
  console.log(line); report.push(line);
}
await browser.close(); server.close();

const cov = [
  "", "── 覆蓋情形 ──",
  `RUN ${coverage.runs} 次、換牌／等待一回合 ${coverage.swaps} 次`,
  `步驟狀態：${Object.entries(coverage.steps).map(([k, v]) => `${k} ${v}`).join("、")}`,
  `成功拾取 ${coverage.pickups}、成功卸載 ${coverage.unloadsOk}、完整迴圈 ${coverage.loops}、解纏 ${coverage.untangles}`,
  `預判作答 ${coverage.predictions}（命中 ${coverage.predMatch}）`,
  `預判模擬 vs 實際執行：比對 ${coverage.simChecks} 回合，不一致 ${coverage.simMismatch.length}${coverage.simMismatch.length ? "：" + coverage.simMismatch.join("、") : ""}`,
  `過關：${coverage.completed.length ? coverage.completed.join("、") : "無"}`,
  "", failed ? `結果：${failed} 個情境失敗` : "結果：全部通過",
];
console.log(cov.join("\n"));
fs.writeFileSync(path.join(OUT_DIR, "report.txt"), [...report, ...cov].join("\n"));
process.exit(failed ? 1 : 0);
