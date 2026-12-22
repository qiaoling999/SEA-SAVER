// RC3.2：畢展候選版本的針對性檢查（真實瀏覽器）
// 用法：cd tests && node rc32-check.mjs [--only 名稱] [--shots 目錄] [--verbose]
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg("--shots", null) ? path.resolve(arg("--shots")) : null, ONLY = arg("--only", null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (process.argv.includes("--verbose")) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const section = (name, title) => { if (ONLY && !ONLY.split(",").some(o => name.includes(o))) return false; console.log(title); return true; };
const shot = async (pg, n, sel) => { if (!SHOTS) return; if (sel) await pg.locator(sel).first().screenshot({ path: path.join(SHOTS, n) }); else await pg.screenshot({ path: path.join(SHOTS, n) }); };

async function open({ vp = { width: 1366, height: 768 }, cfg = "", speed = 20, store = null } = {}) {
  const ctx = await browser.newContext({ viewport: vp });
  if (store) await ctx.addInitScript({ content: `try{localStorage.setItem(${J(store.key)}, ${J(store.value)})}catch(e){}` });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:${speed}${cfg}};` });
  await ctx.addInitScript({ path: path.join(here, "lib/driver.js") });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.join(root, "index.html")); await sleep(300);
  return { ctx, pg, errs };
}
const B = (pg, t) => pg.click(`#btn-cards [data-btn="${t}"]`);
const idle = async pg => { const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(40); if (await pg.isVisible("#btn-continue")) await pg.evaluate(() => document.getElementById("btn-continue").click()); if (!(await pg.evaluate(() => running))) break; } await sleep(200); };
const runIt = async pg => { await pg.click("#btn-run"); await idle(pg); };
const snap = pg => pg.evaluate(() => SeaTutorial.snapshot());
const coachText = pg => pg.evaluate(() => { const c = document.getElementById("coach"); return c && !c.hidden ? c.innerText.replace(/\s+/g, " ") : ""; });

// ======================= A1 卸載圖 =======================
if (section("unload", "A1. 卸載指令卡：所有地方都是 SEA_SAVER_unload_RC3.2.webp")) {
  const { ctx, pg, errs } = await open();
  await pg.evaluate(() => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel("1-2"); }); await sleep(500);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await B(pg, "unload"); await sleep(100);
  const r = await pg.evaluate(() => {
    const all = [...document.querySelectorAll("img")].filter(i => /unload/i.test(i.getAttribute("src") || ""));
    return { n: all.length, bad: all.filter(i => !/rc3\/cards\/SEA_SAVER_unload_RC3\.2\.webp/.test(i.src)).map(i => i.src), loaded: all.filter(i => i.complete && i.naturalWidth).map(i => [i.naturalWidth, i.naturalHeight]),
      card: document.querySelector('#btn-cards [data-btn="unload"]').getAttribute("aria-label") || document.querySelector('#btn-cards [data-btn="unload"] img').alt, text: document.querySelector('#btn-cards [data-btn="unload"]').innerText.trim() };
  });
  ok(r.n >= 3 && r.bad.length === 0, `指令卡、程式排列區、舊卡牌按鈕都用新卸載圖 ${J(r)}`);
  ok(r.loaded.length > 0 && r.loaded.every(([w, h]) => w === 400 && h === 460), "新卸載圖 400×460 載入成功");
  ok(/卸載/.test(r.card) && r.text === "", "保留無障礙名稱「卸載」，沒有另外加文字標籤");
  await pg.evaluate(() => SeaPractice.open("loop")); await sleep(200);
  await shot(pg, "unload-card.png", "#btn-cards");
  await pg.evaluate(() => SeaPractice.close("t"));
  const asset = fs.statSync(path.join(root, "assets/rc3/cards/SEA_SAVER_unload_RC2.webp")).isFile();
  ok(asset, "歷史素材 SEA_SAVER_unload_RC2.webp 保留");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= B1 自主出航 =======================
if (section("launch", "B1. 自主出航：新手出航／立即出航")) {
  // 新手出航
  let o = await open({ cfg: ",launch:true,progress:true,story:true,tutorials:true", vp: { width: 1024, height: 768 } });
  await o.pg.click("#home-start"); await sleep(300);
  let r = await o.pg.evaluate(() => ({ dlg: SeaLaunch.isOpen(), story: SeaStory.isOpen(), title: document.getElementById("launch-title").textContent, opts: [...document.querySelectorAll(".launch-opt")].map(b => b.innerText.replace(/\s+/g, " ")) }));
  ok(r.dlg && !r.story && r.title === "船長，準備好出航了嗎？", `第一次按 START：只出現出航選擇（故事還沒播） ${J(r)}`);
  ok(J(r.opts) === J(["🧭 新手出航 跟著船長學習操作，完成第一個海洋任務！", "🚤 立即出航 自己探索操作方式，開始海洋救援任務！"]), "兩個選項的文字");
  await shot(o.pg, "launch.png");
  await o.pg.click("#launch-guided"); await sleep(300);
  r = await o.pg.evaluate(() => ({ dlg: SeaLaunch.isOpen(), story: SeaStory.isOpen(), launch: SeaProgress.data.launch, screen: document.querySelector("#level-screen").hidden === false || document.body.dataset.screen }));
  ok(!r.dlg && r.story && r.launch === "guided", `新手出航：接著播放可跳過的故事，選擇記在本機 ${J(r)}`);
  await o.pg.click("#story-skip"); await sleep(150);
  await o.pg.evaluate(() => enterSelectedLevel("1-1")); await sleep(600);
  let s = await snap(o.pg);
  ok(s.guide.status === "active" && s.guide.showing === 1, `新手出航進入 1-1：新手教學從第 1 步開始 ${J({ st: s.guide.status, sh: s.guide.showing })}`);
  ok(/拯救清理港/.test(await coachText(o.pg)), "1-1 第一張教學卡帶有海域故事「拯救清理港」（不另外跳一張卡）");
  await shot(o.pg, "guided-1-1.png");
  await o.pg.evaluate(() => setMainScreen("home")); await o.pg.click("#home-start"); await sleep(200);
  ok(!(await o.pg.evaluate(() => SeaLaunch.isOpen())), "選過之後再按 START 不再詢問");
  ok(o.errs.length === 0, `沒有頁面錯誤 ${o.errs.join(" ")}`);
  await o.ctx.close();
  // 立即出航
  o = await open({ cfg: ",launch:true,progress:true,story:true,tutorials:true" });
  await o.pg.click("#home-start"); await sleep(200); await o.pg.click("#launch-quick"); await sleep(700);
  r = await o.pg.evaluate(() => ({ lv: LEVEL.id, game: !document.getElementById("game-screen").hidden, story: SeaStory.isOpen(), launch: SeaProgress.data.launch, skipped: SeaProgress.data.tutSkipped, storySeen: SeaProgress.data.story,
    unl: [...unlockedLevelIds].sort(), done: [...completedLevelIds], guide: SeaTutorial.snapshot().guide.status, coach: SeaTutorial.snapshot().current }));
  ok(r.lv === "1-1" && r.game && !r.story && r.launch === "quick", `立即出航：直接進入 1-1，不播故事 ${J(r)}`);
  ok(r.guide === "skipped" && !(r.coach || "").startsWith("guide-1-1:"), "立即出航：1-1 主流程教學不出現（記為跳過）");
  ok(J(r.unl) === J(["1-1"]) && r.done.length === 0, "立即出航不解鎖其他關卡");
  await o.pg.click("#more-btn"); await o.pg.click("#menu-review"); await sleep(200);
  const rv = await o.pg.evaluate(() => ({ open: !document.getElementById("tut-review").hidden, items: [...document.querySelectorAll("#tut-review .tut-item")].map(e => e.textContent.trim().slice(0, 12)) }));
  ok(rv.open && rv.items.length > 0, `立即出航仍可開「教學回顧」（可重看 1-1 基本操作） ${J(rv)}`);
  await o.pg.evaluate(() => SeaTutorial.closeReview());
  await o.pg.evaluate(() => SeaPractice.open("loop")); await sleep(200);
  ok(await o.pg.evaluate(() => SeaPractice.isOpen()), "立即出航仍可開互動練習");
  await o.pg.evaluate(() => SeaPractice.close("t"));
  // 第一次拾取後仍介紹貨艙（情境教學照常）
  await o.ctx.close();
  // 已有進度的舊存檔：不詢問、進度保留
  const oldSave = JSON.stringify({ v: 1, completed: ["1-1", "1-2"], unlocked: ["1-1", "1-2", "1-3"], badges: [], ending: false, best: { "1-1": { turns: 3 } }, bonus: {}, story: true, tutSkipped: [], savedAt: 1 });
  o = await open({ cfg: ",launch:true,progress:true", store: { key: "seasaver.progress.v1", value: oldSave } });
  await o.pg.click("#home-start"); await sleep(200);
  r = await o.pg.evaluate(() => ({ dlg: SeaLaunch.isOpen(), done: [...completedLevelIds].sort(), unl: [...unlockedLevelIds].sort(), launch: SeaProgress.data.launch }));
  ok(!r.dlg && J(r.done) === J(["1-1", "1-2"]) && J(r.unl) === J(["1-1", "1-2", "1-3"]), `RC3.1 舊存檔（沒有出航欄位）：進度保留、不再詢問 ${J(r)}`);
  await o.pg.reload(); await sleep(300);
  ok(J(await o.pg.evaluate(() => [...completedLevelIds].sort())) === J(["1-1", "1-2"]), "重新整理後進度仍在");
  await o.ctx.close();
  // 教師模式不詢問
  o = await open({ cfg: ",launch:true,progress:true" });
  await o.pg.evaluate(() => enterTeacherMode()); await o.pg.evaluate(() => setMainScreen("home")); await o.pg.click("#home-start"); await sleep(200);
  ok(!(await o.pg.evaluate(() => SeaLaunch.isOpen())), "教師模式按 START 不詢問，直接到海洋教學中心");
  await o.ctx.close();
  // 390：沒有橫向捲動
  o = await open({ cfg: ",launch:true,progress:true", vp: { width: 390, height: 844 } });
  await o.pg.click("#home-start"); await sleep(200);
  r = await o.pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, b: [...document.querySelectorAll(".launch-opt")].map(e => Math.round(e.getBoundingClientRect().right)) }));
  ok(r.sw <= r.w && r.b.every(x => x <= 390), `390：出航選擇沒有橫向捲動 ${J(r)}`);
  await shot(o.pg, "launch-390.png");
  await o.ctx.close();
}

// ======================= A2／B2／B3 教學 =======================
if (section("guide", "A2／B2. 新手教學：比較結果不指向停用的復原；做到了就自動往下")) {
  const { ctx, pg, errs } = await open({ cfg: ",tutorials:true", vp: { width: 1024, height: 768 } });
  await pg.evaluate(() => { onboardingShown = true; enterSelectedLevel("1-1"); }); await sleep(500);
  ok((await snap(pg)).guide.showing === 1, "第 1 步：歡迎");
  await B(pg, "forward"); await sleep(250);
  let s = await snap(pg);
  ok(s.guide.showing === 2 && s.guide.auto.includes(1), `已經加入指令：第 1 步自動完成，停在第 2 步「船頭與作業格」（船頭與作業格仍要看） ${J({ sh: s.guide.showing, auto: s.guide.auto })}`);
  const vis = await pg.evaluate(() => { const r = el => { const b = document.querySelector(el).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }; return { ship: r("#board .ship-img"), work: r("#board .cell.work-side") }; });
  ok(vis.ship && vis.work, `第 2 步：小船與作業格都在畫面內 ${J(vis)}`);
  const ws = await pg.evaluate(() => { const c = getComputedStyle(document.querySelector("#board .cell.work-side"), "::before"); return { border: c.borderTopStyle + " " + c.borderTopWidth, bg: c.backgroundColor, anim: c.animationName }; });
  ok(/dashed 3(\.5)?px/.test(ws.border) && ws.bg !== "rgba(0, 0, 0, 0)" && ws.anim === "none", `作業格：較粗的虛線＋淡黃底，不閃爍 ${J(ws)}`);
  await shot(pg, "guide-step2.png");
  await pg.evaluate(() => SeaTutorial.act("ok")); await sleep(200);
  s = await snap(pg); ok(s.guide.showing === 4 && s.guide.auto.includes(3), `按「下一步」後：第 3 步（加入指令）已經做到、自動完成，直接到第 4 步 ${J({ sh: s.guide.showing, auto: s.guide.auto })}`);
  await B(pg, "turnLeft"); await sleep(250);
  s = await snap(pg); ok(s.guide.showing === 5, `再加一個指令：第 4 步自動完成，到第 5 步 RUN（${s.guide.showing}）`);
  await runIt(pg); await sleep(300);
  s = await snap(pg);
  const c6 = await pg.evaluate(() => ({ undoDisabled: document.getElementById("pt-undo").disabled, ring: (() => { const r = document.getElementById("coach-ring"); return r && !r.hidden ? r.getBoundingClientRect() : null; })(), ship: document.querySelector("#board .ship-img").getBoundingClientRect() }));
  const t6 = await coachText(pg);
  ok(s.guide.showing === 6 && /小船現在的位置/.test(t6) && !/復原/.test(t6), `第 6 步：說明結果與小船現在的位置，不提停用的復原 ${t6.slice(0, 90)}`);
  ok(c6.undoDisabled, "RUN 剛結束：復原確實是停用的");
  ok(!c6.ring || (Math.abs((c6.ring.left + c6.ring.width / 2) - (c6.ship.left + c6.ship.width / 2)) < 40), "第 6 步的框線指向小船（不是復原按鈕）");
  await shot(pg, "guide-step6.png");
  await B(pg, "forward"); await sleep(250);
  s = await snap(pg);
  ok(s.guide.showing === 7 && s.guide.auto.includes(6), `開始排下一段程式：第 6 步自動完成，不必按「下一步」 ${J({ sh: s.guide.showing, auto: s.guide.auto })}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
  // 復原提示只在真的能用時出現
  const o = await open({ cfg: ",tutorials:true" });
  await o.pg.evaluate(() => { onboardingShown = true; enterSelectedLevel("1-1"); }); await sleep(400);
  await o.pg.evaluate(() => SeaTutorial.act("skip")); await sleep(100);
  await B(o.pg, "forward"); await B(o.pg, "turnLeft"); await B(o.pg, "forward"); await sleep(250);
  ok(!(await snap(o.pg)).seen.includes("tip-undo"), "只是加入指令：不介紹復原");
  await o.pg.click('#program [data-path="1"]'); await o.pg.click("#pt-del"); await sleep(300);
  let u = await o.pg.evaluate(() => ({ cur: SeaTutorial.snapshot().current, undo: !document.getElementById("pt-undo").disabled }));
  ok(u.cur === "tip-undo" && u.undo, `第一次修改程式（刪除）、復原可以按時才介紹復原 ${J(u)}`);
  const tu = await coachText(o.pg);
  ok(/復原/.test(tu) && /小船、貨艙不會改變/.test(tu), "提示說清楚：只復原程式編輯");
  await o.pg.evaluate(() => SeaTutorial.act("ok"));
  ok(o.errs.length === 0, `沒有頁面錯誤 ${o.errs.join(" ")}`);
  await o.ctx.close();
}

// ======================= B4 執行速度 =======================
if (section("speed", "B4. 執行速度：正常／快速——結果完全相同、快速仍看得到滑動")) {
  const runOnce = async (speedPref, lv, prog) => {
    const { ctx, pg, errs } = await open({ speed: 1 });
    await pg.evaluate(l => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, lv); await sleep(500);
    await pg.evaluate(() => { try { endTour(); } catch (e) {} });
    if (speedPref === "fast") { await pg.click("#more-btn"); await pg.click("#menu-speed"); await pg.keyboard.press("Escape"); }
    for (const t of prog) await B(pg, t);
    const res = await pg.evaluate(async () => {
      const t0 = performance.now(), tops = [];
      document.getElementById("btn-run").click();
      while (running || performance.now() - t0 < 100) { const cb = document.getElementById("btn-continue"); if (cb && cb.offsetParent) cb.click(); const e = document.querySelector("#board .ship-img"); if (e) tops.push(Math.round(e.getBoundingClientRect().left * 10 + e.getBoundingClientRect().top)); await new Promise(r => requestAnimationFrame(r)); if (performance.now() - t0 > 30000) break; }
      return { ms: Math.round(performance.now() - t0), distinct: new Set(tops).size, end: JSON.stringify([state.ship, state.bottles.map(b => [b.id, b.x, b.y, !!b.entangled]), state.cargo, state.turns, state.reefHits || 0]), speed: speedPref, rs: runSpeed };
    });
    ok(errs.length === 0, `${lv} ${speedPref}：沒有頁面錯誤 ${errs.join(" ")}`);
    await ctx.close();
    return res;
  };
  for (const [lv, prog] of [["2-3", ["forward", "forward", "turnLeft", "forward"]], ["3-2", ["forward", "forward", "turnRight", "forward", "forward"]]]) {
    const n = await runOnce("normal", lv, prog), f = await runOnce("fast", lv, prog);
    ok(n.end === f.end, `${lv}：正常與快速的結果完全相同（船、海廢、貨艙、回合、撞礁）`);
    ok(f.ms < n.ms * 0.8, `${lv}：快速比較快（正常 ${n.ms}ms，快速 ${f.ms}ms）`);
    ok(f.distinct >= 8, `${lv}：快速模式小船仍然是滑動（${f.distinct} 個位置，不是瞬移）`);
  }
  // 偏好保存、執行中切換下一次才生效
  const { ctx, pg } = await open({ cfg: ",prefs:true", speed: 1 });
  await pg.evaluate(() => { onboardingShown = true; enterSelectedLevel("1-1"); }); await sleep(300); await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await pg.click("#more-btn"); await pg.click("#menu-speed");
  let m = await pg.evaluate(() => ({ txt: document.getElementById("menu-speed").innerText, pref: speedPref, ls: localStorage.getItem("seasaver.prefs.v1") }));
  ok(/快速/.test(m.txt) && m.pref === "fast" && /fast/.test(m.ls), `「更多」裡切換成快速，保存偏好 ${J(m)}`);
  await pg.keyboard.press("Escape");
  await B(pg, "forward"); await B(pg, "forward");
  await pg.evaluate(() => document.getElementById("btn-run").click()); await sleep(60);
  await pg.evaluate(() => setSpeedPref("normal"));
  const during = await pg.evaluate(() => runSpeed);
  ok(during === 0.55, `執行中改回正常：這次 RUN 仍是快速（${during}），下一次才生效`);
  await idle(pg);
  await pg.reload(); await sleep(300);
  ok(await pg.evaluate(() => speedPref) === "normal", "重新整理後保留最後的偏好");
  await ctx.close();
}

// ======================= C 回饋、筆記、護照、結局 =======================
if (section("motivation", "C2～C5. 船長回饋、冒險筆記、能力護照、學習回顧、結局")) {
  const { ctx, pg, errs } = await open({ cfg: ",progress:true" });
  await pg.evaluate(() => { onboardingShown = true; SeaProgress.clear(); LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel("1-2"); }); await sleep(400);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  // 一次 RUN 最多一句船長回饋
  await B(pg, "forward"); await B(pg, "forward"); await B(pg, "forward"); await B(pg, "forward"); await B(pg, "forward");
  await runIt(pg);
  const caps = await pg.evaluate(() => document.querySelectorAll("#hint .cap-say").length);
  ok(caps <= 1, `一次 RUN 最多一句船長回饋（${caps}）`);
  // 冒險筆記：只有一般完成
  const notes = async setup => pg.evaluate(s => {
    state.loopsValid = s.loop ? 1 : 0; state.waitCount = s.wait ? 1 : 0; state.untangles = s.untangle ? 1 : 0;
    records.predictions = s.pred ? [{ no: 1, status: "answered", match: true }] : s.predWrong ? [{ no: 1, status: "answered", match: false }] : [];
    state.completed = true; state.completedAtRun = 1; state.completedStats = { turns: 3, swaps: s.wait ? 1 : 0, execs: 5 }; openSettlement();
    const li = [...document.querySelectorAll("#settle-notes li")].map(e => e.textContent);
    document.getElementById("settle-dlg").hidden = true; return li;
  }, setup).catch(e => ["ERR " + e.message]);
  let li = await notes({});
  ok(J(li) === J(["你透過安排小船的行動，完成了海洋清理任務。"]), `沒有其他紀錄：只有一般的完成句 ${J(li)}`);
  li = await notes({ predWrong: true });
  ok(li.length === 1, "預判答錯：不寫預判筆記（仍正常通關）");
  await pg.evaluate(l => enterSelectedLevel(l), "2-3"); await sleep(300); await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  li = await notes({ loop: true, pred: true, wait: true, untangle: true });
  ok(li.length === 5 && /迴圈/.test(li[1]) && /預判/.test(li[2]) && /等待/.test(li[3]) && /纏繞/.test(li[4]), `迴圈、預判一致、等待、解纏：各一句 ${J(li)}`);
  ok(!li.join("").match(/精熟|具備|能力已/), "不宣稱已具備未經評量的能力");
  await pg.evaluate(() => { state.loopsValid = 1; state.waitCount = 1; state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 3, swaps: 1, execs: 5 }; openSettlement(); }); await sleep(200);
  await shot(pg, "settle-notes.png");
  await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; });
  // 徽章與學習回顧：完成 Level 1 五關
  await pg.evaluate(() => { LEVEL_ORDER.slice(0, 4).forEach(x => completedLevelIds.add(x)); enterSelectedLevel("1-5"); }); await sleep(300);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 4, swaps: 0, execs: 6 }; openSettlement(); }); await sleep(200);
  const bd = await pg.evaluate(() => document.getElementById("settle-badge").innerText + "｜" + document.getElementById("settle-think").innerText);
  ok(/航線規劃家/.test(bd) && /序列・方向・分類・迴圈/.test(bd) && /想一想：如果調整指令的順序/.test(bd), `Level 1 完成：航線規劃家＋學習重點＋思考回顧 ${bd.replace(/\s+/g, " ")}`);
  // RC3.2-A2：一打開就看得到徽章（不必捲動）；順序：祝賀 → 徽章 → 冒險筆記 → 統計 → 額外挑戰與回顧
  const ord = await pg.evaluate(() => { const t = id => document.getElementById(id).getBoundingClientRect().top; const b = document.getElementById("settle-badge").getBoundingClientRect(), d = document.querySelector("#settle-dlg > .dlg");
    return { badgeBottom: Math.round(b.bottom), vh: innerHeight, scrollTop: d.scrollTop, order: [t("settle-title"), t("settle-badge"), t("settle-notes"), t("stat-turns"), t("settle-think")].every((v, i, a) => i === 0 || v > a[i - 1]), actions: Math.round(document.getElementById("settle-next").getBoundingClientRect().bottom) }; });
  ok(ord.order && ord.scrollTop === 0 && ord.badgeBottom <= ord.vh - 70 && ord.actions <= ord.vh, `1366×768：不必捲動就看到徽章，按鈕也在畫面內；順序正確 ${J(ord)}`);
  await shot(pg, "settle-badge-reflect.png");
  await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; setMainScreen("levels"); }); await sleep(200);
  const pp = await pg.evaluate(() => [...document.querySelectorAll(".area-passport")].map(e => e.closest(".sea-area").dataset.tier + ":" + e.innerText.replace(/\s+/g, " ")));
  ok(pp.length === 1 && /^1:.*航線規劃家.*序列/.test(pp[0]), `關卡地圖：只有已取得的徽章顯示能力護照 ${J(pp)}`);
  await shot(pg, "map-passport.png");
  await pg.evaluate(() => enterTeacherMode()); await sleep(150);
  ok(await pg.evaluate(() => document.querySelectorAll(".area-passport").length === 0), "教師地圖不顯示能力護照");
  await pg.evaluate(() => leaveTeacherMode()); await sleep(150);
  // 只完成 3-5 不會觸發最終結局；15 關全部完成才會
  await pg.evaluate(() => { completedLevelIds.clear(); completedLevelIds.add("1-1"); enterSelectedLevel("3-5"); }); await sleep(300);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 4, swaps: 0, execs: 6 }; openSettlement(); }); await sleep(1500);
  ok(!(await pg.evaluate(() => { const d = document.getElementById("ending-dlg"); return d && !d.hidden; })), "只完成 3-5：不出現最終結局");
  await pg.evaluate(() => { document.getElementById("settle-dlg").hidden = true; LEVEL_ORDER.slice(0, 14).forEach(x => completedLevelIds.add(x)); enterSelectedLevel("3-5"); }); await sleep(300);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 4, swaps: 0, execs: 6 }; openSettlement(); }); await sleep(1600);
  const en = await pg.evaluate(() => { const d = document.getElementById("ending-dlg"); return d && !d.hidden ? d.innerText.replace(/\s+/g, " ") : ""; });
  ok(/謝謝你，海洋守護者！/.test(en) && /觀察、規劃與修正/.test(en) && /想得開，解得來！/.test(en) && /守護海洋的行動才剛剛開始/.test(en), `15 關全部完成：最終結局文字 ${en.slice(0, 120)}`);
  await shot(pg, "ending.png");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= A4 平板程式區 =======================
if (section("track", "A4. 1024×768 Level 3 程式區（沿用 RC3.1）")) {
  const { ctx, pg, errs } = await open({ vp: { width: 1024, height: 768 } });
  await pg.evaluate(() => { onboardingShown = true; LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel("3-2"); }); await sleep(500);
  await pg.evaluate(() => { try { endTour(); } catch (e) {} });
  for (const t of ["forward", "turnLeft", "forward", "pickup", "turnRight", "forward", "unload", "forward"]) await B(pg, t);
  await sleep(150);
  const t = await pg.evaluate(() => { const tr = document.getElementById("program"); return { rows: new Set([...tr.children].map(k => Math.round(k.getBoundingClientRect().top))).size, scroll: tr.scrollHeight - tr.clientHeight, run: Math.round(document.getElementById("btn-run").getBoundingClientRect().bottom), sw: document.documentElement.scrollWidth }; });
  ok(t.rows === 1 && t.scroll <= 1 && t.run <= 768 && t.sw <= 1024, `8 個指令一行、無內部捲動、RUN 在畫面內 ${J(t)}`);
  await shot(pg, "track-1024-l3.png");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ======================= D 展場網路 =======================
if (section("fonts", "D. 展場網路很慢：Google 字型不回應時，首頁仍然馬上出現")) {
  const ctx = await browser.newContext();
  await ctx.route("**/fonts.googleapis.com/**", () => {});   // 永遠不回應
  await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:20};" });
  const pg = await ctx.newPage(); const t0 = Date.now();
  pg.goto("file://" + path.join(root, "index.html")).catch(() => {});
  const ms = await pg.waitForSelector("#home-start", { state: "visible", timeout: 15000 }).then(() => Date.now() - t0).catch(() => -1);
  ok(ms >= 0 && ms < 5000, `字型連線卡住時，首頁 ${ms}ms 出現（不被字型擋住）`);
  await ctx.close();
}

await browser.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
console.log("結果：全部通過");
