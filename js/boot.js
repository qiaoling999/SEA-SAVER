// RC3-A1：真實載入畫面
// ・百分比只由「實際完成的資源數」決定（不是定時假進度）；全部結束（成功或已降級）才顯示 100% 並進入首頁
// ・必要資源：程式（DOM 與主程式可用）、船四方向、地圖、港口、礁石、海廢、指令卡、角色、關卡地圖圖片
//   次要資源（任務站圖、海洋情報、故事）在背景排程，不擋開始
// ・聲音：未同意前不下載、不播放（沿用 RC2 聲音政策）；這裡只顯示狀態
// ・單一圖片逾時或失敗 → 記為「降級」（遊戲有文字／舊圖備援），不無限等待；主程式沒有載入 → 顯示錯誤與「重新載入」
(function () {
  "use strict";
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const boot = document.getElementById("boot");
  if (!boot) return;
  const S = "assets/stage5/", W = "assets/waste/", C = "assets/cards/SEA_SAVER_";
  const CORE = [
    "assets/home/sea_saver_home.webp", "assets/map/ocean_board.webp", S + "ocean_background.webp",
    ...["north", "east", "south", "west"].map(d => S + "boat/" + d + ".webp"), "assets/ship/ship.webp",
    "assets/reef/reef_large.webp", "assets/ports/port_A.webp", "assets/ports/port_B.webp",
    ...["bottle", "cup", "snack_bag", "plastic_clean", "plastic_dirty", "foam_clean", "foam_dirty"].map(n => W + n + ".webp"),
    ...["forward", "backward", "turn_left", "turn_right", "pickup", "untangle", "loop_x2"].map(n => C + n + "_poster_button.webp"),
    "assets/rc3/cards/SEA_SAVER_unload_RC3.2.webp", "assets/rc3/ui/header.webp",
    ...["cheer", "explain", "observe", "think", "warn", "welcome"].map(p => S + "captain/" + p + ".webp"),
    ...["basic", "current", "weather"].map(n => S + "islands/" + n + ".webp"),
  ];
  const LATER = [
    ...["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"].map(id => S + "missions/" + id + ".webp"),
    ...["basic", "current", "weather"].map(n => S + "badges/" + n + ".webp"),
    "assets/rc3/practice/board_4x4.webp",
  ];
  const TIMEOUT = (TEST && window.__TEST_CONFIG.bootTimeout) || 12000;   // 單一檔案最多等 12 秒，之後降級（測試可縮短）
  const total = CORE.length + 1;    // +1：主程式（全部 script 執行完成、DOM 可用）
  let done = 0, failed = [], scriptsOk = false, finished = false;
  const $ = id => document.getElementById(id);
  const bar = $("boot-bar"), pct = $("boot-pct"), stage = $("boot-stage"), turtle = $("boot-turtle");
  function paint(msg) {
    const p = finished ? 100 : Math.min(99, Math.floor(done / total * 100));   // 還沒真的完成就不顯示 100
    bar.style.width = p + "%"; pct.textContent = p + "%";
    turtle.style.left = `calc(${p}% - ${p / 100 * 56}px)`;
    bar.parentElement.setAttribute("aria-valuenow", p);
    if (msg) stage.textContent = msg;
  }
  function one(src) {
    return new Promise(res => {
      const im = new Image(); let t;
      const end = ok => { clearTimeout(t); im.onload = im.onerror = null; if (!ok) failed.push(src); done++; paint(); res(ok); };
      t = setTimeout(() => end(false), TIMEOUT);
      im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => end(true));
      im.onerror = () => end(false);
      im.src = src;
    });
  }
  function finish() {
    if (finished) return;
    finished = true; paint(failed.length ? `準備完成（${failed.length} 張圖片改用備用顯示）` : "準備完成！");
    window.SeaBoot.failed = failed.slice();
    setTimeout(() => { boot.classList.add("done"); setTimeout(() => { boot.hidden = true; }, 450); }, TEST ? 0 : 350);
    // 次要資源：背景慢慢載入，不擋開始
    const idle = window.requestIdleCallback || (f => setTimeout(f, 300));
    idle(() => LATER.forEach((src, i) => setTimeout(() => { const im = new Image(); im.src = src; }, i * 60)));
  }
  function fatal() {
    stage.textContent = "海洋任務程式沒有順利載入。請檢查網路後重新載入。";
    $("boot-retry").hidden = false; boot.classList.add("error");
  }
  $("boot-retry").addEventListener("click", () => location.reload());
  window.SeaBoot = { failed, get progress() { return { done, total, finished, scriptsOk }; } };
  if (TEST && !window.__TEST_CONFIG.boot) { boot.hidden = true; finished = true; return; }
  paint("正在載入地圖、小船與海廢圖片…");
  // 同時最多 4 個請求：逾時從「真的開始下載」算起（慢速網路時排隊中的檔案不會被誤判失敗），也不搶走主程式的連線
  const pool = (list, n) => new Promise(res => { let i = 0, live = 0; const next = () => { if (i >= list.length && !live) return res(); while (live < n && i < list.length) { live++; one(list[i++]).then(() => { live--; next(); }); } }; next(); });
  const imgs = pool(CORE, 4).then(() => paint("圖片準備好了，正在啟動遊戲…"));
  const scripts = new Promise(res => {
    const check = () => {
      scriptsOk = typeof setMainScreen === "function" && typeof LEVELS === "object";
      done++; paint(); res(scriptsOk);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check, { once: true }); else check();
  });
  Promise.all([imgs, scripts]).then(([, ok]) => {
    const snd = (() => { try { const o = JSON.parse(localStorage.getItem("seasaver.sound.v1") || "null"); return o && o.asked ? (o.muted ? "聲音：靜音" : "聲音：第一次點擊後開啟") : "聲音：等你決定是否開啟"; } catch (e) { return "聲音：無法讀取設定，先靜音"; } })();
    if (!ok) return fatal();
    stage.textContent = snd;
    finish();
  });
})();
