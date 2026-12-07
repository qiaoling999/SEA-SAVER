// Stage 4.5C-2：在 Node 裡直接執行遊戲的規則引擎（js/levels.js、js/engine.js 原檔，不複製規則）。
// 只把 js/script.js 裡引擎需要的「資料與小工具」（海廢種類、處理區名稱、初始狀態…）原文取出來一起載入。
// 用途：路線搜尋、環境規則的大量檢查（不需要瀏覽器、不跑動畫）。實際通關一律再用真實瀏覽器驗證。
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

/** 從 script.js 取出一段頂層宣告（從 startRe 那一行開始，到括號平衡結束） */
function extract(src, startRe) {
  const m = src.match(startRe); if (!m) throw new Error("找不到 " + startRe);
  let i = m.index, depth = 0, seen = false;
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (c === "{") { depth++; seen = true; }   // 只看大括號：函式參數的小括號不算
    else if (c === "}") depth--;
    if (seen && depth === 0) { let e = src.indexOf("\n", k); return src.slice(i, e < 0 ? src.length : e + 1); }
  }
  throw new Error("括號不平衡 " + startRe);
}

export function createEngine() {
  const script = read("js/script.js");
  const pieces = [
    extract(script, /^const WASTE_TYPES = \{/m),
    extract(script, /^const ZONE_LABEL = \{/m),
    extract(script, /^function wasteInfo\(/m),
    "const wasteInfoOf = w => wasteInfo(w[2], w[3]);\n",
    extract(script, /^function createInitialState\(\) \{/m),
    "const cargoCapacity = () => LEVEL.cargoCapacity || 2;\n",
    extract(script, /^const levelWasteInfos = /m),
    "const wasteLabelsForZone = zone => levelWasteInfos().filter(i => i.zone === zone).map(i => i.label);\n",
    "const cargoKey = kinds => kinds.slice().sort().join(\"+\");\n",
    "const editorHas = f => !!(LEVEL.editor && LEVEL.editor[f]);\n",
    "let running = false;\nconst playingTurn = () => state.turns + (running ? 0 : 1);\n",
  ];
  const ctx = vm.createContext({ console });
  vm.runInContext(read("js/levels.js"), ctx, { filename: "levels.js" });
  vm.runInContext("var LEVEL = LEVELS['1-1']; var state = {};\n" + pieces.join("\n"), ctx, { filename: "script-extract.js" });
  vm.runInContext(read("js/engine.js"), ctx, { filename: "engine.js" });
  // 小工具：在這個環境裡執行一段程式
  const run = code => vm.runInContext(code, ctx);
  return { ctx, run };
}
