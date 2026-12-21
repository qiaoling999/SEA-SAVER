// RC2-E-4：開場劇情（四幕可點擊的故事導覽；用現有圖片與簡單 CSS 動畫）
// ・這次網頁第一次按 START 時出現；可以跳過；關卡地圖的「📖 故事」可以重新觀看
// ・只是畫面，不改遊戲狀態；背景音樂沿用首頁／關卡選擇的《啟航》（同一個播放器，不重新建立）
(function () {
  "use strict";
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const SCENES = [
    { img: "assets/stage5/info/02_current.webp", cap: "observe", title: "第一幕：海廢在旅行",
      text: "海洋垃圾受到洋流與海風吹動，四處漂流。清理工作變得越來越困難……" },
    { img: "assets/stage5/boat/north.webp", cap: "explain", title: "第二幕：SEA SAVER 計畫啟動",
      text: "一艘遠端操控的海洋清理船已經準備好，正在等待新的操作者。" },
    { img: "assets/stage5/captain/welcome.webp", cap: "welcome", title: "第三幕：船長的邀請", big: true,
      text: "「你願意加入我們嗎？我們要一起觀察環境、安排指令、解決問題！」" },
    { img: "assets/stage5/islands/weather.webp", cap: "cheer", title: "第四幕：冒險開始", islands: true,
      text: "三大海域、十五項任務——海洋救援冒險，正式開始！" },
  ];
  let seen = !!(window.SeaProgress && SeaProgress.data.story), idx = 0;   // RC3-A2：看過就記在本機進度
  const $ = id => document.getElementById(id);
  function build() {
    if ($("story-dlg")) return;
    const d = document.createElement("div");
    d.className = "dlg-back story-back"; d.id = "story-dlg"; d.hidden = true;
    d.innerHTML = `<div class="dlg story" role="dialog" aria-modal="true" aria-labelledby="story-title">
      <div class="story-stage" id="story-stage" aria-live="polite"></div>
      <div class="story-dots" id="story-dots" aria-hidden="true"></div>
      <div class="dlg-actions"><button type="button" class="dlg-cancel" id="story-skip">跳過</button><button type="button" class="dlg-ok" id="story-next">下一幕 ▶</button></div>
    </div>`;
    document.body.appendChild(d);
    $("story-skip").addEventListener("click", close);
    $("story-next").addEventListener("click", () => { if (idx < SCENES.length - 1) { idx++; render(); } else close(); });
    d.addEventListener("keydown", e => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") $("story-next").click(); });
  }
  function render() {
    const s = SCENES[idx];
    const pic = s.islands
      ? `<div class="story-islands">${["basic", "current", "weather"].map(n => `<img src="assets/stage5/islands/${n}.webp" alt="" onerror="this.remove()">`).join("")}</div>`
      : `<img class="story-img${s.big ? " big" : ""}" src="${s.img}" alt="" onerror="this.remove()">`;
    $("story-stage").innerHTML = `<div class="story-scene" key="${idx}">${pic}
      <div class="story-caption"><img class="story-cap" src="assets/stage5/captain/${s.cap}.webp" alt="" onerror="this.remove()"><div><h2 id="story-title">${s.title}</h2><p>${s.text}</p></div></div></div>`;
    $("story-dots").innerHTML = SCENES.map((_, i) => `<i class="${i === idx ? "on" : ""}"></i>`).join("");
    $("story-next").textContent = idx < SCENES.length - 1 ? "下一幕 ▶" : "出發！";
    $("story-next").focus();
  }
  function open() { build(); idx = 0; seen = true; if (window.SeaProgress) SeaProgress.setStorySeen(); render(); $("story-dlg").hidden = false; }
  function close() { const d = $("story-dlg"); if (d) d.hidden = true; }
  /** 第一次按 START：先到關卡地圖，再播故事（測試中不自動播放） */
  function maybeAuto() { if (seen || (TEST && !window.__TEST_CONFIG.story)) return; if (window.SeaLaunch && SeaLaunch.isOpen()) return; open(); }   // RC3.2-B1：出航方式還沒選時先不播
  document.addEventListener("click", e => {
    if (e.target.closest && e.target.closest("#home-start")) setTimeout(maybeAuto, 50);
    if (e.target.closest && e.target.closest("#level-story")) open();
  });
  function addReplayButton() {
    const head = document.querySelector("#level-screen .level-sub");
    if (!head || $("level-story")) return;
    const b = document.createElement("button"); b.type = "button"; b.id = "level-story"; b.className = "level-story-btn"; b.textContent = "📖 故事";
    b.setAttribute("aria-label", "重新觀看開場故事");
    head.appendChild(b);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addReplayButton); else addReplayButton();
  window.SeaStory = { open, close, maybeAuto, resetSeen() { seen = false; }, markSeen() { seen = true; if (window.SeaProgress) SeaProgress.setStorySeen(); }, isOpen: () => !!($("story-dlg") && !$("story-dlg").hidden) };
})();
