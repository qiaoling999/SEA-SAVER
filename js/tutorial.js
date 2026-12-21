// ===== 階段 4.5B：混合式教學層 =====
// 4.5B-1：事件入口、排隊、提示卡、看過的紀錄、教學回顧、教師開關。
// 4.5B-2：Level 1-1 九步新手教學（同一個流程 GUIDE11，不是九則獨立提示）。
// 原則：
//   1. 只讀取遊戲狀態（LEVEL、state、program、running…），絕不修改船、海廢、程式、回合、預判、紀錄或任何判定。
//   2. 提示不寫進 #hint 提示區（測試基準會記錄提示區的標題與文字）。
//   3. 教學紀錄只放在這次開啟的網頁記憶體裡（不用 localStorage、sessionStorage）。
//   4. 自動化測試（window.__TEST_CONFIG 存在）預設關閉整個教學層；只有 __TEST_CONFIG.tutorials === true 才開啟。
//      教學專屬測試若不想讓引導流程自動開始，可再加 __TEST_CONFIG.guide = false；不想出現正式情境提示，加 __TEST_CONFIG.tips = false。
(function () {
  "use strict";
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const ACTIVE = !TEST || window.__TEST_CONFIG.tutorials === true;   // 測試中預設整個教學層不運作
  const GUIDE_ON = ACTIVE && !(TEST && window.__TEST_CONFIG.guide === false);
  const TIPS_ON = ACTIVE && !(TEST && window.__TEST_CONFIG.tips === false);   // 教學專屬測試的元件測試可以關掉正式情境提示

  /** 情境提示登錄表：{ id, title, text, anchor?, levels?: ["1-4"] | "*", on: "事件名", when?(data) → bool } */
  const TUTORIALS = [];

  // ===== 引導流程（GUIDES）：同一套流程管理，每關最多一個 =====
  // kind：info＝看完按按鈕；action＝等學生真的做到（done(facts) 成立就自動前進）；after＝主流程結束後、事情發生時才出現（when(facts)）
  const MOVES = ["forward", "backward", "turnLeft", "turnRight"];
  const LV1 = ["1-1", "1-2", "1-3", "1-4", "1-5"];
  const LV2 = ["2-1", "2-2", "2-3", "2-4", "2-5"];
  const LV3 = ["3-1", "3-2", "3-3", "3-4", "3-5"];
  const L2_INTRO = ["2-1", "2-2", "2-3"];   // 4.5B-4：這幾關的鎖畫面開場改由教學卡負責（教學層啟用時）
  const LEVEL_INTRO = L2_INTRO.concat(LV3);   // 4.5B-5B：Level 3 的開場也改由教學卡負責
  // RC3.2-C1：三大海域的故事情境——併在每個海域第一張開場卡的最前面（不另外跳一張卡；看過的卡可從「教學回顧」重看）
  const AREA_STORY = {
    1: ["拯救清理港", "港口附近出現許多海廢，快讓海洋恢復乾淨吧！"],
    2: ["追蹤漂流海廢", "洋流正在改變海廢的位置，我們得想個更聰明的方法！"],
    3: ["海洋終極救援", "風與霧讓任務更加困難，考驗船長的應變能力！"],
  };
  const areaLine = t => `<span class="area-story">⚓ <b>${AREA_STORY[t][0]}</b>　${AREA_STORY[t][1]}</span>`;
  // 4.5B-2：Level 1-1 九步新手教學（4.5A 第 3 節＋第 11.2、11.3 節）
  const GUIDE11 = {
    id: "guide-1-1", level: "1-1", title: "Level 1-1 基本操作", reviewSub: "新手教學，可以一步一步看",
    tag: (i, n) => `🧭 新手教學 ${i}／${n}`, tagAfter: "🧭 新手教學", reviewTag: "📘 教學回顧・基本操作", xLabel: "關閉並跳過新手教學",
    note: "按 ✕ 或「跳過教學」會結束新手教學，之後仍可從「更多 → 教學回顧」重新查看。",
    steps: [
      // RC3.2-B2：七個重點都保留；學生已經用操作做到的說明步驟會自動往下（doneBy），不必再按「下一步」
      { key: "welcome", kind: "info", anchor: ".b-mission", title: "歡迎來到 SEA SAVER！",
        text: areaLine(1) + "任務：把寶特瓶送到<b>回收區</b>。跟著幾個小步驟，邊做邊學！", ok: "開始", doneBy: f => f.moveAdded },
      // RC3-C：第 2 步的重點是黃色虛線作業格（隨船頭方向改變位置），不是船外框
      { key: "ship", kind: "info", anchor: ".board .cell.work-side, .board .ship-img", title: "船頭與黃色作業格",
        text: "<b>船頭朝哪裡，前進就往哪裡走。</b><br><b>黃色虛線框</b>是船右側的作業格，海廢或處理區在框內才能拾取或卸載。" },
      { key: "addCmd", kind: "action", anchor: ".b-btncards", title: "加入一個指令", done: f => f.moveAdded,
        text: "點<b>任何一張</b>移動指令（前進、後退、左轉、右轉），把它加入程式。", wait: "加入後會自動進到下一步。" },
      { key: "program", kind: "info", anchor: ".prog", title: "看懂程式排列區",
        text: "指令出現在<b>程式排列區</b>了！編號 1 會最先執行，接著是 2、3……每回合最多 <b>5 個單位</b>。想加更多指令也可以，排好再往下。",
        doneBy: f => f.progMax >= 2 || f.runs > 0 },   // RC3.2-B2：再加一個指令或直接 RUN＝已經懂了
      { key: "run", kind: "action", anchor: "#btn-run", title: "先想，再 RUN", done: f => f.runs > 0,
        text: "按 RUN 之前，先在心裡走一遍：小船最後會停在哪一格？想好了就按 <b>RUN</b>。", wait: "RUN 結束後會自動進到下一步。" },
      // 第 6 步：一律嵌入式，放在「RUN 結果」下面（不蓋住任務、地圖、小船、結果、程式排列與按鈕）
      // RC3.2-A2：RUN 剛結束時程式與編輯紀錄都清空了、「復原」不能按 → 這一步只說明結果和小船現在的位置（框住小船），不再指向復原；
      //   學生開始排下一段指令就自動往下。「復原」改由編輯時的情境提示（tip-undo）在真的能按時介紹
      { key: "compare", kind: "info", anchor: ".board .ship-img", title: "比較結果，再修改", inlineAfter: "#hint",
        text: f => f && f.lastRunIssue
          ? "剛剛有一步<b>沒有成功</b>，看看上面的 RUN 結果。<b>小船不會返回原位</b>：下一段程式要從<b>小船現在的位置</b>開始排。"
          : "看看上面的 RUN 結果，和你想的一樣嗎？<b>小船不會返回原位</b>：下一段程式要從<b>小船現在的位置</b>開始排。",
        doneBy: f => f.editAfterRun },
      { key: "rightSide", kind: "info", anchor: "#btn-cards [data-btn=\"pickup\"]", title: "小船的右邊是作業側",
        text: "拾取時，寶特瓶要在小船的<b>右邊相鄰格</b>。想一想：怎麼讓寶特瓶出現在小船的右邊？", ok: "自己試試看",
        // 4.5B-8：學生已經成功拾取過，這一步的問題已經用操作回答了 → 記為「透過操作完成」，不顯示（不記為看過）
        doneBy: f => f.pickupOk },
      { key: "pickupOk", kind: "after", when: f => f.pickupOk, anchor: ".b-cargo", title: "撿到了！救起第一個海廢！", ok: "繼續任務",
        text: "太棒了！寶特瓶進了<b>貨艙</b>。貨艙最多放 2 個，裝好後要送到<b>回收區</b>。" },
      { key: "unloadOk", kind: "after", when: f => f.unloadOk, anchor: ".board .dock-a", title: "送達！", ok: "繼續任務",
        text: "卸載時，回收區也要在小船的<b>右邊</b>。繼續完成任務吧！" },
    ],
  };
  // 4.5B-3：Level 1-4 迴圈 ×2 動手教學（4.5A 第 4.2 節＋第 11.4 節）。
  //   「迴圈操作教學完成」只看操作事件（打開、放進移動指令、結束迴圈）；「有效迴圈」只讀引擎在 RUN 中的判定（runEnd.loops），不自己判斷。
  // 迴圈的結果（4.5B-3 最終驗收）：完整的錯誤原因已經寫在上方的 RUN 結果裡，這裡不重複，只給引導問句
  const LOOP_OK = "這次的迴圈<b>算數</b>！重複的路線交給迴圈，程式就變短了。";
  const LOOP_NOT_YET = "這次的迴圈還不算有效迴圈（不影響通關）。看看上方的 RUN 結果，想一想：哪些指令<b>重複執行</b>了？小船每次都成功移動嗎？";
  const LOOP_STOPPED = "RUN 在迴圈做完兩輪<b>之前</b>就停止了，所以迴圈沒有完整執行。看看上方的 RUN 結果，想一想：小船在哪一步停下來？那一步為什麼走不過去？";
  const GUIDE14 = {
    id: "guide-1-4", level: "1-4", title: "迴圈 ×2 的用法", reviewSub: "怎麼打開、放指令、結束迴圈",
    reviewOnly: true,   // RC3-C：1-4 已有獨立的 4×4 迴圈練習 → 正式關卡不再自動跑多步迴圈教學（仍可從「教學回顧」重看）
    tag: (i, n) => `🔁 迴圈教學 ${i}／${n}`, tagAfter: "🔁 迴圈教學", reviewTag: "📘 教學回顧・迴圈 ×2", xLabel: "關閉並跳過迴圈教學",
    note: "按 ✕ 或「跳過教學」會結束迴圈教學，之後仍可從「更多 → 教學回顧」重新查看。",
    steps: [
      { key: "meet", kind: "info", anchor: "#btn-cards [data-btn=\"loop\"]", title: "新的指令：迴圈 ×2",
        text: "<b>迴圈 ×2</b> 會把放在裡面的移動指令<b>重複做兩次</b>。用不用迴圈由你決定；用迴圈成功完成一段重複航行，是這一關的<b>額外挑戰</b>。" },
      { key: "open", kind: "action", anchor: "#btn-cards [data-btn=\"loop\"]", title: "打開迴圈", done: f => f.loopOpened,
        text: "按「<b>迴圈 ×2</b>」，程式排列區會出現一個迴圈框。", wait: "打開後會自動進到下一步。" },
      { key: "fill", kind: "action", anchor: "#program .bloop", title: "在迴圈裡放指令", done: f => f.loopFilled || f.loopClosed,
        text: "把 <b>1～5 個移動指令</b>放進迴圈（1 個也可以）。<br>整個迴圈只算 <b>1 個單位</b>，裡面的指令不另外計算。", wait: "放好後會自動進到下一步。" },
      { key: "close", kind: "action", anchor: ".loop-act[data-loopact=\"close\"]", title: "結束迴圈", done: f => f.loopClosed,
        text: "放好了就按「<b>結束迴圈</b>」。迴圈外面還可以再加其他指令。", wait: "按下後會自動進到下一步。" },
      { key: "think", kind: "info", anchor: "#program .bloop", title: "RUN 時會做兩輪",
        text: "RUN 時，迴圈裡的指令會<b>做完一輪再做一輪</b>，但單位只算一次。小船最後會停在哪裡？" },
      { key: "result", kind: "after", when: f => f.loopRuns > 0, anchor: "#hint", inlineAfter: "#hint", title: "迴圈的結果",
        text: f => !f || f.lastLoop == null ? "RUN 之後，會告訴你這次的迴圈算不算數。"
          : f.lastLoop.valid ? LOOP_OK : f.lastLoop.fatal ? LOOP_STOPPED : LOOP_NOT_YET,
        lint: () => [LOOP_OK, LOOP_STOPPED, LOOP_NOT_YET],
        ok: f => f && f.lastLoop && f.lastLoop.valid ? "繼續任務" : f && f.lastLoop ? "我來試試" : "" },
      // 第一次不算數、之後才成功：再告訴學生一次（第一次就成功的話不需要這一步）
      { key: "valid", kind: "after", when: f => f.loopValid, skipIf: f => f.firstLoopValid === true, anchor: "#hint", inlineAfter: "#hint", title: "迴圈算數了！", ok: "繼續任務",
        text: "這次的迴圈<b>算數</b>了！你找到了可以重複的路線。" },
    ],
  };
  const GUIDES = [GUIDE11, GUIDE14];
  GUIDES.forEach(gd => { gd.mainEnd = gd.steps.findIndex(s => s.kind === "after"); if (gd.mainEnd < 0) gd.mainEnd = gd.steps.length; });
  const guideFor = lv => GUIDES.find(gd => gd.level === lv) || null;
  const MAIN_END = GUIDE11.mainEnd;
  // 引導進行時，學生正在操作的地方也不要蓋住：程式排列、指令卡、地圖上的小船
  // 4.5B-3 最終驗收：教學卡與情境提示都不遮住地圖、小船、貨艙與目前顯示的圖例
  const MAP_AVOID = ["#board-stage", ".board .ship-img", ".b-cargo", "#map-bar", ".mapcard .legend", "#legend-fold"];
  // 4.5B-3 最後驗收：也不遮住標題列（遊戲標題、關卡標籤）與任務說明
  MAP_AVOID.push("header.top", ".b-mission");
  const GUIDE_AVOID = ["#program", ".b-btncards"].concat(MAP_AVOID);
  // 情境提示：另外不遮住程式排列區（含「本回合指令」與「已使用回合」）與指令卡
  const TIP_AVOID = MAP_AVOID.concat(["section.prog", ".b-btncards"]);
  const stepIdOf = (gd, i) => `${gd.id}:${i + 1}`;
  const freshFacts = () => ({
    // 1-1
    moveAdded: false,       // 程式裡出現過任何移動指令
    runs: 0,                // 在這一關 RUN 過幾次
    lastRunIssue: false,    // 最近一次 RUN 有沒有暫停或重大錯誤
    undoAfterRun: false,    // （RC3.1 起 RUN 後不能復原；保留欄位）
    modified: false,        // （同上）
    reRun: false,           // 改過之後又 RUN 了一次（不是完成條件）
    compareSeen: false,     // 已看過第 6 步「比較結果，再修改」
    progMax: 0,             // RC3.2：程式裡最多同時有幾個指令
    editAfterRun: false,    // RC3.2：RUN 之後又開始排指令
    pickupOk: false, unloadOk: false,
    // 1-4（迴圈）
    loopOpened: false,      // 打開過迴圈
    loopFilled: false,      // 迴圈框裡放了 1 個以上的移動指令
    loopClosed: false,      // 關上了一個有指令的迴圈（＝迴圈操作教學完成；RC3：1 個指令也算）
    loopRuns: 0,            // 有迴圈被執行的 RUN 次數
    lastLoop: null,         // 最近一次執行的迴圈結果（引擎判定）：{ valid, notValid, fatal }
    firstLoopValid: null,   // 第一次執行的迴圈是否算數（null＝還沒執行過）
    loopValid: false,       // 曾經有一次迴圈算數（引擎判定）
  });
  const newState = () => ({ status: "idle", step: 0, facts: freshFacts(), auto: [], completed: [], dismissed: [], skippedAt: null, restoredSpec: null, runAfterModify: false });
  const GS = Object.fromEntries(GUIDES.map(gd => [gd.id, newState()]));
  const g = GS[GUIDE11.id];   // 1-1 的狀態（測試沿用）
  // RC3-A2：學生按過「跳過教學」的選擇保存在本機進度（教師模式不保存）；重新開啟網頁後仍尊重
  if (window.SeaProgress) SeaProgress.data.tutSkipped.forEach(id => { if (GS[id]) GS[id].status = "skipped"; });
  // 三種紀錄分開：看過（mem.seen，實際顯示時）／完成（completed，學生按了繼續或真的做到）／跳過（status = "skipped"，skippedAt＝在第幾步跳過）
  // status：idle（還沒開始）→ active（進行中）→ done（主流程完成）／skipped（跳過）→ complete（之後的步驟也結束）

  // ----- 教學紀錄（只在這次開啟的網頁） -----
  const mem = {
    enabled: true,                 // 教師可以關閉自動提示
    seen: new Set(),               // 已經「實際顯示過」的提示 id（含 guide-1-1:n）
  };
  let queue = [];                  // 排隊中的提示：{ def, level, data }
  let current = null;              // 目前顯示中的提示：{ def, level, review, guide?: { index } }
  let suspended = null;            // 被 RUN、視窗收起、還沒按「知道了」的情境提示（之後原樣再顯示，不重複記錄）
  let pollTimer = null;

  // ----- 讀取遊戲狀態（唯讀） -----
  const $ = id => document.getElementById(id);
  const visible = el => !!el && !el.hidden && el.offsetParent !== null;
  const levelId = () => (typeof LEVEL === "object" && LEVEL ? LEVEL.id : null);
  const isRunning = () => typeof running !== "undefined" && running;
  const progNow = () => (typeof program !== "undefined" && Array.isArray(program) ? program : []);
  /** 指令種類（沿用遊戲的 itemType；只讀） */
  const typeOf = it => { try { return typeof itemType === "function" ? itemType(it) : it.type; } catch (e) { return null; } };
  const progSpec = () => JSON.stringify(progNow().map(it => it.kind === "loop" ? ["loop", (it.body || []).map(typeOf)] : typeOf(it)));
  const hasMove = () => progNow().some(it => it.kind === "loop" ? (it.body || []).length > 0 : MOVES.includes(typeOf(it)));
  /** 目前不能顯示提示的情況：RUN／等待中、暫停等「繼續執行」、各種視窗、操作導覽、選單、不在遊戲畫面 */
  function blocked() {
    if (visible($("btn-continue"))) return "paused";   // 暫停也在 RUN 之中，先回報「暫停」
    if (isRunning()) return "running";
    const gs = $("game-screen"); if (!gs || gs.hidden) return "not-game";
    if ($("tour") && !$("tour").hidden) return "tour";
    for (const id of ["settle-dlg", "restart-dlg", "teacher-dlg", "wait-dlg", "tut-review", "practice-dlg", "info-dlg"]) if ($(id) && !$(id).hidden) return id;
    if ($("more-menu") && !$("more-menu").hidden) return "menu";
    return null;
  }

  // ----- 提示卡元件 -----
  let card, ring;
  function buildDom() {
    card = document.createElement("section");
    card.className = "coach"; card.id = "coach"; card.hidden = true;
    card.setAttribute("role", "region"); card.setAttribute("aria-label", "教學提示");
    card.innerHTML = `<button type="button" class="coach-x" id="coach-x" aria-label="關閉提示">✕</button>
      <img class="coach-captain" id="coach-captain" alt="" width="256" height="256" src="assets/stage5/captain/explain.webp" onerror="this.hidden=true">
      <p class="coach-tag" id="coach-tag">💡 小提示</p>
      <h3 class="coach-title" id="coach-title"></h3>
      <div class="coach-text" id="coach-text" aria-live="polite"></div>
      <p class="coach-wait" id="coach-wait" hidden></p>
      <div class="coach-actions" id="coach-actions"></div>
      <p class="coach-note" id="coach-note" hidden></p>`;
    document.body.appendChild(card);
    ring = document.createElement("div");
    ring.className = "coach-ring"; ring.id = "coach-ring"; ring.hidden = true; ring.setAttribute("aria-hidden", "true");
    document.body.appendChild(ring);
    $("coach-actions").addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b) onAct(b.dataset.act); });
    $("coach-x").addEventListener("click", () => onAct("x"));
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape" || card.hidden) return;
      if (blocked()) return;   // 其他視窗開著時交給它們處理 Esc
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      onAct("x");
    });
    window.addEventListener("resize", schedulePlace);
    window.addEventListener("scroll", schedulePlace, true);
    // 版面高度改變但沒有捲動時（例如 RUN 結束後上方區塊收起），高亮框與提示卡也要跟著重新定位
    if (typeof ResizeObserver === "function") new ResizeObserver(schedulePlace).observe(document.body);
  }

  /** 不能被浮動提示卡蓋住的地方（看得見的才算）：操作按鈕、預判卡與鎖定說明、工具列，
   *  以及「這次 RUN 的結果與錯誤原因」（#hint）、最新一筆展開的執行紀錄（歷史紀錄不全部列入） */
  const PROTECT = ["#btn-run", "#btn-wait", "#btn-continue", "#btn-stop", "#pred-card", "#run-lock", ".prog-tools", "#cap-note", "#hint", "#history > details:first-child"];
  function protectedRects(extra) {
    const out = [];
    for (const s of PROTECT.concat(extra || [])) document.querySelectorAll(s).forEach(el => { if (visible(el) && !foldedAway(el)) { const r = el.getBoundingClientRect(); if (r.width && r.height) out.push(r); } });
    return out;
  }
  /** 收合中的圖例（<details> 沒有打開）只看得到標題列，裡面的內容不算「目前顯示」 */
  const foldedAway = el => { const d = el.closest("details:not([open])"); return !!(d && d !== el && !el.closest("summary")); };
  const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const isInline = () => innerWidth <= 860;   // 手機、平板直向：嵌入頁面，不浮動

  function anchorEl(def) { return def && def.anchor ? document.querySelector(def.anchor) : null; }
  /** 嵌入式提示要插在哪個區塊前面（由近到遠：RUN 那一排、預判卡位置、一般面板；找不到就放在地圖區最前面） */
  function inlineHost(a) {
    return (a && a.closest(".actions, #pred-slot, .box, section, .mapcard, .b-mission, .current-banner, .fold")) || document.querySelector(".mapcard") || document.querySelector(".game");
  }
  /** 實際排版的父層（跳過 display:contents 的外框） */
  function boxParent(el) { let p = el.parentElement; while (p && getComputedStyle(p).display === "contents") p = p.parentElement; return p; }
  /** 嵌入式：插在目標區塊正前方。父層是 grid／flex 時沿用目標的 order 與欄位，畫面上才會緊貼在目標前面 */
  function placeInline(a) {
    card.classList.add("inline"); card.classList.remove("floating");
    card.style.left = card.style.top = "";
    let host = inlineHost(a); if (!host || !host.parentNode) return;
    // 地圖格子裡的目標（小船、回收區）：插在整個地圖區前面
    if (host.closest && host.closest(".board")) host = host.closest(".mapcard") || host;
    // 橫向 flex 裡（例如地圖下方的貨艙列）插進去會變成並排：改插在整列前面
    for (let k = 0; k < 3; k++) {
      const bp = boxParent(host), cs = bp && getComputedStyle(bp);
      if (cs && /flex/.test(cs.display) && !/column/.test(cs.flexDirection) && bp.parentNode) host = bp; else break;
    }
    const moved = card.nextElementSibling !== host;
    if (moved) host.parentNode.insertBefore(card, host);
    const bp = boxParent(host), ps = bp ? getComputedStyle(bp).display : "", hs = getComputedStyle(host);
    card.style.order = /grid|flex/.test(ps) ? hs.order : "";
    // 4.5B-4：任務說明裡（預報條、本關小提醒並排的格線）：提示卡獨佔一整列，不和預報條擠在同一格
    card.style.gridColumn = /grid/.test(ps) ? (bp && bp.classList.contains("b-mission") ? "1 / -1" : hs.gridColumn) : "";
    return moved;
  }
  /** 嵌入在指定區塊的正後方（沿用它的 order 與欄位，畫面上緊接在它下面） */
  function placeInlineAfter(el) {
    card.classList.add("inline"); card.classList.remove("floating");
    card.style.left = card.style.top = "";
    const moved = card.previousElementSibling !== el;
    if (moved) el.parentNode.insertBefore(card, el.nextSibling);
    const bp = boxParent(el), ps = bp ? getComputedStyle(bp).display : "", hs = getComputedStyle(el);
    card.style.order = /grid|flex/.test(ps) ? hs.order : "";
    card.style.gridColumn = /grid/.test(ps) ? hs.gridColumn : "";
    return moved;
  }
  /** 桌面版找不到安全的浮動位置時（4.5B-3 最後驗收）：
   *  目標在右欄（RUN、預測卡、程式…）→ 嵌入在左欄「目前畫面上看得到的」第一個區塊前面。
   *  這樣 RUN、預測卡不會被推動，提示卡也不必大幅捲動就看得到。目標在左欄時沿用原本的嵌入方式。 */
  function placeInlineDesktop(a) {
    const mc = document.querySelector(".game .main-col");
    if (!mc || !a || mc.contains(a)) return placeInline(a);
    if (card.parentNode === mc && card.classList.contains("inline")) {   // 已經在左欄而且看得到：不要跟著捲動跳來跳去
      const c = card.getBoundingClientRect();
      if (c.bottom > 0 && c.top < innerHeight) return false;
    }
    const kids = [...mc.children].filter(el => el !== card && visible(el) && el.getBoundingClientRect().height > 0);
    const host = kids.find(el => el.getBoundingClientRect().top >= 0) || kids[kids.length - 1];
    if (!host) return placeInline(a);
    card.classList.add("inline"); card.classList.remove("floating");
    card.style.left = card.style.top = "";
    const moved = card.nextElementSibling !== host;
    if (moved) mc.insertBefore(card, host);
    const ps = getComputedStyle(mc).display, hs = getComputedStyle(host);
    card.style.order = /grid|flex/.test(ps) ? hs.order : "";
    card.style.gridColumn = /grid/.test(ps) ? hs.gridColumn : "";
    return moved;
  }
  let placeQueued = false;
  // 重新定位時改成嵌入式（或換了位置）：做一次幅度小的捲動，讓提示卡完整出現
  // RC2-F：版面在卡片出現後才長高（例如 Level 3 回合結束的環境結果、字級放大後的結果欄），嵌入式卡片可能被推出畫面底部
  //   → 版面大小改變時，卡片「剛被推出畫面」才補捲（學生自己捲動不會觸發，因為那不會改變版面大小）
  let wasIn = false;
  const cardInView = () => { const c = card.getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight; };
  function schedulePlace() { if (placeQueued || !card || card.hidden) return; const inBefore = wasIn; placeQueued = true; requestAnimationFrame(() => { placeQueued = false; const moved = place(); const pushedOut = inBefore && card.classList.contains("inline") && !cardInView(); if ((moved || pushedOut) && current) gentleScroll(anchorEl(current.def)); wasIn = cardInView(); }); }
  // 先決定提示卡的位置，再畫高亮框：嵌入式會把版面往下推，高亮框要跟著目標最後的位置
  function place() { const moved = placeCard(); drawRing(); return moved; }
  function drawRing() {   // 高亮：只畫外框，pointer-events:none，不攔截任何操作
    if (!current) return;
    if (current.def.info) { ring.hidden = true; ring._anchor = null; return; }   // RC2-D：中央情報卡不畫高亮框
    const a = anchorEl(current.def), ar = a && visible(a) ? a.getBoundingClientRect() : null;
    if (ar && ar.width && ar.height) {
      const pad = 4, want = { left: ar.left - pad, top: ar.top - pad };
      // 4.5B-5B：高亮框改用「頁面座標」（absolute），跟著頁面一起捲動，不必在捲動中一直追位置
      // （原本 fixed＋移動動畫，長距離平滑捲動時會落後目標）。只用 JS 設定，不改 CSS 檔。
      ring.style.position = "absolute";
      // 換了目標（新的卡片或下一步）：直接出現在新位置，不從舊目標滑過去；同一個目標的版面移動才用動畫
      const jump = ring.hidden || ring._anchor !== a;
      ring._anchor = a;
      if (jump) ring.style.transition = "none";
      Object.assign(ring.style, { width: `${ar.width + pad * 2}px`, height: `${ar.height + pad * 2}px` });
      ring.hidden = false;
      const cb = ring.offsetParent, cr = cb ? cb.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
      const bl = cb ? cb.clientLeft : 0, bt = cb ? cb.clientTop : 0;
      ring.style.left = `${Math.round(want.left - cr.left - bl)}px`;
      ring.style.top = `${Math.round(want.top - cr.top - bt)}px`;
      if (jump) { void ring.offsetWidth; requestAnimationFrame(() => { ring.style.transition = ""; }); }
    } else { ring.hidden = true; ring._anchor = null; }
  }
  function placeCard() {
    if (!current) return;
    // RC2-D：海洋情報是畫面中央的放大卡片（固定位置，不插進版面 → 不改變地圖大小、不造成捲動）
    card.classList.toggle("center", !!current.def.info);
    if (current.def.info) {
      card.classList.remove("inline", "floating"); card.style.left = card.style.top = ""; card.style.order = card.style.gridColumn = "";
      if (card.parentNode !== document.body) document.body.appendChild(card);
      return false;
    }
    const a = anchorEl(current.def);
    const ar = a && visible(a) ? a.getBoundingClientRect() : null;
    if (current.def.inlineAfter) {   // 指定嵌入在某個區塊後面（所有寬度）
      const after = document.querySelector(current.def.inlineAfter);
      if (after && visible(after)) return placeInlineAfter(after);
    }
    if (isInline()) return placeInline(a);
    // 4.5B-5B：這張卡已經改用嵌入式，就維持嵌入到關閉為止。捲動後畫面上出現浮動空位時不再切換，
    // 避免「浮動 ↔ 嵌入」來回切換、畫面一直捲動（卡片不穩定、按不到）
    if (current.stickInline) return placeInlineDesktop(a);
    card.classList.add("floating"); card.classList.remove("inline");
    card.style.order = card.style.gridColumn = "";
    if (card.parentNode !== document.body) document.body.appendChild(card);
    const m = 12, vw = document.documentElement.clientWidth, vh = innerHeight;
    const pw = card.offsetWidth, ph = card.offsetHeight;
    const prot = protectedRects(current.def.avoid || TIP_AVOID);
    const fits = (l, t) => {
      const r = { left: l, top: t, right: l + pw, bottom: t + ph };
      if (l < m || t < m || r.right > vw - m || r.bottom > vh - m) return false;
      if (ar && overlap(r, ar)) return false;
      return !prot.some(p => overlap(r, p));
    };
    const cands = [];
    if (ar) {
      const cx = ar.left + ar.width / 2 - pw / 2, cy = ar.top + ar.height / 2 - ph / 2;
      cands.push([cx, ar.bottom + m], [cx, ar.top - m - ph], [ar.right + m, cy], [ar.left - m - pw, cy],
        [ar.left, ar.bottom + m], [ar.right - pw, ar.bottom + m], [ar.left, ar.top - m - ph], [ar.right - pw, ar.top - m - ph]);
    }
    // 退路：左欄（地圖欄）下方、左上、畫面左下角，最後才是右下角
    const mc = document.querySelector(".game .main-col");
    if (mc) { const r = mc.getBoundingClientRect(); cands.push([r.left + 8, Math.min(vh - ph - m, r.bottom - ph - 8)], [r.left + 8, Math.max(m, r.top + 8)]); }
    cands.push([m, vh - ph - m], [m, m], [vw - pw - m, vh - ph - m], [vw - pw - m, m]);
    const pick = cands.find(([l, t]) => fits(Math.round(l), Math.round(t)));
    if (!pick) { current.stickInline = true; return placeInlineDesktop(a); }   // 沒有安全的浮動位置：改用嵌入式，絕不蓋住按鈕與結果
    card.style.left = `${Math.round(pick[0])}px`; card.style.top = `${Math.round(pick[1])}px`;
    return false;
  }
  /** 嵌入式出現時的捲動：只做必要、幅度小的捲動 */
  function gentleScroll(a) {
    if (card.classList.contains("center")) return;   // RC2-D：中央情報卡不捲動頁面
    if (!card.classList.contains("inline")) {
      if (a && visible(a)) { const r = a.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) a.scrollIntoView({ block: "nearest" }); }
      return;
    }
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const c = card.getBoundingClientRect(), r = a && visible(a) ? a.getBoundingClientRect() : c, m = 12, vh = innerHeight;
    const cardIn = c.top >= m && c.bottom <= vh - m;
    const top = Math.min(c.top, r.top), bottom = Math.max(c.bottom, r.bottom);
    let dy = 0;
    if (bottom - top <= vh - 2 * m) {   // 提示卡和目標放得下：讓兩者一起出現
      if (bottom > vh - m) dy = bottom - vh + m;
      if (top - dy < m) dy = top - m;
    } else if (!cardIn) {                // 放不下：只讓提示卡完整出現（目標緊接在下面）
      dy = c.bottom > vh - m ? c.bottom - vh + m : c.top - m;
    }
    // 提示卡已經看得到時，不做大於半個畫面的捲動（避免突兀）
    if (cardIn && Math.abs(dy) > vh * 0.5) dy = 0;
    if (Math.abs(dy) > 1) window.scrollBy({ top: dy, behavior });
  }

  function renderActions(acts) {
    $("coach-actions").innerHTML = acts.map(x => `<button type="button" class="${x.primary ? "coach-ok" : "coach-sub"}" data-act="${x.act}"${x.primary ? ' id="coach-ok"' : ""}>${x.label}</button>`).join("");
  }
  function show(item, opts = {}) {
    current = { def: item.def, level: item.level, review: !!opts.review, guide: opts.guide || null, data: item.data };
    $("coach-tag").textContent = opts.tag || item.def.tag || (opts.review ? "📘 教學回顧" : "💡 小提示");
    card.classList.toggle("is-info", !!item.def.info);
    $("coach-title").textContent = item.def.title || "";
    $("coach-text").innerHTML = (typeof item.def.text === "function" ? item.def.text(item.data || null) : item.def.text) || "";
    const w = $("coach-wait"); w.textContent = item.def.wait || ""; w.hidden = !item.def.wait;
    const nt = $("coach-note"); nt.textContent = item.def.note || ""; nt.hidden = !item.def.note;
    const okLabel = (typeof item.def.ok === "function" ? item.def.ok(item.data || null) : item.def.ok) || "知道了";   // C-4：依情境的按鈕文字（功能不變）
    const acts = opts.actions || [{ label: okLabel, act: "ok", primary: true }];
    renderActions(acts);
    // Stage 5.0：女船長姿態依情境（打招呼、說明、思考、觀察、提醒、鼓勵）；只換圖片，不影響按鈕與流程
    const prim = (acts.find(x => x.primary) || {}).label || "";
    const pose = /^tip-err-|tip-l2-reef/.test(item.def.id || "") ? "warn" : prim === "開始" ? "welcome" : prim === "繼續任務" ? "cheer"
      : prim === "我來試試" || prim === "再想想" ? "think" : prim === "繼續探索" ? "observe" : opts.review ? "observe" : "explain";
    const cap = $("coach-captain"); if (cap) { cap.dataset.pose = pose; const src = `assets/stage5/captain/${pose}.webp`; if (!cap.src.endsWith(src)) cap.src = src; }
    $("coach-x").setAttribute("aria-label", opts.xLabel || "關閉提示");
    $("coach-x").title = opts.xLabel || "關閉提示";
    card.classList.toggle("is-guide", !!opts.guide);
    card.hidden = false;
    place();
    // 「實際顯示」才記錄為看過；教學回顧、恢復顯示不改變紀錄
    if (!opts.review && !opts.resume) {
      mem.seen.add(item.def.id);
      if (typeof item.def.onShow === "function") { try { item.def.onShow(); } catch (e) {} }   // 4.5B-5B：真的顯示時才記錄（回顧不算）
    }
    log("show", item.def.id, opts.review ? "review" : opts.resume ? "resume" : "auto");
    gentleScroll(anchorEl(item.def));
    wasIn = true;   // 剛顯示時當作「應該完整出現」：之後版面長高把它推出畫面，就補捲一次
  }
  function hide() { if (card) { card.hidden = true; ring.hidden = true; } }
  function dismiss(how) {
    if (!current) return;
    const was = current.def.id;
    log("dismiss", was, how);
    current = null; hide();
    if (was === "info-entangle") setTimeout(() => emit("infoClosed", { id: was }), 0);   // RC3-C：情報之後才說明怎麼解纏
    flushSoon();
  }

  // ===== 引導流程管理（九步教學、迴圈教學共用） =====
  function autoAdvance(gd) {
    const st = GS[gd.id];
    // 動手步驟做到了，或說明步驟的內容已經用操作達成（doneBy，4.5B-8）：直接完成，不顯示、不記為看過
    const doneNow = sp => (sp.kind === "action" && sp.done(st.facts)) || (sp.kind === "info" && typeof sp.doneBy === "function" && sp.doneBy(st.facts));
    while (st.status === "active" && st.step < gd.mainEnd && doneNow(gd.steps[st.step])) {
      st.auto.push(st.step + 1); st.completed.push(st.step + 1); log("guide", gd.id + " auto", st.step + 1); st.step++;   // 學生已經做到：直接完成，不要求重做
    }
    if (st.status === "active" && st.step >= gd.mainEnd) { st.status = "done"; log("guide", gd.id + " status", "done"); }
  }
  /** 目前關卡的引導現在要顯示第幾步（0 起算）；沒有就回傳 -1 */
  function guideWant() {
    const gd = guideFor(levelId());
    if (!gd || !GUIDE_ON || !mem.enabled) return -1;
    const st = GS[gd.id];
    if (st.status === "active") { autoAdvance(gd); if (st.status === "active") return st.step; }
    if (st.status === "done" || st.status === "skipped") {
      for (let i = gd.mainEnd; i < gd.steps.length; i++) {
        const s = gd.steps[i];
        // 之後的步驟要等學生按「知道了」或關閉才算結束；中途被 RUN、選單、回顧收起的話，之後會再出現
        if (st.completed.includes(i + 1) || st.dismissed.includes(i + 1)) continue;
        if (s.skipIf && s.skipIf(st.facts)) continue;   // 不需要這一步（不記成完成）
        return s.when(st.facts) ? i : -1;                // 依序：前一步沒結束，後一步不會出現
      }
      st.status = "complete"; log("guide", gd.id + " status", "complete");
    }
    return -1;
  }
  function guideDef(gd, i, review) {
    const s = gd.steps[i], st = GS[gd.id];
    const text = typeof s.text === "function" ? s.text(review ? null : st.facts) : s.text;
    return { id: stepIdOf(gd, i), title: s.title, text, anchor: s.anchor, wait: review ? "" : (s.kind === "action" ? s.wait : ""), avoid: GUIDE_AVOID, inlineAfter: s.inlineAfter || null,
      note: !review && i < gd.mainEnd ? gd.note : "" };
  }
  function showGuide(gd, i) {
    const s = gd.steps[i], main = i < gd.mainEnd;
    const actions = s.kind === "action" ? [{ label: "跳過教學", act: "skip" }]
      : main ? [{ label: "跳過教學", act: "skip" }, { label: s.ok || "下一步", act: "ok", primary: true }]   // C-4：逐步教學「下一步」
      : [{ label: (typeof s.ok === "function" ? s.ok(GS[gd.id].facts) : s.ok) || "知道了", act: "ok", primary: true }];
    show({ def: guideDef(gd, i), level: gd.level }, { guide: { id: gd.id, index: i }, tag: main ? gd.tag(i + 1, gd.mainEnd) : gd.tagAfter, actions, xLabel: main ? gd.xLabel : "關閉提示" });
    if (s.key === "compare") GS[gd.id].facts.compareSeen = true;
  }
  function showGuideReview(gd, i) {
    const n = gd.steps.length;
    const actions = [];
    if (i > 0) actions.push({ label: "上一步", act: "prev" });
    actions.push(i < n - 1 ? { label: "下一步", act: "next", primary: true } : { label: "看完了", act: "close", primary: true });
    show({ def: guideDef(gd, i, true), level: levelId() }, { review: true, guide: { id: gd.id, index: i }, tag: `${gd.reviewTag} ${i + 1}／${n}`, actions, xLabel: "關閉教學回顧" });
  }
  function startGuide(gd, why) {
    if (!gd || gd.reviewOnly || !GUIDE_ON || !mem.enabled || GS[gd.id].status !== "idle" || levelId() !== gd.level) return;
    GS[gd.id].status = "active"; GS[gd.id].step = 0; log("guide", gd.id + " start", why);
  }
  function skipGuide(gd, how) {
    const st = GS[gd.id];
    if (st.status !== "active") return;
    st.status = "skipped"; st.skippedAt = st.step + 1; log("guide", gd.id + " skip", how);   // 跳過不會把剩下的步驟記成完成
    if (window.SeaProgress && !(document.body.dataset.mode === "teacher")) SeaProgress.setTutSkipped(gd.id, true);
  }
  /** 學生操作 → 更新「做過的事」（只記錄目前關卡的引導；不論在哪一步、有沒有跳過都記錄） */
  function guideObserve(name, data) {
    const gd = guideFor(levelId());
    if (!gd || !GUIDE_ON) return;
    const st = GS[gd.id], f = st.facts;
    if (name === "programChange") {
      if (hasMove()) f.moveAdded = true;
      f.progMax = Math.max(f.progMax, (data && data.items) || 0);
      if (f.runs > 0 && data && data.items > 0) f.editAfterRun = true;
      if (st.restoredSpec !== null && progSpec() !== st.restoredSpec) f.modified = true;
      const ol = typeof openLoop !== "undefined" ? openLoop : null;   // 正在編輯的迴圈（只讀）
      if (ol && (ol.body || []).filter(b => MOVES.includes(typeOf(b))).length >= 1) f.loopFilled = true;
    } else if (name === "undo") {
      // 「成功復原程式」：把清空的程式拿回來（RUN 之後程式會清空）
      if (data.before === 0 && data.after > 0 && f.runs > 0) { f.undoAfterRun = true; st.restoredSpec = progSpec(); }
    } else if (name === "loopOpen") f.loopOpened = true;
    else if (name === "loopClose") { if ((data.size || 0) >= 1) f.loopClosed = true; }   // RC3-B：單一內部指令的迴圈也合法，教學不能卡在這一步
    else if (name === "runStart") {
      // 這次 RUN 用的是「改過的程式」嗎？在 RUN 開始時就決定（RUN 結束會清空程式，不能算成修改）
      st.runAfterModify = f.modified; st.restoredSpec = null;
    } else if (name === "runEnd") {
      f.runs++;
      f.lastRunIssue = !!data.fatal || (data.statuses || []).some(x => x !== "ok");
      if (st.runAfterModify) f.reRun = true;
      st.runAfterModify = false;
      const loops = data.loops || [];   // 引擎在這次 RUN 中對每個迴圈的判定（只讀）
      if (loops.length) {
        const valid = loops.some(l => l.valid);
        f.loopRuns++;
        f.lastLoop = { valid, fatal: loops.some(l => l.result === "fatal"), notValid: (loops.find(l => !l.valid && l.notValid) || {}).notValid || null };
        if (f.firstLoopValid === null) f.firstLoopValid = valid;
        if (valid) f.loopValid = true;
      }
    } else if (name === "pickupOk") f.pickupOk = true;
    else if (name === "unloadOk") f.unloadOk = true;
  }

  function onAct(act) {
    if (!current) return;
    const gref = current.guide, gd = gref ? GUIDES.find(x => x.id === gref.id) : null, gi = gref ? gref.index : null;
    if (current.review && gd) {
      if (act === "prev") return showGuideReview(gd, Math.max(0, gi - 1));
      if (act === "next") return showGuideReview(gd, Math.min(gd.steps.length - 1, gi + 1));
      return dismiss("review-" + act);
    }
    if (gd) {
      const st = GS[gd.id], main = gi < gd.mainEnd;
      if (act === "skip" || (act === "x" && main)) { skipGuide(gd, act); return dismiss("guide-skip"); }
      if (act === "ok" && main && st.status === "active" && st.step === gi) { st.completed.push(gi + 1); st.step = gi + 1; autoAdvance(gd); }
      if (!main && act === "ok" && !st.completed.includes(gi + 1)) st.completed.push(gi + 1);   // 之後的步驟：按了「知道了」＝完成
      if (!main && act !== "ok" && !st.dismissed.includes(gi + 1)) st.dismissed.push(gi + 1);   // 按 ✕／Esc：關閉（不算完成，也不再出現）
      return dismiss("guide-" + act);
    }
    dismiss(act);
  }

  // ===== 4.5B-3：Level 1 的情境提示（第一次真正需要時才出現；看過就不再自動出現） =====
  const g11Active = () => GS[GUIDE11.id].status === "active";
  const predCardOpen = () => { const c = $("pred-card"); if (!visible(c)) return false; try { const p = currentPrediction(); return !!(p && p.answer == null); } catch (e) { return false; } };
  const hasLoopEditor = () => !!(typeof LEVEL === "object" && LEVEL && LEVEL.editor && LEVEL.editor.loop);
  if (TIPS_ON) TUTORIALS.push(
    { id: "tip-pred-first", builtin: true, levels: LV1, on: "predShown", anchor: "#pred-card", title: "小預測",
      // 1-1：九步主教學結束或跳過後才出現；排隊時題目已經不在就作廢（下次出題再出現）
      // 4.5B-8：同一次回合結束已經有教學卡（引導流程要出現的步驟、排隊或顯示中的提示）時不追加，延到下一次出題；沒顯示就不算看過
      when: () => !g11Active() && !guideCardNow() && !anyPending(), valid: predCardOpen,
      text: "RUN 之前先猜一猜結果。<b>猜錯不扣分</b>，也可以按「略過」。RUN 之後會告訴你實際結果。" },
    { id: "tip-pred-result", builtin: true, levels: LV1, on: "predResult", anchor: "#pred-card", title: "預測和結果",
      when: d => d.status === "answered" && !g11Active(), valid: () => visible($("pred-card")),
      ok: d => d && d.match === true ? "繼續任務" : d && d.match === false ? "再想想" : "繼續探索",
      text: "和你想的一樣嗎？如果不一樣，找找看是<b>哪一步</b>和你想的不同。" },
    { id: "tip-pred-program", builtin: true, levels: ["1-2"], on: "predShown", anchor: "#pred-card", title: "跟程式有關的預測",
      when: () => mem.seen.has("tip-pred-first"), valid: predCardOpen,
      text: "這一關的預測題，會在程式裡有「<b>卸載</b>」時出現。先看看自己的程式，再作答。" },
    // RC3.2-A2／B3：「復原」在學生真的編輯過、按鈕可以用的時候才介紹（不在 RUN 剛結束、按鈕停用時指向它）
    //   觸發時機：學生第一次「修改」程式（刪除、往前／往後、清除全部）——正在改程式、復原也能按的時候；只是加入指令不會出現
    { id: "tip-undo", builtin: true, levels: LV1, on: "programEdit", anchor: "#pt-undo", title: "改錯了也沒關係",
      when: () => !g11Active() && !anyPending(), valid: () => { const b = $("pt-undo"); return !!b && !b.disabled && !running; },
      text: "如果改錯了，按「<b>↶ 復原</b>」可以退回上一步編輯。只改程式，<b>小船、貨艙不會改變</b>。" },
    { id: "tip-limit", builtin: true, levels: LV1, on: "limitHit", anchor: "#prog-count", title: "每回合最多 5 個單位",
      when: () => !g11Active(),
      text: () => "「5 個單位」算的是<b>放進程式的指令</b>，不是 RUN 時走了幾步。可以先 RUN，或刪掉一個指令再加入。"
        + (hasLoopEditor() ? "<br>整個迴圈只算 1 個單位（裡面最多 5 個指令，不另外計算）；迴圈會做兩輪。" : "") },
  );

  // ===== 4.5B-4：Level 2 的情境提示（洋流預報、礁石規則、等待一回合、思考提示） =====
  // 只讀引擎的結構化狀態，不比對中文文字：
  //   state.reefHits          ：程式步驟撞到礁石（引擎 move 事件 code "REEF"）才會增加
  //   state.currentReefBlocks ：回合結束時洋流把小船推向礁石、被擋住（環境造成）才會增加
  const l2 = { runs: 0, waited: false, reef0: 0, cur0: 0, stepReef: false, envReef: false, acted: false, ev: null, deferOpen: null };
  const readState = k => { try { return (typeof state === "object" && state && state[k]) || 0; } catch (e) { return 0; } };
  function l2Observe(name, data) {
    const lv = levelId();
    l2.ev = name;
    if (name === "levelEnter" || name === "levelRestart") l2.acted = false;
    if (name === "levelEnter" && l2.deferOpen !== lv) l2.deferOpen = null;
    if (!LV2.includes(lv)) return;
    if (name === "programChange" && (data.items || 0) > 0) l2.acted = true;
    else if (name === "runStart") { l2.acted = true; l2.reef0 = readState("reefHits"); l2.cur0 = readState("currentReefBlocks"); }
    else if (name === "runEnd") {
      l2.runs++;
      l2.stepReef = readState("reefHits") > l2.reef0;          // 這次 RUN 有指令撞礁（程式步驟條件不成立）
      l2.envReef = readState("currentReefBlocks") > l2.cur0;   // 這次回合結束時洋流把小船推向礁石（環境阻擋）
    } else if (name === "waitEnd") { l2.acted = true; l2.waited = true; }
  }
  // RC3.1-C11：提示裡的洋流方向一律從關卡設定與目前回合算出來（和畫面上的預報一致）
  const l2ForecastNow = () => {
    try {
      const n = (typeof playingTurn === "function" ? playingTurn() : readState("turns") + 1), a = currentForTurn(n), b = currentForTurn(n + 1);
      return a && b ? `<br>現在：本回合 <b>${a.label}</b>，下一回合 <b>${b.label}</b>。` : "";
    } catch (e) { return ""; }
  };
  const introOf = id => { try { return LEVELS[id].intro[0]; } catch (e) { return { title: "", text: "" }; } };
  const pendingId = id => (current && current.def.id === id) || (suspended && suspended.def.id === id) || queue.some(q => q.def.id === id);
  // 4.5B-4 最終驗收：直接跳到 2-2～2-4、還沒看過「洋流預報」時，進入只出現「洋流預報」；
  // 本關開場延到學生在本關第一次 RUN 或等待結束時才出現，不在關掉第一張後立刻接著打斷操作。
  const OPEN_BY_LV = { "2-2": "tip-l2-2open", "2-3": "tip-l2-3open", "2-4": "tip-l2-think" };
  const openPending = () => Object.values(OPEN_BY_LV).some(pendingId);
  const reefFirstNow = () => l2.stepReef && !mem.seen.has("tip-l2-reef");   // 這次回合結束要先說明指令撞礁
  function openingWhen() {
    const lv = levelId();
    if (l2.ev === "levelEnter") {
      if (pendingId("tip-l2-open")) { l2.deferOpen = lv; return false; }   // 這次進入先看「洋流預報」，本關開場延後
      return true;
    }
    return l2.deferOpen === lv && !reefFirstNow();   // 延後的開場：本關第一次 RUN／等待結束（同一次有撞礁說明時再往後）
  }
  if (TIPS_ON) TUTORIALS.push(
    { id: "tip-l2-open", builtin: true, levels: LV2, on: "levelEnter", anchor: ".current-banner", title: introOf("2-1").title || "洋流預報",
      text: () => areaLine(2) + introOf("2-1").text },
    { id: "tip-l2-2open", builtin: true, levels: ["2-2"], on: ["levelEnter", "runEnd", "waitEnd"], anchor: ".mapcard", title: introOf("2-2").title,
      when: openingWhen,
      // 已經在指令撞礁時看過「礁石的規則不一樣了」：只講洋流把小船推向礁石的情況，避免重複
      text: () => mem.seen.has("tip-l2-reef") ? "回合結束時，洋流把小船推向礁石，小船也會被擋住、留在原地。" : introOf("2-2").text },
    { id: "tip-l2-3open", builtin: true, levels: ["2-3"], on: ["levelEnter", "runEnd", "waitEnd"], anchor: ".current-banner", title: introOf("2-3").title,
      when: openingWhen, text: () => introOf("2-3").text + l2ForecastNow() },
    { id: "tip-l2-think", builtin: true, levels: ["2-4"], on: ["levelEnter", "runEnd", "waitEnd"], anchor: "#rules-fold > summary", title: "思考提示",
      when: openingWhen, valid: () => visible($("rules-fold")),
      text: "想不出來的時候，可以打開「<b>本關小提醒</b>」，裡面有思考提示。一次只看一層，先自己想想，再看下一層。" },
    // 第一次「程式步驟」撞礁（不是洋流造成的阻擋）：RUN 結束後才說明（暫停時已有完整說明，不插話）
    { id: "tip-l2-reef", builtin: true, levels: LV2, on: "runEnd", anchor: "#hint", inlineAfter: "#hint", title: "礁石的規則不一樣了", ok: "我來試試",
      when: () => l2.stepReef,
      text: "和 Level 1 不一樣：在這裡撞到礁石，RUN <b>不會停止</b>。想一想：小船停在原格之後，後面的指令還會帶它到你想去的地方嗎？" },
    // 第一次 RUN 結束：比較預報與結果（同一次 RUN 先出現撞礁說明時，延到下一次 RUN）
    { id: "tip-l2-look", builtin: true, levels: LV2, on: "runEnd", anchor: "#hint", inlineAfter: "#hint", title: "預報與結果", ok: "繼續探索",
      when: () => !reefFirstNow() && !pendingId("tip-l2-reef") && !openPending(),
      text: "回想剛才的「本回合」洋流方向。小船和海廢都往那個方向移動了嗎？如果沒有，可能被什麼擋住了？結果欄可以往下捲，看完整說明。" },
    // Level 2 第二次（以後）RUN 結束、還沒用過等待：介紹等待一回合（不和其他 RUN 後的說明連續出現）
    { id: "tip-l2-wait", builtin: true, levels: LV2, on: "runEnd", anchor: "#btn-wait", title: "等待一回合",
      when: () => l2.runs >= 2 && !l2.waited && mem.seen.has("tip-l2-look") && !pendingId("tip-l2-look") && !pendingId("tip-l2-reef")
        && !reefFirstNow() && !openPending() && !errWanted(),   // 4.5B-7：這次 RUN 有錯誤要引導時，等待的介紹延到之後
      valid: () => !l2.waited,
      text: "不想移動時，可以按「<b>等待一回合</b>」。程式會保留、不執行，只有洋流推動一次，也算 1 回合。" },
    { id: "tip-l2-wait2", builtin: true, levels: LV2, on: "waitEnd", anchor: "#hint", inlineAfter: "#hint", title: "等待之後", ok: "繼續探索",
      when: () => !openPending(),
      text: "看看等待後，小船和海廢的位置有什麼變化。和直接出發相比，等待有幫助嗎？別忘了，等待也會用掉一回合。" },
  );

  // ===== 4.5B-5B：Level 3 的情境提示（共通規則、第一次預判、霧、纏繞與解纏） =====
  // 只讀引擎既有的事件與狀態：predShown／predResult、envEvent.entangles、untangleOk、state.bottles（.entangled）、
  // state.untangles、displayEnvironment()（和畫面上的預報、霧一致）；不重新模擬、不改預判鎖與完成條件。
  // Stage 4.5C-2：小船也會被洋流與風推動（取代 4.5B-5A「小船不會再被洋流或風推動」）
  const L3_COMMON = "回合結束時，<b>小船和海廢</b>會先受到<b>洋流</b>影響，再受到<b>風</b>影響。風越強，移動的格數越多。<br>小船遇到障礙物會停住，漂移不會改變船頭方向。<br>小心！自己的指令撞到礁石或開出地圖，RUN 會<b>立刻停止</b>。";
  const L3_COMMON_KEY = "l3-common";   // 看過共通規則（不論是在哪一張開場卡裡看到的）
  const commonSeen = () => mem.seen.has(L3_COMMON_KEY);
  const markCommon = () => mem.seen.add(L3_COMMON_KEY);
  const l3 = { ev: null, lastMiss: false, tangleEver: false, ent0: [], freed: new Set(), untangles0: 0, allow: null, withCommon: {} };
  const predUnanswered = () => { try { const p = currentPrediction(); return !!(p && p.answer == null); } catch (e) { return false; } };
  const bottlesNow = () => { try { return (state && state.bottles) || []; } catch (e) { return []; } };
  const entangledIds = () => bottlesNow().filter(w => w.entangled).map(w => w.id);
  const fogNow = () => { try { return !!displayEnvironment().fog; } catch (e) { return false; } };
  const hasUntangle = () => !!(typeof LEVEL === "object" && LEVEL && LEVEL.untangleTool);
  // 解纏過、而且還在地圖上的塑膠袋（已經被拾取的不算）。回合結束時它可能又被推回礁石纏住，提示仍然適用
  const freedOnMap = () => bottlesNow().filter(w => l3.freed.has(w.id)).map(w => w.id);
  const L3_UNTANGLED_AGAIN = "剛才解開的塑膠袋，又被洋流和風推回礁石<b>纏住</b>了。想一想：怎麼安排指令，才能順利把它帶走？";
  const L3_UNTANGLED_MOVED = "剛才解開的塑膠袋，又受到洋流和風的影響了。想一想：怎麼安排指令，才能順利把它帶走？";
  // 地圖上「剛才解開過」的塑膠袋全部又被纏住
  const freedRetangled = () => { const ids = new Set(freedOnMap()); const ws = bottlesNow().filter(w => ids.has(w.id)); return ws.length > 0 && ws.every(w => w.entangled); };
  function l3Reset() { Object.assign(l3, { lastMiss: false, tangleEver: false, ent0: [], freed: new Set(), untangles0: 0, allow: null }); }
  // 同一次回合結束最多一張：依「現在還適用、而且最快過時」挑一張
  //   霧（只在這個霧天有效）> 預判答錯（只對這一題有效）> 纏繞（纏住期間都有效）> 解纏後（塑膠袋還在地圖上時有效）
  function l3Pick() {
    const cand = [
      ["tip-l3-fog", fogNow()],
      ["tip-l3-pjmiss", l3.lastMiss],
      ["tip-l3-tangle", hasUntangle() && l3.tangleEver && entangledIds().length > 0 && readState("untangles") === 0
        && !(TIPS_ON && info.entangle && !fogNow() && !mem.seen.has("info-entangle") && !l3.pickTangled)],   // 學生已經試著拾取纏住的袋子 → 直接說明怎麼解纏（最需要的時候）   // 已經會解纏就不再教；RC3-C：「海廢被困住了！」情報還沒出現前先等
      ["tip-l3-untangled", hasUntangle() && freedOnMap().length > 0],
    ];
    const hit = cand.find(([id, ok]) => ok && !mem.seen.has(id));
    return hit ? hit[0] : null;
  }
  function l3Observe(name, data) {
    l3.ev = name;
    if (name === "levelEnter" || name === "levelRestart") { l3Reset(); return; }
    if (!LV3.includes(levelId())) return;
    if (name === "stepIssue" && data.code === "PICKUP_ENTANGLED") l3.pickTangled = true;
    if (name === "runStart") { l3.pickTangled = false; l3.lastMiss = false; l3.ent0 = entangledIds(); l3.untangles0 = readState("untangles"); }
    else if (name === "predResult") l3.lastMiss = data.status === "answered" && data.match === false;   // 略過、沒作答都不算答錯
    else if (name === "envEvent" && (data.entangles || 0) > 0) l3.tangleEver = true;                   // 只看纏繞；拆分（splits）本身不算
    else if (name === "untangleOk") {
      // 解纏那一步剛完成：比較解纏前後，記下被解開的塑膠袋（之後是否還在地圖上，顯示前再確認）
      const now = new Set(entangledIds());
      l3.ent0.forEach(id => { if (!now.has(id)) l3.freed.add(id); });
      l3.ent0 = [...now];
    }
    if (name === "runEnd" || name === "waitEnd" || name === "infoClosed") {
      if (name === "waitEnd") l3.lastMiss = false;
      // 4.5B-7：RUN 因重大錯誤提前停止時，預判結果已經說明「提前停止」；不再接著問洋流和風，改由錯誤後的思考引導處理
      if (name === "runEnd" && data.fatal) l3.lastMiss = false;
      l3.allow = l3Pick();
    } else l3.allow = null;
  }
  // 還有「仍然有效」的卡在顯示、被收起或排隊（被收起但已過時的卡不算，flush 時會被丟掉）
  const anyPending = () => [current, suspended, ...queue].some(x => x && stillValid(x.def));
  const l3Allow = id => () => (l3.ev === "runEnd" || l3.ev === "waitEnd" || l3.ev === "infoClosed") && l3.allow === id && !anyPending();
  // 開場：第一次進入 Level 3 任何一關都會看到共通規則（同一張卡）；已經看過就不重複
  if (TIPS_ON) TUTORIALS.push(
    // 3-1（以及還沒看過共通規則就直接進入 3-3）：只有共通規則
    { id: "tip-l3-rules", builtin: true, levels: ["3-1", "3-3"], on: "levelEnter", anchor: ".current-banner", title: "Level 3 的新環境",
      when: () => !commonSeen() && !pendingId("tip-l3-rules"), onShow: markCommon, text: areaLine(3) + L3_COMMON },
    // 3-2、3-4、3-5：本關原開場；還沒看過共通規則時，同一張卡先放共通規則
    // 要不要放共通規則：排進佇列時就決定（顯示後被 RUN 收起、再恢復時內容不變）
    ...["3-2", "3-4", "3-5"].map(lv => { const id = `tip-l3-open-${lv}`; return { id, builtin: true, levels: [lv], on: "levelEnter", anchor: ".current-banner", title: introOf(lv).title,
      when: () => { if (pendingId(id)) return false; l3.withCommon[id] = !commonSeen(); return true; }, onShow: markCommon,
      text: () => (l3.withCommon[id] ? areaLine(3) + L3_COMMON + "<br>" : "") + introOf(lv).text }; }),
    // 第一次預判：開場卡不在、而且學生之後又動了程式（或出現新的有效題目）才出現；不作答、不解鎖
    { id: "tip-l3-pj", builtin: true, levels: LV3, on: ["predShown", "programChange"], anchor: "#pred-card", title: "預判要分兩段想",
      // 出題事件比預判卡畫出來早：排隊時只看題目資料，顯示前再確認預判卡真的開著、還沒作答
      when: () => predUnanswered() && !anyPending() && !running, valid: () => predCardOpen() && !running,
      text: "預判海廢的位置時，要分成兩段來想：先看<b>洋流</b>，再看<b>風</b>。想好最後的位置，就在地圖上點一格。<br><small>預判是額外挑戰，答錯或略過不影響通關。</small>" },   // Stage 4.5C-1
    { id: "tip-l3-fog", builtin: true, levels: LV3, on: ["runEnd", "waitEnd"], anchor: ".mapcard", title: introOf("3-3").title || "霧來了",
      when: l3Allow("tip-l3-fog"), valid: fogNow,   // 顯示前重新確認：已經放晴就作廢，等下次真的起霧
      text: () => introOf("3-3").text + "<br>想想看：它們上一回合在哪裡？現在可能被推到哪裡？" },
    { id: "tip-l3-pjmiss", builtin: true, levels: LV3, on: ["runEnd", "waitEnd"], anchor: "#hint", inlineAfter: "#hint", title: "和預判不一樣", ok: "再想想",
      when: l3Allow("tip-l3-pjmiss"), valid: () => l3.lastMiss,
      text: "先想想洋流會把海廢推到哪裡，再想想風會讓它移動幾格。你是哪個地方想得不一樣呢？" },
    // RC3-C：順序＝纏繞事件 →「海廢被困住了！」海洋情報 → 解纏說明。情報還沒看過（而且這回合會出現）時先等，情報關掉後（infoClosed）才出現
    { id: "tip-l3-tangle", builtin: true, levels: LV3, on: ["runEnd", "waitEnd", "infoClosed"], anchor: '#btn-cards [data-btn="untangle"]', title: "怎麼解開纏繞",
      when: l3Allow("tip-l3-tangle"), valid: () => entangledIds().length > 0 && readState("untangles") === 0,   // 排隊期間纏繞都解開了就不顯示
      text: "要解開纏住的塑膠袋：讓它在小船的<b>右邊</b>，再用「<b>解纏</b>」（額外挑戰，不解纏也能過關）。<br>解開塑膠袋後，記得在同一回合拾取，否則它可能再次被推向礁石喔！" },
    // 4.5B-5B 最後修正：「解纏之後」依引擎狀態選文案——剛才解開的塑膠袋若又被纏住（w.entangled），就照實說；
    // 還沒纏住才用一般的環境提醒。已經被拾取（不在地圖上）就不顯示。不給指令組合。
    { id: "tip-l3-untangled", builtin: true, levels: LV3, on: ["runEnd", "waitEnd"], anchor: "#hint", inlineAfter: "#hint", title: "解纏之後", ok: "我來試試",
      when: l3Allow("tip-l3-untangled"), valid: () => freedOnMap().length > 0,
      text: () => freedRetangled() ? L3_UNTANGLED_AGAIN : L3_UNTANGLED_MOVED,
      variants: () => [L3_UNTANGLED_AGAIN, L3_UNTANGLED_MOVED] },
  );

  // ===== Stage 5.1：海洋情報（六則，docs/assets-stage5/ocean_info.md）=====
  // 沿用教學提示的佇列：一次一張、RUN 與環境動畫中不出現（之後再恢復）、同一次網頁只自動出現一次（mem.seen）、可以關閉。
  // 只在「實際事件」發生後的回合結束出現；同一次回合結束已有其他提示時讓位，下一次再試（不堆疊）。不計分、不影響通關。
  const info = { plastic: false, cluster: false, wind: false, entangle: false };
  function infoObserve(name, data) {
    if (name === "levelEnter" || name === "levelRestart") Object.assign(info, { cluster: false, wind: false, entangle: false });
    if (name === "envEvent") {
      if (data.clusters > 0) info.cluster = true;
      if (data.phase === "wind") info.wind = true;
      if (data.entangles > 0) info.entangle = true;
    }
    if (name === "runEnd") {
      try { if ((state.cargo || []).some(c => c.kind === "plastic") || ((state.deliveredByKind || {}).plastic > 0)) info.plastic = true; } catch (e) {}
    }
  }
  const INFO_NOTE = "<small class=\"info-model\">遊戲中的格數與移動順序是簡化模型，真實海洋不一定照固定順序或格數移動。</small>";
  // RC3-D：依標題換成高清新圖（assets/rc3/info/）；塑膠袋分類圖保留原圖
  const RC3_INFO = { "02_current": "02_current", "03_convergence": "03_cluster", "04_wind": "04_wind", "05_fog": "05_fog", "06_entangled": "06_entangle" };
  const infoSrc = img => RC3_INFO[img] ? `assets/rc3/info/${RC3_INFO[img]}.webp` : `assets/stage5/info/${img}.webp`;
  const infoText = (img, body, think, note) => `<figure class="info-fig"><img src="${infoSrc(img)}" alt="" loading="lazy" onerror="this.parentNode.remove()"></figure>`
    + `<p>${body}</p><p class="info-think">🧭 <b>船長想一想：</b>${think}</p>${note || ""}`;
  const infoReady = () => !anyPending() && !isRunning() && !(typeof errWanted === "function" && errWanted());
  const INFO_CARDS = [
    { id: "info-plastic", title: "塑膠袋都能回收嗎？", levels: ALL_LV_INFO(), when: () => info.plastic && infoReady(),
      text: infoText("01_plastic_bags", "乾淨的單一材質塑膠袋可以回收，但沾有油污或食物殘渣的塑膠袋，通常需要當作一般垃圾處理。<br><small>實際分類請依所在地的規定。</small>", "在遊戲中，這個海廢要送到哪個區？") },
    { id: "info-current", title: "海廢也會旅行！", levels: LV2, when: () => infoReady(),
      text: infoText("02_current", "洋流就像海洋中的輸送帶，可能把漂浮的垃圾帶到很遠的地方。", "要追著海廢跑，還是先到它可能經過的位置？", INFO_NOTE) },
    { id: "info-convergence", title: "海廢集合了！", levels: ALL_LV_INFO(), when: () => info.cluster && !fogNow() && infoReady(),   // 起霧時不出現，避免透露看不見的海廢
      text: infoText("03_convergence", "當海水流動並匯聚時，漂浮的垃圾可能集中在同一片海域。<br><small>圖中的漩渦只是示意：不是所有洋流都會把垃圾吸進去。</small>", "如果海廢集中在一起，要怎麼規劃路線？", INFO_NOTE) },
    { id: "info-wind", title: "風也會推動海廢！", levels: LV3, when: () => info.wind && infoReady(),
      text: infoText("04_wind", "海上的漂浮物除了受到洋流影響，也可能因為風吹而改變移動方向與速度。", "你能利用風向預報先做好準備嗎？", INFO_NOTE) },
    { id: "info-fog", title: "看不見，不代表消失！", levels: LV3, when: () => fogNow() && infoReady(), valid: fogNow,
      text: infoText("05_fog", "海上起霧時，能看見的範圍會縮小，但物體仍然存在，也可能繼續移動。", "看不清楚時，你可以利用哪些線索？") },
    { id: "info-entangle", title: "海廢被困住了！", levels: LV3, when: () => info.entangle && !fogNow() && infoReady(),
      text: infoText("06_entangled", "塑膠袋、廢棄漁網等海廢可能卡在礁石上，讓清理工作變得更加困難。<br><small>圖中是一般海廢和漁網被困住的樣子；在這個遊戲裡，只有塑膠袋會纏在礁石上。</small>", "應該先解纏還是先拾取？") },
  ];
  function ALL_LV_INFO() { return LV1.concat(LV2, LV3); }

  // ===== 4.5B-7：錯誤後的思考引導（一層引導問句，不做三層） =====
  // 只讀 script.js 的 stepIssue 事件：移動用引擎既有的 REEF／OUT／WASTE，拾取／卸載／解纏用引擎回傳的 code（不比對中文）。
  // 一般錯誤提示（#hint）說明「發生什麼事」；這裡只問一個問題，讓學生自己想原因。不替學生改程式、不給路線、不強制作答。
  //   ・一次 RUN 只看「最先出問題的那一步」；RUN 結束後才出現（執行中、暫停中不插話）
  //   ・同一類錯誤只自動出現一次（mem.seen）；之後可從教學回顧再看
  //   ・同一次回合結束，已經有其他提示（專屬機制提示、預測結果、引導流程）時讓位，一次最多一張
  //   ・下一次 RUN、等待、重新開始、切換關卡時作廢
  const ALL_LV = LV1.concat(LV2, LV3);
  const ERR_GUIDES = [
    // 撞礁：Level 1、3 是重大錯誤（RUN 停止）。Level 2 撞礁不會停止，由「礁石的規則不一樣了」（tip-l2-reef）負責
    { id: "tip-err-reef", codes: ["REEF"], fatalOnly: true, levels: LV1.concat(LV3), title: "撞到礁石了",
      text: "看看小船停在哪裡。是<b>哪一個指令</b>讓小船遇到礁石？" },
    { id: "tip-err-out", codes: ["OUT"], levels: ALL_LV, title: "地圖的邊界",
      text: "小船原本在哪一格、船頭朝哪裡？執行這個指令後，會不會<b>超出地圖</b>呢？" },
    { id: "tip-err-waste", codes: ["WASTE"], levels: ALL_LV, title: "海廢擋住了路",
      text: "海廢擋住了小船的路。想一想：你是想把它<b>撿起來</b>，還是想<b>繞過</b>它？" },
    { id: "tip-err-pick-none", codes: ["PICKUP_NONE"], levels: ALL_LV, title: "沒有撿到",
      text: "看看小船現在的方向，想拾取的海廢在小船的<b>哪一側</b>？" },
    { id: "tip-err-pick-full", codes: ["PICKUP_FULL", "PICKUP_NO_SPACE"], levels: ALL_LV, title: "貨艙放不下",
      text: "看看貨艙：現在還剩<b>幾格空位</b>？右邊這一格有幾個海廢要放進去？" },
    // 被纏住還拾取：還沒看過「怎麼解開纏繞」時，由那張專屬提示優先（同一次回合結束只會出現一張）
    { id: "tip-err-pick-tangled", codes: ["PICKUP_ENTANGLED"], levels: LV3, title: "被纏住的塑膠袋",
      text: "這個塑膠袋還纏在礁石上。拾取之前，還少了<b>哪一個步驟</b>？" },
    { id: "tip-err-unload-zone", codes: ["UNLOAD_NOT_ZONE"], levels: ALL_LV, title: "沒有卸下",
      text: "看看小船右邊的那一格，是<b>處理區</b>嗎？卸載時，處理區要在小船的哪一側？" },
    { id: "tip-err-unload-kind", codes: ["UNLOAD_WRONG_KIND"], levels: ALL_LV, title: "這裡收不收？",
      text: "看看小船右邊的處理區，再確認：貨艙裡的海廢<b>適不適合</b>送到這裡？" },
    { id: "tip-err-unload-empty", codes: ["UNLOAD_EMPTY"], levels: ALL_LV, title: "貨艙是空的",
      text: "貨艙裡現在有東西嗎？卸載之前，要先完成<b>哪一件事</b>？" },
    { id: "tip-err-untangle-none", codes: ["UNTANGLE_NONE"], levels: LV3, title: "沒有解開",
      text: "先確認被纏住的塑膠袋，是不是在小船<b>右側的黃色虛線作業格</b>裡。看看小船的方向和塑膠袋的位置，這次解纏的條件都符合了嗎？" },
    { id: "tip-err-untangle-free", codes: ["UNTANGLE_NOT_TANGLED"], levels: LV3, title: "需要解纏嗎？",
      text: "右邊這一格的海廢有被纏住嗎？只有<b>纏在礁石上</b>的塑膠袋，才需要「解纏」。" },
  ];
  const err = { first: null, issue: null };
  function errReset() { err.first = null; err.issue = null; }
  function errObserve(name, data) {
    if (name === "runStart" || name === "waitEnd" || name === "levelEnter" || name === "levelRestart") errReset();
    if (name === "stepIssue" && !err.first) err.first = { code: data.code || null, fatal: !!data.fatal, step: data.step || null };   // 只記最先出問題的那一步
    if (name === "runEnd") { err.issue = data.completed ? null : err.first; err.first = null; }   // 完成關卡的那次 RUN 不再追問
  }
  const errGuideFor = issue => (issue && ERR_GUIDES.find(gd => gd.codes.includes(issue.code) && (!gd.fatalOnly || issue.fatal) && gd.levels.includes(levelId()))) || null;
  // 這次回合結束「想要」出現的錯誤引導（還沒看過、沒有引導流程要接著出現）
  // 只讀：本關的引導流程（1-1 九步、1-4 迴圈）還在進行、或有之後的步驟要出現（不能呼叫 guideWant()：它會推進步驟）
  function guideBusy() {
    const gd = guideFor(levelId());
    if (!gd || !GUIDE_ON || !mem.enabled) return false;
    const st = GS[gd.id];
    if (st.status === "active") return true;
    if (st.status === "done" || st.status === "skipped") {
      for (let i = gd.mainEnd; i < gd.steps.length; i++) {
        const sp = gd.steps[i];
        if (st.completed.includes(i + 1) || st.dismissed.includes(i + 1)) continue;
        if (sp.skipIf && sp.skipIf(st.facts)) continue;
        return !!sp.when(st.facts);
      }
    }
    return false;
  }
  const guideCardNow = () => guideBusy() || !!(current && current.guide && !current.review);
  function errWanted() { const gd = errGuideFor(err.issue); return gd && !mem.seen.has(gd.id) && !guideCardNow() ? gd : null; }
  if (TIPS_ON) TUTORIALS.push(...ERR_GUIDES.map(gd => ({
    id: gd.id, builtin: true, reviewSeenOnly: true, levels: gd.levels, on: "runEnd", anchor: "#hint", inlineAfter: "#hint", title: gd.title, text: gd.text, ok: "我來試試",
    // 同一次回合結束已有其他提示（排在前面的專屬提示、預測結果、開場等）就讓位
    when: () => { const w = errWanted(); return !!w && w.id === gd.id && !anyPending(); },
    // 顯示前、被收起後恢復前都再確認：仍是這次 RUN 的同一類錯誤（下一次 RUN、等待、重新開始、切換關卡後就作廢）
    valid: () => errGuideFor(err.issue) === gd && !isRunning(),
  })));
  // Stage 5.1：海洋情報排在所有教學提示之後：同一次回合結束已有其他提示（含錯誤引導）時讓位
  // 錯誤引導想出現時（errWanted），海洋情報也讓位
  if (TIPS_ON) TUTORIALS.push(...INFO_CARDS.map(c => Object.assign({ errYield: true, builtin: true, info: true, reviewSeenOnly: true, on: ["runEnd", "waitEnd"], anchor: "#hint", tag: "🌊 海洋情報", ok: "繼續探索" }, c)));

  // ----- 排隊與顯示時機 -----
  function flushSoon() { setTimeout(flush, 0); }
  function pending() { return queue.length > 0 || !!suspended || guideWant() >= 0; }
  function flush() {
    if (!ACTIVE || !card) return;
    const why = blocked();
    if (current && !card.hidden) {
      if (why) {
        // RUN、暫停、視窗、選單出現：先收起。情境提示之後原樣再顯示；九步教學之後依進度重新決定；回顧直接結束
        if (!current.review && !current.guide) suspended = current;   // 含原本的 data
        current = null; hide();
      } else if (current.guide && !current.review) {
        const w = guideWant(), gd = guideFor(levelId());
        if (gd && gd.id === current.guide.id && w === current.guide.index) { if (place()) gentleScroll(anchorEl(current.def)); return; }
        current = null; hide();
      } else { place(); return; }
    }
    if (why) { if (pending()) ensurePoll(); return; }
    const w = guideWant();
    if (w >= 0) { showGuide(guideFor(levelId()), w); return; }   // 引導流程優先於其他提示
    const lv = levelId();
    if (suspended) { const s = suspended; suspended = null; if (s.level === lv && stillValid(s.def)) { show({ def: s.def, level: s.level, data: s.data }, { resume: true }); return; } }
    queue = queue.filter(q => q.level === lv);
    let next = queue.shift();
    // 排隊時情況已經改變（例如預測題已經不在畫面上）：這次作廢，不記為看過，下次需要時再出現
    // 事件可能比畫面更新早一點發出（例如預測卡還沒畫出來）：第一次不成立先等下一輪，第二次仍不成立才作廢
    while (next && !stillValid(next.def)) {
      if (!next.retried) { next.retried = true; queue.unshift(next); setTimeout(flush, 50); return; }
      log("drop", next.def.id, "invalid"); next = queue.shift();
    }
    if (next) show(next);
    if (queue.length) ensurePoll(); else stopPoll();
  }
  function stillValid(def) { try { return def.valid ? !!def.valid() : true; } catch (e) { return false; } }
  function ensurePoll() { if (!pollTimer) pollTimer = setInterval(() => { if (!pending() && !(current && blocked())) stopPoll(); flush(); }, 300); }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function matches(def, ev, data) {
    if (![].concat(def.on).includes(ev)) return false;   // 4.5B-4：on 可以是一個或多個事件
    const lv = levelId();
    if (def.levels && def.levels !== "*" && !def.levels.includes(lv)) return false;
    try { return def.when ? !!def.when(data || {}) : true; } catch (e) { return false; }
  }
  function enqueue(def, data, ev) {
    const lv = levelId();
    if (mem.seen.has(def.id)) return false;
    if (current && current.def.id === def.id) return false;
    if (suspended && suspended.def.id === def.id) return false;
    if (queue.some(q => q.def.id === def.id)) return false;   // 連續或重複觸發只排一次
    queue.push({ def, level: lv, data });
    log("queue", def.id, ev);
    return true;
  }

  // ----- RC2-C：重新開始時重播本關教學 -----
  let restartReplay = null;
  function replayLevelTutorial(lv) {
    const g = guideFor(lv);
    // 同一個狀態物件就地重設（其他地方保留了參照，例如 1-1 的 g）；學生按過「跳過教學」就尊重，不再自動重播（仍可從教學回顧重看）
    if (g && GS[g.id].status !== "skipped") Object.assign(GS[g.id], newState());
    for (const def of TUTORIALS) if (def.levels && def.levels.length === 1 && def.levels[0] === lv && /open|rules/.test(def.id)) mem.seen.delete(def.id);
    log("replay", lv);
    emit("levelEnter", { id: lv, via: "restart" });
  }
  // ----- 事件入口 -----
  const LOG_MAX = 300;
  const eventLog = [];
  function log(kind, a, b) { eventLog.push({ t: Math.round(performance.now()), kind, a, b }); if (eventLog.length > LOG_MAX) eventLog.shift(); }
  function emit(name, data) {
    if (!ACTIVE) return;
    data = data || {};
    try {
      log("event", name, data.id);
      // 生命週期：重新開始本關、切換關卡 → 清除不適用的佇列（看過的紀錄、九步教學進度保留）
      if (name === "levelRestart") {
        queue = []; suspended = null; if (current && !current.review) { current = null; hide(); }
        // RC2-C：單純「重新開始本關」（不是切換關卡）→ 重新提供本關的主要操作教學（本關的引導流程與本關開場卡）。
        //   其他關卡與跨關卡的提示、海洋情報不重播。切換關卡時 script.js 會接著送 levelEnter，這裡就不處理。
        const lvR = levelId(); restartReplay = lvR;
        setTimeout(() => { if (restartReplay !== lvR) return; restartReplay = null; replayLevelTutorial(lvR); }, 0);
      }
      if (name === "levelEnter") restartReplay = null;
      if (name === "levelEnter") {
        const lv = levelId();
        queue = queue.filter(q => q.level === lv);
        if (suspended && suspended.level !== lv) suspended = null;
        if (current && current.level !== lv) { current = null; hide(); }
        startGuide(guideFor(lv), "levelEnter");
      }
      guideObserve(name, data);
      l2Observe(name, data);
      l3Observe(name, data);
      infoObserve(name, data);
      errObserve(name, data);
      // 4.5B-7：新的 RUN、等待一回合開始處理時，正在顯示的上一回合錯誤引導直接收起，不帶到新的結果（其他提示照原本的收起／恢復規則）
      if ((name === "runStart" || name === "waitEnd") && current && !current.review && ERR_GUIDES.some(gd => gd.id === current.def.id)) { log("drop", current.def.id, "stale"); current = null; hide(); }
      // 4.5B-5B：學生作答或略過後，「預判要分兩段想」已經不適用 → 收起（它已經顯示過，看過的紀錄不變）
      if (name === "predAnswered" && current && !current.review && current.def.id === "tip-l3-pj") dismiss("answered");
      if (mem.enabled) for (const def of TUTORIALS) if (matches(def, name, data)) enqueue(def, data, name);
      flush();
    } catch (e) { if (TEST) console.error("[tutorial]", e); }
  }

  // ----- 教學回顧 -----
  function reviewItems() {
    const lv = levelId();
    // 4.5B-7：錯誤後的思考引導只在出現過之後列入（避免清單充滿「還沒出現過」的錯誤種類）
    const here = TUTORIALS.filter(d => (d.levels === "*" || !d.levels || d.levels.includes(lv)) && (!d.reviewSeenOnly || mem.seen.has(d.id)));
    const learned = TUTORIALS.filter(d => !here.includes(d) && mem.seen.has(d.id));
    return { here, learned };
  }
  function renderReview() {
    const { here, learned } = reviewItems();
    const li = d => `<li><button type="button" class="tut-item" data-tut="${d.id}">${d.title}${mem.seen.has(d.id) ? "" : " <small>（還沒出現過）</small>"}</button></li>`;
    const gli = gd => `<li><button type="button" class="tut-item" data-tut="${gd.id}">${gd.title} <small>${gd.reviewSub}</small></button></li>`;
    // 引導流程各一個入口（不直接列出每一步）：1-1 基本操作一定有；迴圈教學在有迴圈的關卡（1-4、1-5、Level 3），或已經看過時出現
    const loopGuide = hasLoopEditor() || [...mem.seen].some(x => x.startsWith(GUIDE14.id + ":")) ? gli(GUIDE14) : "";
    $("tut-review-list").innerHTML = gli(GUIDE11) + loopGuide
      + `<li><button type="button" class="tut-item" data-tut="__tour">畫面導覽 <small>和「操作說明」相同</small></button></li>`
      + (here.length ? `<li class="tut-h">本關的提示</li>${here.map(li).join("")}` : `<li class="tut-empty">本關目前沒有其他提示。</li>`)
      + (learned.length ? `<li class="tut-h">已學過的功能</li>${learned.map(li).join("")}` : "");
  }
  function openReview() {
    if (isRunning()) return;
    if (typeof setMenu === "function") setMenu(false);
    if (current) { current = null; hide(); }
    renderReview();
    $("tut-review").hidden = false;
    setTimeout(() => { const b = $("tut-review").querySelector(".tut-item"); if (b) b.focus(); }, 0);
  }
  function closeReview() { $("tut-review").hidden = true; const mb = $("more-btn"); if (mb) mb.focus(); flushSoon(); }
  function replay(id) {
    $("tut-review").hidden = true;
    if (id === "__tour") { if (typeof startTour === "function") startTour(); return; }
    const gd = GUIDES.find(x => x.id === id);
    if (gd) { showGuideReview(gd, 0); return; }
    const def = TUTORIALS.find(d => d.id === id); if (!def) return;
    show({ def, level: levelId() }, { review: true });
  }

  // ----- 教師控制 -----
  function setEnabled(on) {
    mem.enabled = !!on;
    if (!mem.enabled) { queue = []; suspended = null; if (current && !current.review) { current = null; hide(); } }
    updateTeacherItems();
    flushSoon();
  }
  function reset() {   // 只重設教學紀錄，不動遊戲進度、程式或關卡完成狀態
    mem.seen.clear(); queue = []; suspended = null;
    for (const gd of GUIDES) Object.assign(GS[gd.id], newState());
    if (window.SeaProgress) GUIDES.forEach(gd => SeaProgress.setTutSkipped(gd.id, false));   // RC3-A2：保存的「跳過」選擇也一起重設
    Object.assign(l2, { runs: 0, waited: false, stepReef: false, envReef: false, deferOpen: null });
    l3Reset(); errReset();   // Level 2：重設後「第一次 RUN／等待」的提示可以再出現
    if (current) { current = null; hide(); }
    startGuide(guideFor(levelId()), "reset");   // 正在有引導的關卡：重設後立刻重新開始
    updateTeacherItems(true);
    flushSoon();
  }
  function updateTeacherItems(justReset) {
    const t = $("menu-tut-toggle"), r = $("menu-tut-reset");
    if (t) { t.childNodes[0].nodeValue = mem.enabled ? "教學提示：開" : "教學提示：關"; t.querySelector("small").textContent = mem.enabled ? "按一下關閉自動提示" : "按一下開啟自動提示"; t.setAttribute("aria-pressed", String(mem.enabled)); }
    if (r) r.querySelector("small").textContent = justReset ? "已重設，提示會再出現一次" : "讓看過的提示可以再出現";
  }

  function wire() {
    buildDom();
    const rv = $("menu-review"); if (rv) rv.addEventListener("click", openReview);
    const t = $("menu-tut-toggle"); if (t) t.addEventListener("click", () => setEnabled(!mem.enabled));
    const r = $("menu-tut-reset"); if (r) r.addEventListener("click", reset);
    const dlg = $("tut-review");
    if (dlg) {
      $("tut-review-close").addEventListener("click", closeReview);
      dlg.addEventListener("click", e => { if (e.target === dlg) closeReview(); const b = e.target.closest("[data-tut]"); if (b) replay(b.dataset.tut); });
      document.addEventListener("keydown", e => { if (e.key === "Escape" && !dlg.hidden) { e.stopPropagation(); closeReview(); } });
    }
    // 結算視窗、重新開始確認、選單等關閉後，再檢查一次要不要顯示
    document.addEventListener("click", () => { if (pending() || current) flushSoon(); }, true);
    updateTeacherItems();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();

  window.SeaTutorial = {
    active: ACTIVE,
    emit,
    /** 第一次進入 1-1 時，由九步教學取代舊的自動操作導覽（教學層停用時回傳 false，沿用舊導覽） */
    handlesOnboarding: () => GUIDE_ON && mem.enabled,
    /** 1-4 第一次按「迴圈 ×2」：教學層啟用時由迴圈教學負責，舊的「第一次使用迴圈」提示不再同時出現 */
    handlesLoopTutorial: () => false,   // RC3-C：迴圈多步教學改為回顧；第一次打開迴圈時由 script.js 給一句不擋操作的提醒
    // 4.5B-4：2-1～2-3 的鎖畫面開場改用不鎖畫面的教學卡（教學層與情境提示都啟用時）；停用時照舊播放原本的導覽
    handlesLevelIntro: id => TIPS_ON && mem.enabled && LEVEL_INTRO.includes(id),
    /** 登錄情境提示（4.5B-3～5 使用；測試也用它登錄測試提示） */
    register(defs) { for (const d of [].concat(defs)) { const i = TUTORIALS.findIndex(x => x.id === d.id); if (i >= 0) TUTORIALS[i] = d; else TUTORIALS.push(d); } },
    unregisterAll() { for (let i = TUTORIALS.length - 1; i >= 0; i--) if (!TUTORIALS[i].builtin) TUTORIALS.splice(i, 1); queue = []; suspended = null; if (current) { current = null; hide(); } },
    openReview, closeReview, replay, setEnabled, reset, dismiss: () => dismiss("api"), act: onAct,
    /** RC3.2-B1「立即出航」：不跑 1-1 主流程教學（等同按過「跳過教學」；教學回顧、情境提示、錯誤引導照常） */
    skipIntro() { const st = GS[GUIDE11.id]; if (st.status === "idle" || st.status === "active") { st.status = "active"; skipGuide(GUIDE11, "quick-launch"); if (current && current.guide) dismiss("quick-launch"); } },
    /** 測試用：把某張卡記為「看過」（例如假設「海廢被困住了！」情報已經看過，單獨測試後面的解纏說明） */
    _markSeen: id => { mem.seen.add(id); },
    /** 九步教學的文字（測試檢查是否洩漏路線） */
    guideTexts: (id = GUIDE11.id) => { const gd = GUIDES.find(x => x.id === id); const T = s => typeof s.text === "function" ? s.text : () => s.text;
      return gd.steps.map(s => ({ key: s.key, title: s.title, text: T(s)(null), textIssue: s.key === "compare" ? T(s)({ lastRunIssue: true }) : "", variants: s.lint ? s.lint() : [], wait: s.wait || "", ok: typeof s.ok === "function" ? "（依結果）" : s.ok || "" })); },
    /** 正式情境提示的文字（測試檢查是否洩漏路線） */
    tipTexts: () => TUTORIALS.filter(d => d.builtin).map(d => ({ id: d.id, title: d.title, text: typeof d.text === "function" ? d.text() : d.text,
      variants: typeof d.variants === "function" ? d.variants() : undefined })),
    /** 唯讀快照（測試與除錯用） */
    snapshot() {
      return { active: ACTIVE, enabled: mem.enabled, seen: [...mem.seen], queue: queue.map(q => q.def.id), current: current && current.def.id,
        review: !!(current && current.review), suspended: suspended && suspended.def.id, blocked: blocked(), visible: !!(card && !card.hidden),
        mode: card && card.classList.contains("inline") ? "inline" : "floating",
        guide: { status: g.status, step: g.step + 1, showing: current && current.guide && !current.review ? current.guide.index + 1 : null, auto: g.auto.slice(),
          completed: g.completed.slice(), dismissed: g.dismissed.slice(), skippedAt: g.skippedAt, seenSteps: [...mem.seen].filter(x => x.startsWith(GUIDE11.id + ":")).map(x => +x.split(":")[1]).sort((a, b) => a - b), facts: { ...g.facts } },
        guides: Object.fromEntries(GUIDES.map(gd => { const st = GS[gd.id]; return [gd.id, { status: st.status, step: st.step + 1, auto: st.auto.slice(), completed: st.completed.slice(), dismissed: st.dismissed.slice(), skippedAt: st.skippedAt,
          seenSteps: [...mem.seen].filter(x => x.startsWith(gd.id + ":")).map(x => +x.split(":")[1]).sort((a, b) => a - b), facts: { ...st.facts } }]; })),
        l2: { ...l2 },
        err: { first: err.first, issue: err.issue, wanted: (errWanted() || {}).id || null },
        l3: { lastMiss: l3.lastMiss, tangleEver: l3.tangleEver, freed: [...l3.freed], allow: l3.allow, commonSeen: commonSeen() } };
    },
    log: () => eventLog.slice(),
  };
})();
