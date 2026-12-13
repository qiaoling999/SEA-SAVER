/** Level 2 洋流預報用的方向（label 會直接顯示在預報區） */
const CURRENT_DIRS = {
  right: { dir: "right", label: "→ 往右（東）" },
  left:  { dir: "left",  label: "← 往左（西）" },
  up:    { dir: "up",    label: "↑ 往上（北）" },
  down:  { dir: "down",  label: "↓ 往下（南）" },
};
const LEVELS = {
  "1-1": {
    id: "1-1", name: "Level 1-1",
    inputMode: "buttons", cmdLimit: 5,   // 階段 4.3A：改用共用按鈕編輯器（每次 RUN 最多 5 個指令單位）
    // 地圖採「玩家在下方」視角：船從下方出發、船頭朝上，A/B 港口在上方（整張地圖 180° 對稱旋轉）
    ship: { x: 5, y: 8, dir: "up" },                                          // E8 朝上
    wastes: [[5,6,"bottle"],[6,4,"bottle"],[3,3,"bottle"]],                   // 寶特瓶 E6、F4、C3
    reefs:  [[4,6],[7,5],[4,4]],                                              // D6、G5、D4
    zoneA: [7,1], zoneB: [2,1],                                               // A 區 G1、B 區 B1
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "寶特瓶",
    tutorial: true,
    prediction: "direction",
    missionStudent: "幫小船把 <b>3 個寶特瓶</b> 全部送到 <b>回收區</b>！小心不要撞到礁石。",
    completeText: "3 個寶特瓶都送到回收區了！",
  },
  "1-2": {
    id: "1-2", name: "Level 1-2",
    inputMode: "buttons", cmdLimit: 5,   // 階段 4.3A：改用共用按鈕編輯器（每次 RUN 最多 5 個指令單位）
    ship: { x: 5, y: 8, dir: "up" },                                          // E8 朝上
    wastes: [[6,6,"bottle"],[3,3,"bottle"],[3,6,"bag"],[6,4,"bag"]],          // 寶特瓶 F6、C3；食品包裝袋 C6、F4
    reefs:  [[4,6],[5,4],[6,2]],                                              // D6、E4、F2
    zoneA: [7,1], zoneB: [2,1],                                               // A 區 G1、B 區 B1
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "海廢",
    tutorial: false,
    prediction: "firstZone",
    predTrigger: "hasUnload",      // 程式裡有至少 1 個卸載才出題
    missionStudent: "把 <b>2 個寶特瓶</b>送到 <b>回收區</b>，<b>2 個食品包裝袋</b>送到 <b>垃圾區</b>！小心礁石。",
completeText: "4 個海廢都分類正確，送到回收區和垃圾區了！",
  },
  "1-3": {
    id: "1-3", name: "Level 1-3",
    inputMode: "buttons", cmdLimit: 5,   // 階段 4.3A：改用共用按鈕編輯器（每次 RUN 最多 5 個指令單位）
    ship: { x: 5, y: 8, dir: "up" },                                                      // E8 朝上
    wastes: [[6,6,"bottle"],[4,3,"bottle"],[7,3,"cup"],[3,6,"bag"],[5,5,"bag"]],           // 寶特瓶 F6、D3；紙飲料杯 G3；食品包裝袋 C6、E5
    reefs:  [[3,7],[6,4],[4,2]],                                                          // C7、F4、D2
    zoneA: [7,1], zoneB: [2,1],                                                           // A 區 G1、B 區 B1
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "海廢",
    tutorial: false,
    prediction: "firstFull",
    predTrigger: "twoPickups",     // 程式裡有至少 2 次拾取才出題
    goal: { A: 2, B: 2 },          // 完成條件：A 類卸 2 個＋B 類卸 2 個即可，地圖可留下 1 個
    missionStudent: "挑戰任務！至少把 <b>2 個可回收海廢</b>送到 <b>回收區</b>，再把 <b>2 個一般垃圾</b>送到 <b>垃圾區</b>。不需要把海面全部清空！",

completeText: "2 個可回收海廢、2 個一般垃圾都分類正確送到了！",
  },
  "1-4": {
    id: "1-4", name: "Level 1-4",
    inputMode: "buttons", cmdLimit: 5, editor: { loop: true },   // 階段 4.3A：改用共用按鈕編輯器（每次 RUN 最多 5 個指令單位）；1-4、1-5 開放迴圈 ×2（合格迴圈判定待 4.3B）
    ship: { x: 6, y: 8, dir: "up" },                                                      // F8 朝上（階段 4.3B：由 G8 改到 F8，讓迴圈在 5 單位上限下也能省 1 回合）
    wastes: [[3,6,"bottle"],[6,3,"cup"],[2,4,"bag"],[4,2,"bag"],
             [7,4,"plastic","clean"],[1,6,"plastic","dirty"]],                             // 寶特瓶 C6；紙飲料杯 F3；食品包裝袋 B4、D2；乾淨塑膠袋 G4；髒污塑膠袋 A6
    variantZones: { "plastic:clean": "A", "plastic:dirty": "B" },                         // 塑膠袋：乾淨 → A、髒污 → B
    reefs:  [[6,6],[5,5],[3,3]],                                                          // F6、E5、C3
    zoneA: [7,1], zoneB: [2,1],                                                           // A 區 G1、B 區 B1
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "海廢",
    tutorial: false,
    prediction: "loopEnd",
    predTrigger: "hasLoop",        // 程式裡有至少 1 個迴圈才出題
    deck: { forward: 8, backward: 4, turnLeft: 5, turnRight: 5, loop: 3 },               // 共 25 張
    openingGuarantee: false,                                                              // 1-4 不做第一手保底
    goalTotal: 4,              // 正確卸載 4 個即可（地圖可留下 2 個）
    bonusLoop: true,           // RC2-B：有效迴圈改為額外挑戰（不影響通關）
    guide: { open: true },     // 海廢分類情報：進入本關預設展開
    loopTutorial: true,        // 第一次點「迴圈 ×2」時顯示一次性操作提示
    missionStudent: "正確處理 <b>4 個海廢</b>。<br><small>額外挑戰：試試用「迴圈 ×2」讓重複的移動更簡短。</small><br><small>本關出現乾淨與髒污的塑膠袋，請利用「海廢分類情報」判斷應送往哪一區。</small>",
    completeText: "正確卸載 4 個海廢！",
  },
  "1-5": {
    id: "1-5", name: "Level 1-5",
    inputMode: "buttons", cmdLimit: 5, editor: { loop: true },   // 階段 4.3A：改用共用按鈕編輯器（每次 RUN 最多 5 個指令單位）；1-4、1-5 開放迴圈 ×2（合格迴圈判定待 4.3B）
    ship: { x: 2, y: 8, dir: "up" },                                                      // B8 朝上
    wastes: [[5,7,"bottle"],[7,5,"cup"],[4,4,"bag"],[1,3,"bag"],
             [6,4,"plastic","clean"],[2,3,"plastic","dirty"],
             [5,2,"foam","oily"]],                                                         // 寶特瓶 E7；紙飲料杯 G5；食品包裝袋 D4、A3；乾淨塑膠袋 F4；髒污塑膠袋 B3；沾油保麗龍 E2
    variantZones: { "plastic:clean": "A", "plastic:dirty": "B", "foam:clean": "A", "foam:oily": "B" },
    reefs:  [[2,6],[3,5],[6,3],[3,2]],                                                    // B6、C5、F3、C2
    zoneA: [7,1], zoneB: [2,1],                                                           // A 區 G1、B 區 B1
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "海廢",
    tutorial: false,
    prediction: "endPose",
    predTrigger: "loopAndThreeMoves",   // 有迴圈，且移動／轉向卡共至少 3 張（迴圈內的卡算實際放入的張數）
    deck: { forward: 8, backward: 4, turnLeft: 5, turnRight: 5, loop: 3 },               // 共 25 張（同 1-4）
    openingGuarantee: false,
    goal: { A: 2, B: 2 },      // A 類 2 個＋B 類 2 個（不用清空 7 個）
    bonusLoop: true,           // RC2-B：有效迴圈改為額外挑戰（不影響通關）
    guide: { open: false },    // 海廢分類情報：預設收合
    missionStudent: "綜合挑戰！正確處理 <b>2 個可回收海廢</b>、<b>2 個一般垃圾</b>。<br><small>額外挑戰：用迴圈完成一段重複的航行。</small><br><small>本關出現不同狀態的塑膠袋與保麗龍，請利用「海廢分類情報」完成判斷。</small>",
completeText: "2 個可回收海廢、2 個一般垃圾都分類正確！",
  },
  // ===== Level 2：洋流預報挑戰 =====
  // 共通：每回合洋流方向依 currentSeq 固定循環（不隨機），畫面同時顯示「本回合＋下一回合」；
  //       回合結束時海廢與小船被同一股洋流同步漂 1 格（shipDrift）；礁石是一般障礙物（reefBlock）：撞礁、出界、被洋流推向礁石都停在原格，RUN 不會停止。
  //       current 保留第一回合方向，讓沿用 LEVEL.current 判斷的舊程式（洋流動畫、提示節奏）繼續運作。
  "2-1": {
    id: "2-1", name: "Level 2-1",
    theme: "current",
    ship: { x: 4, y: 8, dir: "up" },                                                      // D8 朝上
    wastes: [[5,4,"bottle"],[2,5,"bottle"],[8,6,"bottle"],[3,4,"cup"],[4,2,"cup"]],        // 寶特瓶 E4、B5、H6；紙飲料杯 C4、D2
    reefs:  [[3,3],[6,4],[7,5],[5,6]],                                                    // C3、F4、G5、E6
    zoneA: [7,1], zoneB: [2,1],
    zoneNames: { A: "回收區", B: "垃圾區" },
    wasteWord: "海廢",
    tutorial: false,
    current: CURRENT_DIRS.right,
    currentSeq: [CURRENT_DIRS.right, CURRENT_DIRS.right, CURRENT_DIRS.up, CURRENT_DIRS.left],   // 4 回合一循環
    shipDrift: true, reefBlock: true, warnPauseOnce: true,   // Level 2：礁石是障礙物、出界不成立、條件不成立只暫停一次
    stackLimit: 2,
    inputMode: "buttons", noPrediction: true,   // 階段 3：指令卡按鈕輸入；不顯示獨立預判（保留引擎的預測模擬）
    cmdLimit: 6,   // RC2-B：Level 2 每回合最多 6 個指令單位
    rules: [
      "上方會同時顯示「本回合」和「下一回合」的洋流。",
      "每回合結束，海廢和小船被洋流同時推動 1 格。",
      "海廢漂出邊界會從另一側出現；小船到邊緣就停住。",
      "礁石會擋住小船：撞到礁石或出界時，小船停在原格，後面的指令照常執行。",
    ],
    rulesMore: [
      ["📣 洋流預報", "洋流方向會依固定順序改變，不是隨機。排程式前先看「本回合」，規劃下一步時看「下一回合」。"],
      ["⛵ 借力航行", "洋流也可以幫忙：如果本回合洋流往上，小船少走一步也會被推往處理區。"],
    ],
    rulesFull: [
      "📣 <b>洋流預報</b>：本關洋流依「→ 往右、→ 往右、↑ 往上、← 往左」4 回合循環；畫面同時顯示本回合與下一回合。",
      "🌊 <b>海廢漂移</b>：每回合結束（RUN 或等待一回合）海廢同步漂 1 格；跨邊界從另一側出現；礁石／船／處理區／已滿聚集會擋住。",
      "⛵ <b>小船漂移</b>：小船和海廢被本回合洋流同時推 1 格；小船不跨邊界，遇到邊緣、礁石、處理區或沒有移走的海廢就停在原格。",
      "🪨 <b>礁石阻擋</b>：礁石是一般障礙物。小船撞礁或出界時停在原格，該指令條件不成立，後面的指令繼續執行，不會停止 RUN。被洋流推向礁石時小船也停在原格（洋流受礁石阻擋）。",
      "🧠 <b>想一想</b>：RUN 前先看洋流預報，想像程式執行完、洋流推動後小船和海廢的位置；結果不一樣就修正程式再試。",
    ],
    intro: [{ sel: ".current-banner", title: "洋流預報", text: "從這關開始，洋流方向<b>每回合都可能改變</b>。<br>這裡會同時顯示<b>本回合</b>和<b>下一回合</b>的洋流。<br>每回合結束時，海廢和<b>小船</b>都會被本回合洋流推動 1 格。" }],
    goalTotal: 3,
    goalKinds: { bottle: 1, cup: 1 },
    missionStudent: "看著洋流預報航行！正確處理 <b>3 個海廢</b>，其中至少 <b>1 個寶特瓶</b>、<b>1 個紙飲料杯</b>。<br><small>每回合結束，海廢和小船都會被洋流推動 1 格。</small>",
    completeText: "你學會看洋流預報，也能預想小船會漂到哪裡了！",
  },
  "2-2": {
    id: "2-2", name: "Level 2-2", theme: "current",
    ship: { x: 4, y: 8, dir: "up" },                                                      // D8 朝上
    wastes: [[5,4,"plastic","clean"],[1,6,"plastic","clean"],[2,5,"bottle"],[8,6,"bottle"],[3,4,"cup"],[4,2,"cup"]],
    reefs: [[3,3],[6,4],[7,5],[5,6],[8,3],[4,4],[7,7]],   // C3、F4、G5、E6、H3、D4、G7（Level 2 礁石都是一般障礙物）
    zoneA: [7,1], zoneB: [2,1], zoneNames: { A: "回收區", B: "垃圾區" }, wasteWord: "海廢", tutorial: false,
    current: CURRENT_DIRS.up,
    currentSeq: [CURRENT_DIRS.up, CURRENT_DIRS.right, CURRENT_DIRS.up, CURRENT_DIRS.left],
    shipDrift: true, reefBlock: true, warnPauseOnce: true, stackLimit: 2, cargoCapacity: 3,
    inputMode: "buttons", noPrediction: true,   // 階段 3：指令卡按鈕輸入；不顯示獨立預判（保留引擎的預測模擬）
    cmdLimit: 6,   // RC2-B：Level 2 每回合最多 6 個指令單位
    rules: [
      "礁石會擋住小船，撞到時小船停在原格。",
      "被擋住的指令條件不成立，後面的指令照常執行。",
      "回合結束洋流把小船推向礁石時，小船也會停住。",
      "先看洋流預報，再決定小船停在哪裡。",
    ],
    rulesMore: [
      ["🧭 換個方向", "前方有礁石，小船無法前進時，試試看轉向或繞路。"],
      ["📣 看下一回合", "洋流會把小船推動 1 格；遇到礁石會被擋住。先看預報再決定小船停在哪裡。"],
    ],
    rulesFull: [
      "🪨 <b>礁石阻擋</b>：小船撞礁或出界時停在原格，該指令條件不成立，後面的指令照常執行（不會重大錯誤）。回合結束被洋流推向礁石時，小船停在原格，記為「洋流受礁石阻擋」。",
      "📣 洋流依「↑、→、↑、←」4 回合循環。塑膠袋是一般海廢（乾淨塑膠袋 → 回收區）。",
    ],
    intro: [{ sel: ".mapcard", title: "提醒：礁石會擋住小船", text: "小船撞到<b>礁石</b>時會停在原格，這一步<b>條件不成立</b>，後面的指令照常執行。<br>回合結束時，洋流把小船推向礁石，小船也會被擋住、留在原地。<br>前方有礁石時，試試看其他方向！" }],
    goalTotal: 4, goalKinds: { plastic: 1 },
    missionStudent: "正確處理 <b>4 個海廢</b>，至少包含 <b>1 個塑膠袋</b>。<br><small>小心礁石！前方有礁石時，試試看其他方向。</small>",
    completeText: "你避開了礁石，完成了任務！",
  },
  "2-3": {
    id: "2-3", name: "Level 2-3", theme: "current", ship: { x: 4, y: 8, dir: "up" },
    wastes: [[5,4,"bottle"],[4,4,"plastic","clean"],[2,5,"bottle"],[8,6,"bottle"],[3,2,"cup"],[1,6,"plastic","clean"],[4,2,"cup"]],
    reefs: [[3,3],[6,4],[7,5],[5,6],[2,7],[6,2]],   // C3、F4、G5、E6、B7、F2（Level 2 礁石都是一般障礙物）
    zoneA: [7,1], zoneB: [2,1], zoneNames: { A: "回收區", B: "垃圾區" }, wasteWord: "海廢", tutorial: false,
    current: CURRENT_DIRS.right,
    currentSeq: [CURRENT_DIRS.right, CURRENT_DIRS.up, CURRENT_DIRS.up, CURRENT_DIRS.left, CURRENT_DIRS.down],   // 5 回合一循環
    shipDrift: true, reefBlock: true, warnPauseOnce: true, stackLimit: 2, cargoCapacity: 4,
    inputMode: "buttons", noPrediction: true,   // 階段 3：指令卡按鈕輸入；不顯示獨立預判（保留引擎的預測模擬）
    cmdLimit: 6,   // RC2-B：Level 2 每回合最多 6 個指令單位
    rules: [
      "洋流預報、聚集與礁石會一起出現。",
      "兩個海廢漂進同一格會聚集，拾取時一起撿。",
      "小船停的位置，也會擋住海廢漂移。",
      "先看兩回合預報，再決定先處理哪一個。",
    ],
    rulesMore: [
      ["🫧 聚集", "一格最多 2 個海廢；貨艙空間不夠時，整個聚集都不能拾取。"],
      ["🧭 兩回合規劃", "這回合停在哪裡，會決定下一回合洋流把小船推去哪裡。"],
    ],
    rulesFull: [
      "📣 洋流依「→、↑、↑、←、↓」5 回合循環。",
      "延續 2-1、2-2 的海廢漂移、小船漂移與礁石阻擋規則。",
      "聚集上限 2；貨艙 4 格。",
    ],
    intro: [{ sel: ".current-banner", title: "兩回合一起想", text: "這關的洋流會連續兩回合往上，再轉向。<br>試著利用<b>下一回合</b>的預報，讓洋流幫你把小船推向處理區。" }],
    goalTotal: 5, goalKinds: { plastic: 1 },
    missionStudent: "正確處理 <b>5 個海廢</b>，至少包含 <b>1 個塑膠袋</b>。<br><small>利用洋流預報，讓洋流成為你的助力。</small>",
    completeText: "你把洋流預報、聚集與礁石都算進規劃裡了！",
  },
  "2-4": {
    id: "2-4", name: "Level 2-4", theme: "current", ship: { x: 4, y: 8, dir: "up" },
    // 階段 3.3：方案 C「先撿近的，再躲在礁石旁等」（研究報告 https://claude.ai/artifact/AKE12b1x97ERgfwef9wGCt；舊版 2-4 資料見 tests/baseline/history/level2-2-4-v1/）
    wastes: [[1,4,"plastic","clean"],[1,5,"bottle"],[5,6,"cup"],[8,8,"bottle"]],   // A4 乾淨塑膠袋、A5 寶特瓶、E6 紙飲料杯、H8 寶特瓶
    reefs: [[2,3],[6,3],[2,4],[4,4],[2,5]],   // B3、F3、B4、D4、B5（Level 2 礁石都是一般障礙物）
    zoneA: [7,1], zoneB: [2,1], zoneNames: { A: "回收區", B: "垃圾區" }, wasteWord: "海廢", tutorial: false,
    current: CURRENT_DIRS.up,
    currentSeq: [CURRENT_DIRS.up, CURRENT_DIRS.up, CURRENT_DIRS.up, CURRENT_DIRS.left, CURRENT_DIRS.up],   // 5 回合一循環
    shipDrift: true, reefBlock: true, warnPauseOnce: true, stackLimit: 2, cargoCapacity: 4,
    inputMode: "buttons", noPrediction: true,   // 階段 3：指令卡按鈕輸入；不顯示獨立預判（保留引擎的預測模擬）
    cmdLimit: 6,   // RC2-B：Level 2 每回合最多 6 個指令單位
    rules: [
      "這關沒有新規則：洋流預報、跨邊界、聚集和礁石都和前面一樣。",
      "這關要把 4 個海廢全部送到回收區。",
      "RUN 與「等待一回合」都會讓洋流更新，小船也會一起被推動。",
      "先觀察，再決定什麼時候行動。",
    ],
    rulesMore: [
      ["📦 貨艙", "貨艙有 4 格，可以一次帶回全部海廢。"],
      ["🧭 不只一種走法", "可以一直航行，也可以在適當的時候等待；不同走法都能過關，比比看哪一種用的指令比較少。"],
    ],
    // 階段 3.3：漸進式思考提示（只提供思考方向，不公布座標、回合或指令）
    hints: [
      "看看海廢在哪裡，再看看接下來的洋流方向。你想先回收哪一個？",
      "如果海廢繼續跟著洋流移動，過幾回合可能會出現在哪裡？",
      "一定要追著海廢跑嗎？試著比較先移動、等待洋流，以及再出發的結果。",
      "礁石不只會擋住海廢，也可能擋住被洋流推動的小船。哪個位置能幫助你掌握時機？",
    ],
    rulesFull: [
      "📣 洋流依「↑、↑、↑、←、↑」5 回合循環。",
      "延續 Level 2 全部規則，不新增規則。研究結果：最少 6 回合、18 個指令單位；允許或不使用「等待一回合」都一樣。立刻去追左上兩個海廢約需 6 回合、29 個指令單位。",
    ],
    goalTotal: 4, goalKinds: { plastic: 1 },
    missionStudent: "把 <b>4 個海廢全部</b>送到回收區，其中包含 <b>1 個塑膠袋</b>。<br><small>觀察洋流預報，想想什麼時候行動最省力。</small>",
    completeText: "你觀察洋流預報、選擇行動的時機，把 4 個海廢全部送回來了！",
  },
  "2-5": {
    id: "2-5", name: "Level 2-5", theme: "current", ship: { x: 4, y: 8, dir: "up" },
    wastes: [[3,4,"plastic","clean"],[6,6,"plastic","clean"],[8,3,"bottle"],[2,5,"bottle"],[5,5,"bottle"],[1,3,"cup"],[4,6,"cup"],[7,7,"cup"]],
    reefs: [[4,3],[7,4],[3,6],[7,6],[5,2],[8,5],[5,7],[6,3],[2,3]],   // D3、G4、C6、G6、E2、H5、E7、F3、B3（Level 2 礁石都是一般障礙物）
    zoneA: [7,1], zoneB: [2,1], zoneNames: { A: "回收區", B: "垃圾區" }, wasteWord: "海廢", tutorial: false,
    current: CURRENT_DIRS.right,
    currentSeq: [CURRENT_DIRS.right, CURRENT_DIRS.up, CURRENT_DIRS.left, CURRENT_DIRS.up, CURRENT_DIRS.right, CURRENT_DIRS.down],   // 6 回合一循環
    shipDrift: true, reefBlock: true, warnPauseOnce: true, stackLimit: 2, cargoCapacity: 4,
    inputMode: "buttons", noPrediction: true,   // 階段 3：指令卡按鈕輸入；不顯示獨立預判（保留引擎的預測模擬）
    cmdLimit: 6,   // RC2-B：Level 2 每回合最多 6 個指令單位
    rules: [
      "這是 Level 2 綜合任務。",
      "洋流預報、跨邊界、聚集與礁石都會出現。",
      "RUN 與「等待一回合」都會讓洋流更新。",
      "先想想小船和海廢會漂到哪裡，再安排程式。",
    ],
    rulesMore: [
      ["🏁 綜合挑戰", "不需要清空全部海廢；選擇更有效率的處理順序。"],
      ["🧭 換個方向", "前方有礁石時，小船會停在原格；換個方向或繞路，後面的指令仍會執行。"],
    ],
    rulesFull: [
      "📣 洋流依「→、↑、←、↑、→、↓」6 回合循環。",
      "延續 Level 2 所有規則，不新增新機制。",
    ],
    goalTotal: 6, goalKinds: { plastic: 2 },
    missionStudent: "Level 2 最終任務！正確處理 <b>6 個海廢</b>，其中至少包含 <b>2 個塑膠袋</b>。<br><small>善用洋流預報，避開礁石。</small>",
    completeText: "Level 2 完成！你已經能依照洋流預報規劃航線，也能繞開礁石找到路線。",
  },

  // ===== Level 3：風與能見度 =====
  // Stage 4.5C-2：shipDrift:true → 小船和海廢一起被洋流與風推動（共用 Level 2 的同步漂移計算；強風每一格一個階段）。
  // Stage 4.5C-1：bonusPrediction 取代舊的 requirePredictionMatch／requireFogPredictionMatch。
  //   預判只是「額外挑戰」（"env"：任何一次答對；"fog"：霧天答對一次），不是通關條件；isLevelGoalMet() 不讀它。
  "3-1": {
    inputMode: "buttons", cmdLimit: 8, editor: { loop: true },   // 階段 4.4A：改用共用按鈕編輯器（RC2-B：Level 3 每回合最多 8 個指令單位）；換牌改為「等待一回合」
    id:"3-1", name:"Level 3-1", theme:"current", shipDrift:true, ship:{x:4,y:8,dir:"up"},
    wastes:[[5,5,"bottle"],[2,5,"bottle"],[7,6,"bottle"],[3,4,"cup"],[6,3,"cup"],[1,7,"plastic","clean"]],
    reefs:[[3,3],[6,5],[8,4],[5,2]], zoneA:[7,1], zoneB:[2,1], zoneNames:{A:"回收區",B:"垃圾區"},
    wasteWord:"海廢", tutorial:false, current:{dir:"right",label:"→ 往右（東）"}, stackLimit:2, cargoCapacity:4,
    wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},
    prediction:"wasteAfter", predTrigger:"currentEvent", predInline:true, predLockFirst:true, bonusPrediction:"env",
    tutorialPredictions:[{waste:0,event:"wind"}],
    rules:["回合結束時，小船和海廢會先受洋流影響，再受到風影響。","本關風向固定往上，弱風會再推動 1 格。","小船遇到障礙物會停住；漂移不會改變船頭方向。","RUN 前先看環境資訊再預判。"],
    rulesMore:[["💨 風的順序","先洋流，再風；兩段會分開顯示。"],["🧠 預判","想一想兩段環境影響後，預判目標最後會在哪一格。"]],
    rulesFull:["洋流更新完成後，再依風向移動小船與海上的海廢。","Level 3-1 固定弱風：往上 1 格；小船也會被推動（不跨邊界，遇到礁石、處理區、沒有移走的海廢就停住）。"],
    intro:[{sel:".mapcard",title:"新環境：風",text:"回合結束時，小船和海廢會<b>先受到洋流</b>，再受到<b>風</b>影響。<br>本關是向上的弱風（1 格）。"}],
    deck:{forward:8,backward:4,turnLeft:5,turnRight:5,loop:3}, openingGuarantee:false,
    goalTotal:5, missionStudent:"正確處理 <b>5 個海廢</b>。",
    completeText:"你已經能同時判斷洋流與風向了！",
  },
  "3-2": {
    inputMode: "buttons", cmdLimit: 8, editor: { loop: true },   // 階段 4.4A：改用共用按鈕編輯器（RC2-B：Level 3 每回合最多 8 個指令單位）；換牌改為「等待一回合」
    id:"3-2", name:"Level 3-2", theme:"current", shipDrift:true, ship:{x:4,y:8,dir:"up"},
    wastes:[[4,5,"bottle"],[1,6,"bottle"],[7,5,"bottle"],[3,3,"cup"],[6,6,"cup"],[8,2,"plastic","clean"],[2,4,"cup"]],
    reefs:[[5,3],[7,4],[3,6],[6,2]], zoneA:[7,1], zoneB:[2,1], zoneNames:{A:"回收區",B:"垃圾區"},
    wasteWord:"海廢", tutorial:false, current:{dir:"right",label:"→ 往右（東）"}, stackLimit:2, cargoCapacity:4,
    weatherSeq:[
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:false},
      {wind:{dir:"up",strength:2,label:"↑ 往上・強風（2 格）"},fog:false},
    ],
    prediction:"wasteAfter", predTrigger:"currentEvent", predInline:true, predLockFirst:true, bonusPrediction:"env",
    tutorialPredictions:[{waste:0,event:"wind"}],
    rules:["每回合開始前都能看到風力預報。","弱風推 1 格，強風推 2 格。","強風會逐格移動，不會直接跳過障礙。","小船也會被風推動，遇到障礙物就停住。"],
    rulesMore:[["📣 環境預報","風力會依固定順序變化，不是隨機。"],["💨 強風","強風會分兩次各移動 1 格，每一步都會判斷阻擋。"]],
    rulesFull:["本關風力固定依「弱風→強風」循環。","每次回合結束仍是先洋流，再依本回合預報執行 1 或 2 格的風移動。"],
    intro:[{sel:".current-banner",title:"風力也會改變",text:"弱風會推 <b>1 格</b>，強風會推 <b>2 格</b>。<br>先看本回合預報，再安排你的程式。"}],
    deck:{forward:8,backward:4,turnLeft:5,turnRight:5,loop:3}, openingGuarantee:false,
    goalTotal:5, missionStudent:"正確處理 <b>5 個海廢</b>。",
    completeText:"你已經能把風力大小也算進規劃裡！",
  },
  "3-3": {
    inputMode: "buttons", cmdLimit: 8, editor: { loop: true },   // 階段 4.4A：改用共用按鈕編輯器（RC2-B：Level 3 每回合最多 8 個指令單位）；換牌改為「等待一回合」
    id:"3-3", name:"Level 3-3", theme:"current", shipDrift:true, ship:{x:4,y:8,dir:"up"},
    wastes:[[5,5,"bottle"],[2,4,"bottle"],[8,6,"bottle"],[3,3,"cup"],[6,6,"cup"],[1,7,"plastic","clean"],[7,3,"cup"]],
    reefs:[[4,3],[6,4],[3,6],[8,5]], zoneA:[7,1], zoneB:[2,1], zoneNames:{A:"回收區",B:"垃圾區"},
    wasteWord:"海廢", tutorial:false, current:{dir:"right",label:"→ 往右（東）"}, stackLimit:2, cargoCapacity:4,
    weatherSeq:[
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:false},
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:true},
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:false},
    ],
    fogHideCount:2,
    prediction:"wasteAfter", predTrigger:"currentEvent", predInline:true, predLockFirst:true, bonusPrediction:"fog",
    tutorialPredictions:[{waste:0,event:"wind"}],
    rules:["有霧時，部分海廢會暫時看不見。","礁石、小船與處理區仍然看得到。","洋流與風仍照預報正常發生。","利用前一回合觀察來推理位置。"],
    rulesMore:[["🌫️ 霧","看不見不代表消失；霧散後會在新的位置重新出現。"],["🧠 霧中預判","霧天也可以預判，試著根據規則推理。"]],
    rulesFull:["本關固定循環「晴→霧→晴」。","霧天隱藏部分海廢圖示，但實際位置與環境移動照常計算。"],
    intro:[{sel:".mapcard",title:"霧來了",text:"有霧時，部分海廢會暫時看不見，但它們沒有消失。<br>洋流與風仍然照常影響它們。"}],
    deck:{forward:8,backward:4,turnLeft:5,turnRight:5,loop:3}, openingGuarantee:false,
    goalTotal:5, missionStudent:"正確處理 <b>5 個海廢</b>。",
    completeText:"即使視野變差，你也能根據規則推理位置！",
  },
  "3-4": {
    inputMode: "buttons", cmdLimit: 8, editor: { loop: true, untangle: true },   // 階段 4.4A：改用共用按鈕編輯器（RC2-B：Level 3 每回合最多 8 個指令單位）；換牌改為「等待一回合」
    id:"3-4", name:"Level 3-4", theme:"current", shipDrift:true, ship:{x:4,y:8,dir:"up"},
    wastes:[[3,4,"plastic","clean"],[6,6,"plastic","clean"],[8,3,"bottle"],[2,5,"bottle"],[5,5,"bottle"],[1,3,"cup"],[4,6,"cup"],[7,7,"cup"]],
    reefs:[[4,3],[7,4],[3,6],[7,6],[5,2],[8,5]], zoneA:[7,1], zoneB:[2,1], zoneNames:{A:"回收區",B:"垃圾區"},
    wasteWord:"海廢", tutorial:false, current:{dir:"right",label:"→ 往右（東）"}, stackLimit:2, cargoCapacity:4,
    allowEntangle:true, allowSplitEntangle:true, untangleTool:true, bonusUntangle:true,   /* RC3-B：解纏改為額外挑戰（不擋通關、解鎖） */
    weatherSeq:[
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:false},
      {wind:{dir:"left",strength:2,label:"← 往左・強風（2 格）"},fog:false},
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:true},
    ], fogHideCount:2,
    prediction:"wasteAfter", predTrigger:"currentEvent", predInline:true, bonusPrediction:"env",
    rules:["洋流、風、霧、聚集與纏繞都可能一起出現。","先看環境預報，再決定 RUN 或「等待一回合」。","塑膠袋碰到礁石會被纏住，不能直接拾取。","新指令「解纏」：被纏住的塑膠袋在小船右邊時，用它解開，再拾取。"],   // 階段 4.5B-6：修正「換牌」「沒有新的工具」
    rulesMore:[["📣 環境預報","每回合的風向、風力與霧都會事先顯示。"],["🧭 綜合規劃","先處理哪一個海廢，會影響後續局面。"]],
    rulesFull:["延續前面的聚集規則，並加入風、霧、塑膠袋纏繞、拆分與「解纏」指令。","環境條件採固定循環，確保每次挑戰可預測。"],   // 階段 4.5B-6：Level 2 沒有纏繞與解纏
    intro:[{sel:".current-banner",title:"環境綜合挑戰",text:"從這關開始，要一起看洋流、風向、風力與霧。<br>環境不是隨機的，先看預報再規劃。"}],
    deck:{forward:8,backward:4,turnLeft:5,turnRight:5,loop:3}, openingGuarantee:false,
    goalTotal:6, goalKinds:{plastic:1}, missionStudent:"正確處理 <b>6 個海廢</b>，至少包含 <b>1 個塑膠袋</b>。塑膠袋被礁石纏住時，可以用「解纏」解開再拾取（額外挑戰）。",
    completeText:"你已經能綜合判斷洋流、風、霧與纏繞！",
  },
  "3-5": {
    inputMode: "buttons", cmdLimit: 8, editor: { loop: true, untangle: true },   // 階段 4.4A：改用共用按鈕編輯器（RC2-B：Level 3 每回合最多 8 個指令單位）；換牌改為「等待一回合」
    id:"3-5", name:"Level 3-5", theme:"current", shipDrift:true, ship:{x:4,y:8,dir:"up"},
    wastes:[[2,4,"plastic","clean"],[6,6,"plastic","clean"],[8,3,"bottle"],[3,5,"bottle"],[5,4,"bottle"],[1,3,"cup"],[4,6,"cup"],[7,7,"cup"],[5,7,"cup"]],
    reefs:[[4,3],[7,4],[3,6],[7,6],[5,2],[8,5]], zoneA:[7,1], zoneB:[2,1], zoneNames:{A:"回收區",B:"垃圾區"},
    wasteWord:"海廢", tutorial:false, current:{dir:"right",label:"→ 往右（東）"}, stackLimit:2, cargoCapacity:4,
    allowEntangle:true, allowSplitEntangle:true, untangleTool:true, bonusUntangle:true,   /* RC3-B：解纏改為額外挑戰（不擋通關、解鎖） */
    weatherSeq:[
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:false},
      {wind:{dir:"left",strength:2,label:"← 往左・強風（2 格）"},fog:false},
      {wind:{dir:"up",strength:1,label:"↑ 往上・弱風（1 格）"},fog:true},
      {wind:{dir:"down",strength:1,label:"↓ 往下・弱風（1 格）"},fog:false},
    ], fogHideCount:2,
    prediction:"wasteAfter", predTrigger:"currentEvent", predInline:true, bonusPrediction:"fog",
    rules:["這是 SEA SAVER 最終綜合任務。","洋流、風力、霧、聚集、纏繞與解纏都會出現。","所有環境條件都會事先預報，不靠運氣。","利用預判、迴圈與除錯完成任務。"],
    rulesMore:[["🏁 最終挑戰","不必清空所有海廢，重點是做出有效率的策略。"],["🌫️ 霧中推理","霧天也要利用已知資訊判斷海廢可能的位置。"]],
    rulesFull:["Level 3-5 不新增規則，整合前面所有機制。","環境循環固定為弱風→強風→霧→弱風。"],
    intro:[{sel:".current-banner",title:"SEA SAVER 最終任務",text:"沒有新規則了。<br>先觀察、再預判、安排程式，運用你前面學到的所有方法完成任務。"}],
    deck:{forward:8,backward:4,turnLeft:5,turnRight:5,loop:3}, openingGuarantee:false,
    goalTotal:7, goalKinds:{plastic:2}, missionStudent:"SEA SAVER 最終任務！正確處理 <b>7 個海廢</b>，至少包含 <b>2 個塑膠袋</b>。被纏住的塑膠袋可以先解纏再拾取（額外挑戰）。",
    completeText:"SEA SAVER 最終任務完成！你成功運用預測、規劃與除錯處理複雜環境。",
  },
};
