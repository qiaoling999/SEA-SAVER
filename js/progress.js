// RC3-A2：學生本機進度（versioned localStorage）
// ・保存：已完成／已解鎖關卡、徽章、15/15 結局是否已播、每關最佳有效完成紀錄、額外挑戰、已看故事、教學「跳過」選擇
// ・不保存：未完成關卡的即時船位（重新開啟關卡一律從初始狀態開始）、姓名、帳號；不跨裝置同步
// ・教師模式的遊玩不寫入（由 script.js 在教師模式不呼叫 record*）
// ・資料壞掉、舊版本、無法寫入（隱私模式、權限）→ 安全啟動（空進度），並在 status 記錄原因讓畫面告知
// ・聲音設定仍用 seasaver.sound.v1（清除進度時保留）
(function () {
  "use strict";
  const KEY = "seasaver.progress.v1", VERSION = 1;
  const ORDER = ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"];
  const TEST = typeof window.__TEST_CONFIG === "object" && window.__TEST_CONFIG !== null;
  const empty = () => ({ v: VERSION, completed: [], unlocked: ["1-1"], badges: [], ending: false, best: {}, bonus: {}, story: false, tutSkipped: [], launch: "", savedAt: 0 });   // RC3.2-B1：launch＝出航方式（guided／quick；空＝還沒選）
  let data = empty(), status = "new", writable = true;

  function sane(o) {
    // 只接受本遊戲認得的欄位與關卡編號；其他一律丟掉（舊資料或被改過也不會白屏）
    const d = empty();
    const ids = a => Array.isArray(a) ? a.filter(x => ORDER.includes(x)) : [];
    d.completed = [...new Set(ids(o.completed))];
    d.unlocked = [...new Set(["1-1", ...ids(o.unlocked), ...d.completed])];
    // 已完成關卡的下一關一定是解鎖的（避免資料不一致把學生卡住）
    d.completed.forEach(id => { const n = ORDER[ORDER.indexOf(id) + 1]; if (n && !d.unlocked.includes(n)) d.unlocked.push(n); });
    d.badges = Array.isArray(o.badges) ? [...new Set(o.badges.filter(t => [1, 2, 3].includes(t)))] : [];
    d.ending = !!o.ending;
    const num = v => (Number.isFinite(+v) && +v >= 0 && +v < 10000 ? Math.round(+v) : null);
    if (o.best && typeof o.best === "object") for (const id of ORDER) {
      const b = o.best[id]; if (!b || typeof b !== "object") continue;
      const turns = num(b.turns); if (turns == null || turns < 1) continue;
      d.best[id] = { turns, runs: num(b.runs) ?? turns, waits: num(b.waits) ?? 0, units: num(b.units) ?? 0, actions: num(b.actions) ?? 0, first: num(b.first) ?? turns, at: num(b.at) ?? 0 };
    }
    if (o.bonus && typeof o.bonus === "object") for (const id of ORDER) {
      const b = o.bonus[id]; if (b && typeof b === "object" && typeof b.label === "string") d.bonus[id] = { label: b.label.slice(0, 40), turn: num(b.turn) ?? 0 };
    }
    d.story = !!o.story;
    d.tutSkipped = Array.isArray(o.tutSkipped) ? [...new Set(o.tutSkipped.filter(x => /^guide-[123]-[1-5]$/.test(x)))] : [];
    d.launch = o.launch === "guided" || o.launch === "quick" ? o.launch : "";
    d.savedAt = num(o.savedAt) || 0;
    return d;
  }
  function load() {
    if (TEST && !window.__TEST_CONFIG.progress) { status = "test"; return; }   // 測試預設不讀寫（每個測試從乾淨狀態開始）
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { status = "blocked"; writable = false; return; }
    if (raw == null) { status = "new"; return; }
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== "object") throw new Error("not object");
      if (o.v !== VERSION) { status = "old"; data = sane(o); return; }   // 舊版本：盡量沿用能辨認的欄位
      data = sane(o); status = "ok";
    } catch (e) { status = "corrupt"; data = empty(); }
  }
  function save() {
    if (status === "test" || !writable) return false;
    data.savedAt = Math.round(Date.now() / 1000);
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { writable = false; status = "blocked"; return false; }
  }
  load();

  /** 記錄一次正式通關。只有比舊紀錄好（回合較少；同回合時指令單位較少）才覆寫最佳；第一次完成回合保留在 first */
  function recordCompletion(id, rec) {
    const prev = data.best[id];
    const cand = { turns: rec.turns, runs: rec.runs, waits: rec.waits, units: rec.units || 0, actions: rec.actions || 0 };
    let improved = false;
    if (!prev) { data.best[id] = { ...cand, first: rec.turns, at: Math.round(Date.now() / 1000) }; improved = true; }
    else if (cand.turns < prev.turns || (cand.turns === prev.turns && cand.units && (!prev.units || cand.units < prev.units))) {
      data.best[id] = { ...cand, first: prev.first, at: Math.round(Date.now() / 1000) }; improved = true;
    }
    if (!data.completed.includes(id)) data.completed.push(id);
    const n = ORDER[ORDER.indexOf(id) + 1];
    if (n && !data.unlocked.includes(n)) data.unlocked.push(n);
    save();
    return { improved, best: data.best[id], prev };
  }
  function recordBonus(id, label, turn) { if (data.bonus[id]) return; data.bonus[id] = { label, turn }; save(); }
  function recordBadge(tier) { if (!data.badges.includes(tier)) { data.badges.push(tier); save(); } }
  function recordEnding() { if (!data.ending) { data.ending = true; save(); } }
  function setStorySeen() { if (!data.story) { data.story = true; save(); } }
  function setTutSkipped(id, on) {
    const has = data.tutSkipped.includes(id);
    if (on && !has) data.tutSkipped.push(id); else if (!on && has) data.tutSkipped = data.tutSkipped.filter(x => x !== id); else return;
    save();
  }
  function setLaunch(v) { if ((v === "guided" || v === "quick") && data.launch !== v) { data.launch = v; save(); } }
  /** 清除本遊戲進度（保留聲音設定），回到只有 1-1 解鎖 */
  function clear() {
    data = empty();
    try { localStorage.removeItem(KEY); } catch (e) { /* 無法刪除也沒關係：記憶體已清空 */ }
    if (status !== "test") status = writable ? "new" : "blocked";
  }
  window.SeaProgress = {
    KEY, VERSION, load, save, clear, recordCompletion, recordBonus, recordBadge, recordEnding, setStorySeen, setTutSkipped, setLaunch,
    get data() { return data; }, get status() { return status; }, get writable() { return writable; },
    /** 給測試：讓目前頁面改用（或重新讀）localStorage 進度 */
    _reload() { status = "new"; writable = true; data = empty(); const t = window.__TEST_CONFIG; if (t) t.progress = true; load(); },
  };
})();
