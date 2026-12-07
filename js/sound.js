// Stage 5.1：背景音樂與操作音效（只負責聲音，不影響遊戲引擎、動畫與判定）
// ・未取得使用者互動與「開啟聲音」許可前保持安靜（瀏覽器自動播放規則）
// ・音樂依場景載入（不預先下載全部音檔）；同一個 Level 內切換小關卡不中斷；切換場景時淡出淡入，不會多首重疊
// ・首頁主題曲（有人聲）只在首頁播放；解題（遊戲畫面）只播放無人聲的背景音樂
// ・專注模式只關背景音樂、保留音效；完全靜音優先於其他設定
// ・聲音設定獨立保存在 localStorage（seasaver.sound.v1），不碰遊戲進度與教師紀錄
// ・任何音檔載入或播放失敗都忽略，不影響遊戲；聲音不是唯一回饋（畫面上的成功／錯誤提示照常）
(function () {
  "use strict";
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const KEY = "seasaver.sound.v1";
  const DEFAULTS = { bgm: 15, sfx: 35, focus: false, mute: false, asked: false, enabled: false };
  const TRACKS = {
    home: "assets/audio/bgm/theme_song.mp3",
    select: "assets/audio/bgm/bgm_level_select.mp3",
    level1: "assets/audio/bgm/bgm_level1.mp3",
    level2: "assets/audio/bgm/bgm_level2.mp3",
    level3: "assets/audio/bgm/bgm_level3.mp3",
  };
  const SFX = {
    add: "sfx_click", remove: "sfx_remove", run: "sfx_run", pickup: "sfx_pickup", unload: "sfx_unload",
    error: "sfx_error", untangle: "sfx_untangle", prediction: "sfx_prediction", complete: "sfx_complete", unlock: "sfx_unlock",
  };
  const FADE_MS = 700;

  let cfg = load();
  const st = { scene: null, track: null, audio: null, fading: [], log: [], sfxLast: {}, sfxPlaying: 0, loads: [], errors: [], unitsBefore: null, errorThisRun: false };

  function load() {
    try { const o = JSON.parse(localStorage.getItem(KEY) || "null"); return Object.assign({}, DEFAULTS, o || {}); } catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* 無法保存時只在這次頁面有效 */ } }
  const clamp = v => Math.max(0, Math.min(100, Math.round(+v || 0)));
  const musicOn = () => cfg.enabled && !cfg.mute && !cfg.focus && cfg.bgm > 0;
  const sfxOn = () => cfg.enabled && !cfg.mute && cfg.sfx > 0;
  const bgmVol = () => (musicOn() ? cfg.bgm / 100 : 0);
  const log = (kind, a) => { st.log.push({ t: Math.round(performance.now()), kind, a }); if (st.log.length > 200) st.log.shift(); };

  // ----- 背景音樂 -----
  function trackFor(scene) { return TRACKS[scene] || null; }
  function fade(audio, to, ms, done) {
    const from = audio.volume, t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      try { audio.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (e) {}
      if (k < 1) requestAnimationFrame(step); else if (done) done();
    };
    requestAnimationFrame(step);
  }
  function stopAudio(a, quick) {
    if (!a) return;
    st.fading.push(a);
    fade(a, 0, quick ? 120 : FADE_MS, () => { try { a.pause(); a.removeAttribute("src"); a.load(); } catch (e) {} st.fading = st.fading.filter(x => x !== a); });
  }
  function startTrack(src) {
    const a = new Audio();
    a.preload = "auto"; a.loop = true; a.volume = 0;
    a.addEventListener("error", () => { st.errors.push(src); log("bgm-error", src); });
    a.src = src; st.loads.push(src); log("bgm-load", src);
    const p = a.play();
    if (p && p.catch) p.catch(err => log("bgm-blocked", String(err && err.name || err)));
    fade(a, bgmVol(), FADE_MS);
    return a;
  }
  /** 場景：home｜select｜level1｜level2｜level3（同一個場景重複呼叫不會重播） */
  function scene(name) {
    st.scene = name;
    const want = musicOn() ? trackFor(name) : null;
    if (want === st.track && st.audio) { fade(st.audio, bgmVol(), 300); return; }
    if (st.audio) { stopAudio(st.audio); st.audio = null; st.track = null; }
    if (want) { st.audio = startTrack(want); st.track = want; }
  }
  function applyMusic() {
    if (!musicOn()) { if (st.audio) { stopAudio(st.audio, true); st.audio = null; st.track = null; } return; }
    if (!st.audio && st.scene) scene(st.scene);
    else if (st.audio) st.audio.volume = bgmVol();
  }

  // ----- 音效 -----
  const sfxCache = {};
  function sfx(name) {
    if (!sfxOn() || !SFX[name]) return false;
    const now = performance.now();
    if (now - (st.sfxLast[name] || 0) < 140) return false;   // 連續操作去重
    if (st.sfxPlaying >= 3) return false;                      // 避免大量重疊
    st.sfxLast[name] = now;
    const src = `assets/audio/sfx/${SFX[name]}.wav`;
    let base = sfxCache[name];
    if (!base) { base = sfxCache[name] = new Audio(); base.preload = "auto"; base.addEventListener("error", () => { st.errors.push(src); log("sfx-error", src); }); base.src = src; st.loads.push(src); }
    const a = base.paused || base.ended || base.currentTime === 0 ? base : base.cloneNode(true);
    try { a.currentTime = 0; } catch (e) {}
    a.volume = cfg.sfx / 100;
    st.sfxPlaying++;
    const done = () => { st.sfxPlaying = Math.max(0, st.sfxPlaying - 1); a.removeEventListener("ended", done); };
    a.addEventListener("ended", done);
    setTimeout(done, 2500);
    const p = a.play(); if (p && p.catch) p.catch(() => done());
    log("sfx", name);
    return true;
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
      $("sound-ask-on").addEventListener("click", () => { ask.remove(); set({ enabled: true, asked: true }); scene(st.scene || "home"); });
      $("sound-ask-off").addEventListener("click", () => { ask.remove(); set({ enabled: false, asked: true }); });
    }
    renderPanel();
    // 目前畫面（script.js 比本檔早執行，第一次切換畫面時 SeaSound 還不存在）
    const vis = id => { const e = $(id); return e && !e.hidden; };
    st.scene = vis("home-screen") ? "home" : vis("level-screen") ? "select" : st.scene;
    // 已經開啟過聲音的使用者重新整理頁面：瀏覽器要等到第一次互動才允許播放
    const resume = () => { document.removeEventListener("pointerdown", resume, true); document.removeEventListener("keydown", resume, true);
      if (!musicOn()) return; if (!st.audio && st.scene) scene(st.scene); else if (st.audio && st.audio.paused) { const p = st.audio.play(); if (p && p.catch) p.catch(() => {}); } };
    document.addEventListener("pointerdown", resume, true); document.addEventListener("keydown", resume, true);
  }
  // 頁面被切到背景時暫停音樂，回來再繼續
  document.addEventListener("visibilitychange", () => { if (!st.audio) return; try { if (document.hidden) st.audio.pause(); else if (musicOn()) { const p = st.audio.play(); if (p && p.catch) p.catch(() => {}); } } catch (e) {} });

  window.SeaSound = {
    scene, sfx, onEvent, set, resetDefaults, openPanel, closePanel,
    settings: () => Object.assign({}, cfg),
    debug: () => ({ scene: st.scene, track: st.track, playing: !!(st.audio && !st.audio.paused), volume: st.audio ? st.audio.volume : 0, fading: st.fading.length, loads: st.loads.slice(), errors: st.errors.slice(), log: st.log.slice(), musicOn: musicOn(), sfxOn: sfxOn() }),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildUi); else buildUi();
})();
