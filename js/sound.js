// Stage 5.1：背景音樂與操作音效（只負責聲音，不影響遊戲引擎、動畫與判定）
// ・未取得使用者互動與「開啟聲音」許可前保持安靜（瀏覽器自動播放規則）
// ・音樂依場景載入（不預先下載全部音檔）；同一個 Level 內切換小關卡不中斷；切換場景時淡出淡入，不會多首重疊
// ・RC2：首頁與關卡選擇共用《啟航》；有人聲的主題曲不在遊戲流程播放
// ・專注模式只關背景音樂、保留音效；完全靜音優先於其他設定
// ・聲音設定獨立保存在 localStorage（seasaver.sound.v1），不碰遊戲進度與教師紀錄
// ・任何音檔載入或播放失敗都忽略，不影響遊戲；聲音不是唯一回饋（畫面上的成功／錯誤提示照常）
(function () {
  "use strict";
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const KEY = "seasaver.sound.v1";
  const DEFAULTS = { bgm: 15, sfx: 35, focus: false, mute: false, asked: false, enabled: false };
  // RC2-A：首頁與關卡選擇共用《啟航》（同一個播放器，互相切換不重播）；有人聲的主題曲只作品牌宣傳，不在遊戲流程播放
  const TRACKS = {
    home: "assets/audio/bgm/bgm_level_select.mp3",
    select: "assets/audio/bgm/bgm_level_select.mp3",
    level1: "assets/audio/bgm/bgm_level1.mp3",
    level2: "assets/audio/bgm/bgm_level2.mp3",
    level3: "assets/audio/bgm/bgm_level3.mp3",
  };
  const SFX = {
    add: "sfx_click", remove: "sfx_remove", run: "sfx_run", pickup: "sfx_pickup", unload: "sfx_unload",
    error: "sfx_error", untangle: "sfx_untangle", prediction: "sfx_prediction", complete: "sfx_complete", unlock: "sfx_unlock",
  };
  const SFX_GAIN = { complete: 1.35, unlock: 1.25 };   // RC2-E：通關、解鎖音效比一般操作稍明顯（仍受音效音量與靜音控制）
  const FADE_MS = 700, LOOP_XFADE = 1.2;

  let cfg = load();
  const st = { scene: null, track: null, audio: null, fading: [], log: [], sfxLast: {}, active: [], ctxRebuilt: 0, loads: [], errors: [], unitsBefore: null, errorThisRun: false, blocked: false, duck: 1 };

  function load() {
    try { const o = JSON.parse(localStorage.getItem(KEY) || "null"); return Object.assign({}, DEFAULTS, o || {}); } catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* 無法保存時只在這次頁面有效 */ } }
  const clamp = v => Math.max(0, Math.min(100, Math.round(+v || 0)));
  const musicOn = () => cfg.enabled && !cfg.mute && !cfg.focus && cfg.bgm > 0;
  const sfxOn = () => cfg.enabled && !cfg.mute && cfg.sfx > 0;
  const bgmVol = () => (musicOn() ? (cfg.bgm / 100) * st.duck : 0);
  const log = (kind, a) => { st.log.push({ t: Math.round(performance.now()), kind, a }); if (st.log.length > 200) st.log.shift(); };

  // ----- 背景音樂：每首歌一組播放器（兩個 Audio 交替，在曲尾交叉淡入淡出，減少循環空白），只建立一次、之後重複使用 -----
  // 淡入淡出用計時器（背景分頁 requestAnimationFrame 會停），每個播放器同時只有一個淡化（新的取代舊的，避免互相拉扯）
  const players = {};   // src → { els:[a,b], cur:0, src }
  function fadeEl(a, to, ms, done) {
    if (a._fadeT) clearInterval(a._fadeT);
    const from = a.volume, t0 = performance.now();
    if (ms <= 0) { try { a.volume = Math.max(0, Math.min(1, to)); } catch (e) {} a._fadeT = null; if (done) done(); return; }
    a._fadeT = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      try { a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (e) {}
      if (k >= 1) { clearInterval(a._fadeT); a._fadeT = null; if (done) done(); }
    }, 30);
  }
  function mkEl(src) {
    const a = new Audio(); a.preload = "auto"; a.volume = 0;
    a.addEventListener("error", () => { if (!st.errors.includes(src)) st.errors.push(src); log("bgm-error", src); });
    a.src = src; return a;
  }
  function player(src) {
    if (players[src]) return players[src];
    const p = players[src] = { src, els: [mkEl(src)], cur: 0 };
    st.loads.push(src); log("bgm-load", src);
    const a0 = p.els[0];
    a0.addEventListener("timeupdate", () => loopWatch(p, 0));
    return p;
  }
  function loopWatch(p, idx) {
    const a = p.els[idx];
    if (p !== st.audio || p.cur !== idx || !a.duration || !isFinite(a.duration) || a.duration < LOOP_XFADE * 4) return;
    if (a.currentTime < a.duration - LOOP_XFADE || a._xf) return;
    // 曲尾：第二個播放器從頭開始淡入，目前的淡出（第二個播放器第一次用到時才建立）
    a._xf = true;
    if (!p.els[1]) { p.els[1] = mkEl(p.src); p.els[1].addEventListener("timeupdate", () => loopWatch(p, 1)); }
    const nb = p.els[1 - idx];
    nb._xf = false;
    try { nb.currentTime = 0; } catch (e) {}
    nb.volume = 0; tryPlay(nb);
    p.cur = 1 - idx;
    fadeEl(nb, bgmVol(), LOOP_XFADE * 1000);
    fadeEl(a, 0, LOOP_XFADE * 1000, () => { try { a.pause(); a.currentTime = 0; } catch (e) {} a._xf = false; });
  }
  function tryPlay(a) {
    try { a.playbackRate = 1; } catch (e) {}
    const pr = a.play();
    if (pr && pr.catch) pr.catch(err => { st.blocked = true; log("bgm-blocked", String(err && err.name || err)); });
  }
  const curEl = p => p.els[p.cur];
  function stopPlayer(p, quick) {
    if (!p) return;
    p.els.forEach(a => {
      if (a.paused) return;
      st.fading.push(a);
      fadeEl(a, 0, quick ? 120 : FADE_MS, () => {
        st.fading = st.fading.filter(x => x !== a);
        if (st.audio !== p) { try { a.pause(); } catch (e) {} }   // 淡出期間又被選回來就不暫停
      });
    });
  }
  function trackFor(scene) { return TRACKS[scene] || null; }
  /** 場景：home｜select｜level1｜level2｜level3（同一首歌不重播，只調整音量） */
  function scene(name) {
    st.scene = name;
    const want = musicOn() ? trackFor(name) : null;
    if (st.audio && want === st.track) {
      const a = curEl(st.audio);
      if (a.paused) tryPlay(a);
      st.fading = st.fading.filter(x => !st.audio.els.includes(x));
      fadeEl(a, bgmVol(), 300);
      return;
    }
    if (st.audio) { stopPlayer(st.audio); st.audio = null; st.track = null; }
    if (want) {
      const p = player(want); st.audio = p; st.track = want;
      const a = curEl(p);
      st.fading = st.fading.filter(x => !p.els.includes(x));
      if (a.paused) { a.volume = 0; tryPlay(a); }
      fadeEl(a, bgmVol(), FADE_MS);
    }
  }
  function applyMusic() {
    if (!musicOn()) { if (st.audio) { stopPlayer(st.audio, true); st.audio = null; st.track = null; } return; }
    if (!st.audio && st.scene) scene(st.scene);
    else if (st.audio) fadeEl(curEl(st.audio), bgmVol(), 150);
  }
  /** RC2-E：重要音效播放時短暫降低背景音樂 */
  function duck(ms) {
    if (!st.audio) return;
    st.duck = 0.35; fadeEl(curEl(st.audio), bgmVol(), 150);
    clearTimeout(st.duckT);
    st.duckT = setTimeout(() => { st.duck = 1; if (st.audio) fadeEl(curEl(st.audio), bgmVol(), 600); }, ms);
  }

  // ----- 音效：Web Audio（預先下載、解碼、重複使用 AudioBuffer）；不能用時改用預先建立的 HTML Audio（不在點擊時才下載） -----
  let actx = null, sfxMode = "none";
  const buffers = {}, pools = {};
  let sfxPrepared = false;
  function prepareSfx() {
    if (sfxPrepared || !cfg.enabled) return;
    sfxPrepared = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    const viaHttp = /^https?:$/.test(location.protocol);
    if (AC && viaHttp) {
      try { actx = newCtx(AC); sfxMode = "webaudio"; } catch (e) { actx = null; }
    }
    for (const [name, file] of Object.entries(SFX)) {
      const src = `assets/audio/sfx/${file}.wav`;
      st.loads.push(src);
      if (actx) {
        fetch(src).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(ab => new Promise((ok, no) => actx.decodeAudioData(ab, ok, no)))
          .then(buf => { buffers[name] = buf; }, () => { st.errors.push(src); log("sfx-error", src); makePool(name, src); });
      } else makePool(name, src);
    }
    if (!actx) sfxMode = "html";
  }
  function makePool(name, src) {
    if (pools[name]) return;
    const els = [0, 1, 2].map(() => { const a = new Audio(); a.preload = "auto"; a.src = src; a.addEventListener("error", () => { if (!st.errors.includes(src)) { st.errors.push(src); log("sfx-error", src); } }); return a; });
    pools[name] = { els, i: 0 };
  }
  // RC3.1-A1：iPad Safari 長時間遊玩後音效消失的原因
  //  ① iOS 休眠、來電、切到別的 App 後，AudioContext 進入 "interrupted"（不是 "suspended"），舊程式只恢復 "suspended"，之後所有音效都被略過
  //  ② 觸控時 pointerdown 不算 iOS 的「使用者啟用」，只在 pointerdown 呼叫 resume() 會被拒絕（要 touchend／click）
  //  ③ 同時播放數用計數器：AudioContext 中途暫停時 onended 不會觸發，計數器卡在上限（6）後再也不播放
  //  修正：非 running 都嘗試恢復；觸控結束、點擊、按鍵都檢查；被關閉時重建（已解碼的音效重複使用）；同時播放數改用預計結束時間計算，不會卡住
  function newCtx(AC) {
    const c = new AC();
    c.onstatechange = () => log("ctx-state", c.state);
    return c;
  }
  function resumeCtx() {
    if (!actx) return;
    if (actx.state === "closed") {
      const AC = window.AudioContext || window.webkitAudioContext;
      try { actx = newCtx(AC); st.ctxRebuilt++; log("ctx-rebuilt", st.ctxRebuilt); } catch (e) { actx = null; sfxMode = "html"; Object.entries(SFX).forEach(([n, f]) => makePool(n, `assets/audio/sfx/${f}.wav`)); return; }
    }
    if (actx.state !== "running") { const pr = actx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
  }
  function activeCount(now) { st.active = st.active.filter(t => t > now); return st.active.length; }
  function sfx(name) {
    if (!sfxOn() || !SFX[name]) return false;
    prepareSfx();
    const now = performance.now();
    if (now - (st.sfxLast[name] || 0) < 45) return false;   // 只擋同一個事件的重複觸發；正常連按都會發聲
    if (activeCount(now) >= 6) return false;                 // 合理的同時播放上限（以預計結束時間計算，暫停中斷也不會卡住）
    const vol = Math.min(1, (cfg.sfx / 100) * (SFX_GAIN[name] || 1));
    let started = false;
    if (actx && buffers[name]) {
      resumeCtx();
      if (actx.state !== "running") { log("sfx-skip", name); return false; }   // 還沒恢復：不累積過期音效
      const srcNode = actx.createBufferSource(); srcNode.buffer = buffers[name]; srcNode.playbackRate.value = 1;
      const g = actx.createGain(); g.gain.value = vol;
      srcNode.connect(g).connect(actx.destination);
      const endAt = now + buffers[name].duration * 1000 + 30; st.active.push(endAt);
      srcNode.onended = () => { const i = st.active.indexOf(endAt); if (i >= 0) st.active.splice(i, 1); try { srcNode.disconnect(); g.disconnect(); } catch (e) {} };
      srcNode.start(); started = true;
    } else if (pools[name]) {
      const p = pools[name], a = p.els[p.i]; p.i = (p.i + 1) % p.els.length;
      if (a.readyState < 2) { log("sfx-skip", name); return false; }   // 還沒下載好：略過，不稍後補播
      try { a.pause(); a.currentTime = 0; a.playbackRate = 1; } catch (e) {}
      a.volume = vol;
      const endAt = now + (isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : 1500) + 30; st.active.push(endAt);
      const done = () => { const i = st.active.indexOf(endAt); if (i >= 0) st.active.splice(i, 1); };
      a.addEventListener("ended", done, { once: true });
      const pr = a.play(); if (pr && pr.catch) pr.catch(done);
      started = true;
    } else { log("sfx-skip", name); return false; }
    st.sfxLast[name] = now;
    if (name === "complete" || name === "unlock") duck(1600);
    log("sfx", name);
    return started;
  }

  // ----- 遊戲事件 → 音效（由 script.js 的 tutEmit 轉送；只聽結果，不改任何狀態） -----
  function onEvent(name, d) {
    d = d || {};
    if (name === "programChange") {
      const u = d.units;
      if (st.unitsBefore != null && u !== st.unitsBefore) sfx(u > st.unitsBefore ? "add" : "remove");
      st.unitsBefore = u;
    } else if (name === "runStart") { st.errorThisRun = false; st.unitsBefore = 0; sfx("run"); }
    else if (name === "pickupOk") sfx("pickup");
    else if (name === "unloadOk") sfx("unload");
    else if (name === "untangleOk") sfx("untangle");
    else if (name === "stepIssue") { if (!st.errorThisRun) { st.errorThisRun = true; sfx("error"); } }
    else if (name === "predResult") { if (d.status === "answered" && d.match === true) sfx("prediction"); }
    else if (name === "levelComplete") sfx("complete");
    else if (name === "levelEnter" || name === "levelRestart") st.unitsBefore = 0;
  }

  // ----- 設定介面 -----
  function set(patch) {
    if ("bgm" in patch) patch.bgm = clamp(patch.bgm);
    if ("sfx" in patch) patch.sfx = clamp(patch.sfx);
    Object.assign(cfg, patch); save(); applyMusic(); renderPanel();
  }
  function resetDefaults() { set({ bgm: DEFAULTS.bgm, sfx: DEFAULTS.sfx, focus: false, mute: false, enabled: true }); }
  const $ = id => document.getElementById(id);
  function renderPanel() {
    const p = $("sound-dlg"); if (!p) return;
    $("snd-bgm").value = cfg.bgm; $("snd-bgm-v").textContent = cfg.bgm + "%";
    $("snd-sfx").value = cfg.sfx; $("snd-sfx-v").textContent = cfg.sfx + "%";
    $("snd-focus").checked = !!cfg.focus; $("snd-mute").checked = !!cfg.mute; $("snd-enabled").checked = !!cfg.enabled;
    const off = !cfg.enabled || cfg.mute;
    $("snd-bgm").disabled = off || cfg.focus; $("snd-sfx").disabled = off;
    $("snd-state").textContent = !cfg.enabled ? "聲音目前關閉。" : cfg.mute ? "完全靜音：音樂與音效都不播放。" : cfg.focus ? "專注模式：只關背景音樂，保留操作音效。" : "音樂與音效開啟。";
    document.querySelectorAll(".sound-toggle").forEach(b => { b.textContent = !cfg.enabled || cfg.mute ? "🔇" : cfg.focus ? "🎧" : "🔊"; b.setAttribute("aria-label", `聲音設定（${$("snd-state").textContent}）`); });
  }
  function openPanel() { const p = $("sound-dlg"); if (!p) return; renderPanel(); p.hidden = false; setTimeout(() => $("snd-enabled").focus(), 0); }
  function closePanel() { const p = $("sound-dlg"); if (p) p.hidden = true; }
  function buildUi() {
    const dlg = document.createElement("div");
    dlg.className = "dlg-back"; dlg.id = "sound-dlg"; dlg.hidden = true;
    dlg.innerHTML = `<div class="dlg sound-dlg" role="dialog" aria-modal="true" aria-labelledby="snd-title">
      <h2 id="snd-title">🔊 聲音設定</h2>
      <p class="muted" id="snd-state" aria-live="polite"></p>
      <label class="snd-row snd-check"><input type="checkbox" id="snd-enabled"> 開啟聲音</label>
      <label class="snd-row"><span>背景音樂音量</span><input type="range" id="snd-bgm" min="0" max="100" step="5"><b id="snd-bgm-v"></b></label>
      <label class="snd-row"><span>操作音效音量</span><input type="range" id="snd-sfx" min="0" max="100" step="5"><b id="snd-sfx-v"></b></label>
      <label class="snd-row snd-check"><input type="checkbox" id="snd-focus"> 專注模式 <small>（只關背景音樂，保留操作音效）</small></label>
      <label class="snd-row snd-check"><input type="checkbox" id="snd-mute"> 完全靜音 <small>（音樂與音效都關閉，優先於其他設定）</small></label>
      <div class="dlg-actions"><button type="button" class="dlg-cancel" id="snd-reset">恢復預設設定</button><button type="button" class="dlg-ok" id="snd-close">完成</button></div>
    </div>`;
    document.body.appendChild(dlg);
    $("snd-enabled").addEventListener("change", e => { set({ enabled: e.target.checked, asked: true }); if (e.target.checked) sfx("add"); });
    $("snd-bgm").addEventListener("input", e => set({ bgm: e.target.value }));
    $("snd-sfx").addEventListener("input", e => set({ sfx: e.target.value }));
    $("snd-sfx").addEventListener("change", () => sfx("add"));
    $("snd-focus").addEventListener("change", e => set({ focus: e.target.checked }));
    $("snd-mute").addEventListener("change", e => set({ mute: e.target.checked }));
    $("snd-reset").addEventListener("click", resetDefaults);
    $("snd-close").addEventListener("click", closePanel);
    dlg.addEventListener("click", e => { if (e.target === dlg) closePanel(); });
    dlg.addEventListener("keydown", e => { if (e.key === "Escape") closePanel(); });
    // 首頁、關卡選擇、遊戲畫面都有一個小喇叭按鈕；遊戲畫面另在「更多」選單有「聲音設定」
    const addBtn = (host, cls) => { if (!host) return; const b = document.createElement("button"); b.type = "button"; b.className = "sound-toggle " + cls; b.addEventListener("click", openPanel); host.appendChild(b); };
    addBtn(document.querySelector("#home-screen .home-stage"), "on-home");
    addBtn(document.querySelector("#level-screen .level-head"), "on-levels");
    const menuBtn = $("menu-sound"); if (menuBtn) menuBtn.addEventListener("click", () => { if (typeof setMenu === "function") setMenu(false); openPanel(); });
    // 第一次使用：詢問要不要開啟聲音（不遮住首頁按鈕；自動化測試中不出現）
    if (!cfg.asked && !(TEST && window.__TEST_CONFIG.sound !== true)) {
      const ask = document.createElement("div");
      ask.className = "sound-ask"; ask.id = "sound-ask"; ask.setAttribute("role", "region"); ask.setAttribute("aria-label", "聲音");
      ask.innerHTML = `<span>🎵 要開啟音樂和音效嗎？</span><button type="button" class="dlg-ok" id="sound-ask-on">開啟聲音</button><button type="button" class="dlg-cancel" id="sound-ask-off">保持安靜</button>`;
      document.body.appendChild(ask);
      $("sound-ask-on").addEventListener("click", () => { ask.remove(); set({ enabled: true, asked: true }); prepareSfx(); resumeCtx(); scene(st.scene || "home"); });
      $("sound-ask-off").addEventListener("click", () => { ask.remove(); set({ enabled: false, asked: true }); });
    }
    renderPanel();
    // 目前畫面（script.js 比本檔早執行，第一次切換畫面時 SeaSound 還不存在）
    const vis = id => { const e = $(id); return e && !e.hidden; };
    st.scene = vis("home-screen") ? "home" : vis("level-screen") ? "select" : st.scene;
    // 已經開啟過聲音的使用者重新整理頁面：瀏覽器要等到第一次互動才允許播放
    // RC2-A：每次使用者互動都檢查一次（不只第一次）：被瀏覽器擋下的音樂、暫停的 AudioContext 在這裡恢復
    const resume = () => {
      resumeCtx();
      if (cfg.enabled) prepareSfx();
      if (!musicOn()) return;
      if (!st.audio && st.scene) scene(st.scene);
      else if (st.audio && curEl(st.audio).paused) { st.blocked = false; tryPlay(curEl(st.audio)); fadeEl(curEl(st.audio), bgmVol(), 300); }
    };
    // RC3.1-A1：iPad 觸控的「使用者啟用」發生在 touchend／click（不是 pointerdown），全部都要檢查
    ["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach(ev => document.addEventListener(ev, resume, { capture: true, passive: true }));
  }
  // 頁面被切到背景時暫停音樂，回來再繼續
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resumeCtx();
    if (!st.audio) return;
    try { const a = curEl(st.audio); if (document.hidden) a.pause(); else if (musicOn()) { tryPlay(a); fadeEl(a, bgmVol(), 300); resumeCtx(); } } catch (e) {}
  });

  window.addEventListener("pageshow", () => resumeCtx());   // iPad Safari 從休眠或上一頁快取回來
  window.SeaSound = {
    scene, sfx, onEvent, set, resetDefaults, openPanel, closePanel,
    settings: () => Object.assign({}, cfg),
    _seekNearEnd: () => { if (!st.audio) return false; const a = curEl(st.audio); if (!a.duration) return false; a.currentTime = a.duration - LOOP_XFADE - 0.2; return true; },   // 測試用：跳到曲尾檢查循環
    _ctx: () => actx, _active: () => activeCount(performance.now()),
    _loopIndex: () => (st.audio ? st.audio.cur : -1),
    _t: () => (st.audio ? [st.audio.cur, curEl(st.audio).currentTime, curEl(st.audio).duration, curEl(st.audio).paused] : null),
    debug: () => ({ scene: st.scene, track: st.track, playing: !!(st.audio && !curEl(st.audio).paused), volume: st.audio ? curEl(st.audio).volume : 0, fading: st.fading.length,
      players: Object.keys(players).length, activeEls: Object.values(players).reduce((n, p) => n + p.els.filter(a => !a.paused).length, 0),
      loads: st.loads.slice(), errors: st.errors.slice(), log: st.log.slice(), musicOn: musicOn(), sfxOn: sfxOn(), sfxMode, duck: st.duck, blocked: st.blocked, ctxState: actx ? actx.state : null, active: activeCount(performance.now()), ctxRebuilt: st.ctxRebuilt }),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildUi); else buildUi();
})();
