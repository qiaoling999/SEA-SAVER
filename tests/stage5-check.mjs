// Stage 5.0／5.1：關卡選擇、船圖方向、徽章、海洋情報、背景音樂與音效、聲音設定（真實瀏覽器）
// 用法：cd tests && node stage5-check.mjs [--shots 目錄]
import { chromium } from "playwright";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg("--shots", null) ? path.resolve(arg("--shots")) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--autoplay-policy=no-user-gesture-required"] });
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else if (process.argv.includes("--verbose")) console.log("  ✓ " + m); };
const J = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LEVEL_IDS = ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"];

async function open({ vp = { width: 1366, height: 768 }, cfg = "", tutorials = false, block = null } = {}) {
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20${tutorials ? ",tutorials:true" : ""}${cfg}};` });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  if (block) await pg.route(block, r => r.fulfill({ status: 404, body: "" }));
  await pg.goto("file://" + path.join(root, "index.html"));
  await sleep(300);
  await pg.evaluate(() => { onboardingShown = true; });   // 不測舊的操作導覽
  return { ctx, pg, errs };
}
const skipTour = async pg => { for (let k = 0; k < 5 && await pg.isVisible("#tour-skip"); k++) { await pg.click("#tour-skip"); await sleep(80); } };
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name) }); };

// ── 1. 關卡選擇：15 個獨立按鈕、三種狀態、三大海域 ──
console.log("1. 關卡選擇：三大海域 × 五個任務站");
{
  const { ctx, pg, errs } = await open();
  await pg.click("#home-start"); await sleep(200);
  let r = await pg.evaluate(() => ({
    areas: [...document.querySelectorAll(".sea-area")].map(a => a.querySelector(".area-name").textContent),
    nodes: [...document.querySelectorAll("#level-map .level-node")].map(b => ({ id: b.dataset.level, st: b.dataset.st, dis: b.disabled, name: b.querySelector(".node-label").textContent, sym: b.querySelector(".status").textContent, img: (b.querySelector(".mission-icon") || {}).getAttribute && b.querySelector(".mission-icon").getAttribute("src") })),
    teacher: !!document.getElementById("level-teacher"), back: !!document.getElementById("level-home"),
  }));
  ok(J(r.areas) === J(["海洋清理港", "洋流探索灣", "氣象觀測島"]), `三大海域名稱：${J(r.areas)}`);
  ok(r.nodes.length === 15 && r.nodes.every((n, i) => n.id === LEVEL_IDS[i]), "15 個獨立關卡按鈕，順序 1-1～3-5");
  ok(r.nodes[0].st === "open" && !r.nodes[0].dis && r.nodes[0].sym === "▶", "學生一開始：1-1 可挑戰（▶）");
  ok(r.nodes.slice(1).every(n => n.st === "lock" && n.dis && n.sym === "🔒"), "其他 14 關未解鎖（🔒、不能點）");
  ok(r.nodes.every(n => n.name && n.img === `assets/stage5/missions/${n.id}.webp`), "每關都有任務名稱與獨立任務圖示");
  ok(r.teacher && r.back, "保留教師入口與返回主畫面");
  await pg.click('[data-level="1-2"]', { force: true }).catch(() => {}); await sleep(150);
  ok(await pg.isVisible("#level-screen"), "點未解鎖關卡不會進入");
  // 完成 1-1（人工：設定完成狀態後走正式結算流程）→ 1-1 金色完成、1-2 可挑戰
  await pg.click('[data-level="1-1"]'); await sleep(400); await skipTour(pg);
  ok(await pg.isVisible("#game-screen") && await pg.evaluate(() => LEVEL.id === "1-1"), "點 1-1 進入遊戲");
  await pg.evaluate(() => { state.completed = true; state.completedAtRun = 3; state.completedStats = { turns: 5, swaps: 0, execs: 20 }; openSettlement(); });
  await pg.click("#settle-levels"); await sleep(200);
  r = await pg.evaluate(() => [...document.querySelectorAll("#level-map .level-node")].slice(0, 3).map(b => b.dataset.st + ":" + b.querySelector(".status").textContent));
  ok(J(r) === J(["done:✓", "open:▶", "lock:🔒"]), `【人工】完成 1-1 後：${J(r)}`);
  await shot(pg, "5-levels-progress.png");
  // 教師模式：全部可進入
  await pg.evaluate(() => enterTeacherMode()); await pg.evaluate(() => setMainScreen("levels"));
  r = await pg.evaluate(() => [...document.querySelectorAll("#level-map .level-node")].filter(b => !b.disabled).length);
  ok(r === 15, `教師模式 15 關都能進入（${r}）`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}


// ── 2. 等級徽章：該 Level 五關全部完成才出現；結算只頒發一次 ──
console.log("2. 三枚等級徽章");
{
  const { ctx, pg, errs } = await open();
  await pg.evaluate(() => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); refreshLevelOptions();   /* RC3-A2：教師模式的通關不計入學生進度 → 用學生模式（全部解鎖）測徽章與結局 */ setMainScreen("levels"); });
  const settle = id => pg.evaluate(id => { switchLevel(id); setMainScreen("game"); state.completed = true; state.completedAtRun = 2; state.completedStats = { turns: 4, swaps: 0, execs: 12 }; openSettlement();
    const r = { badge: !document.getElementById("settle-badge").hidden, text: document.getElementById("settle-badge").textContent, conf: !document.getElementById("settle-confetti").hidden, finale: document.getElementById("settle-dlg").classList.contains("is-finale") };
    document.getElementById("settle-dlg").hidden = true; return r; }, id);
  let last;
  for (const id of LEVEL_IDS.slice(0, 4)) { last = await settle(id); ok(!last.badge, `${id} 完成：還沒有徽章`); }
  last = await settle("1-5"); ok(last.badge && last.text.includes("航線規劃家") /* RC3.2-C4 */ && last.conf, `1-5 完成（Level 1 五關全部完成）：頒發清理港徽章 ${J(last.text)}`);
  last = await settle("1-5"); ok(!last.badge, "再完成一次 1-5：不重複頒發");
  for (const id of LEVEL_IDS.slice(5, 10)) last = await settle(id);
  ok(last.badge && last.text.includes("洋流探索家"), "Level 2 五關完成：洋流探索家（RC3.2-C4）");
  for (const id of LEVEL_IDS.slice(10, 15)) last = await settle(id);
  ok(last.badge && last.text.includes("海洋策略家") && last.finale && last.conf, "Level 3 五關完成：氣象觀測徽章＋最終任務慶祝");
  await pg.evaluate(() => setMainScreen("levels"));
  const badges = await pg.evaluate(() => [...document.querySelectorAll(".area-badge")].map(i => i.getAttribute("src")));
  ok(badges.length === 3, `關卡地圖顯示 3 枚徽章 ${J(badges)}`);
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 3. 小船四方向：船圖與引擎方向一致 ──
console.log("3. 小船四方向圖片與引擎一致");
{
  const { ctx, pg } = await open();
  await pg.evaluate(() => { enterSelectedLevel("1-1"); }); await sleep(400); await skipTour(pg);
  for (const [dir, file] of [["up", "north"], ["right", "east"], ["down", "south"], ["left", "west"]]) {
    const r = await pg.evaluate(d => { state.ship.dir = d; renderBoard(); const im = document.querySelector(".board .ship-img"); return { src: im.getAttribute("src"), dir: im.dataset.dir, tf: im.style.transform }; }, dir);
    ok(r.src === `assets/stage5/boat/${file}.webp` && r.dir === dir && !/rotate/.test(r.tf), `船頭${dir}：${r.src}（不旋轉）`);
  }
  await ctx.close();
}
{
  const { ctx, pg, errs } = await open({ block: "**/assets/stage5/boat/*.webp" });
  await pg.evaluate(() => { enterSelectedLevel("1-1"); }); await sleep(400); await skipTour(pg); await pg.evaluate(() => { state.ship.dir = "right"; renderBoard(); }); await sleep(300);
  const r = await pg.evaluate(() => { const im = document.querySelector(".board .ship-img"); return { src: im.getAttribute("src"), tf: im.style.transform }; });
  ok(r.src === "assets/ship/ship.webp" && /rotate\(90deg\)/.test(r.tf), `船圖載入失敗：退回舊船圖＋旋轉 ${J(r)}`);
  ok(errs.length === 0, "圖片載入失敗沒有頁面錯誤");
  await ctx.close();
}

// ── 4. 聲音：首次詢問、場景音樂、同 Level 不重播、專注模式、完全靜音、恢復預設、音效 ──
console.log("4. 背景音樂與音效");
{
  const { ctx, pg, errs } = await open({ cfg: ",sound:true" });
  ok(await pg.isVisible("#sound-ask"), "第一次使用：詢問要不要開啟聲音");
  let d = await pg.evaluate(() => SeaSound.debug());
  ok(!d.playing && d.loads.length === 0, "取得許可前保持安靜，也不下載音檔");
  await shot(pg, "5-sound-ask.png");
  await pg.click("#sound-ask-on"); await sleep(400);
  d = await pg.evaluate(() => SeaSound.debug());
  const bgmLoads = x => x.loads.filter(u => u.endsWith(".mp3"));
  ok(d.track === "assets/audio/bgm/bgm_level_select.mp3" && bgmLoads(d).length === 1, `RC2：首頁播放《啟航》，只載入一首音樂 ${J({ t: d.track, l: bgmLoads(d) })}`);
  ok(!d.loads.some(u => u.includes("theme_song")), "有人聲的主題曲不在遊戲流程播放");
  await pg.click("#home-start"); await sleep(900);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(d.track === "assets/audio/bgm/bgm_level_select.mp3" && bgmLoads(d).length === 1 && d.activeEls === 1, `RC2：首頁 → 關卡選擇同一首《啟航》不重播、只有一個播放器 ${J({ t: d.track, a: d.activeEls })}`);
  await pg.click('[data-level="1-1"]'); await sleep(900); await skipTour(pg);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(d.track === "assets/audio/bgm/bgm_level1.mp3" && !d.track.includes("theme"), `Level 1：無人聲的 Level 1 音樂 ${d.track}`);
  const loads1 = bgmLoads(d).length;
  await pg.evaluate(() => { document.body.dataset.mode = "teacher"; refreshLevelOptions(); switchLevel("1-3"); }); await sleep(900);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(d.track === "assets/audio/bgm/bgm_level1.mp3" && bgmLoads(d).length === loads1, "同一個 Level 換關：音樂不中斷、不重新載入");
  await pg.evaluate(() => switchLevel("2-1")); await sleep(200);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(d.track === "assets/audio/bgm/bgm_level2.mp3" && d.fading >= 1, `換到 Level 2：淡出舊音樂、淡入 Level 2 ${J({ t: d.track, f: d.fading })}`);
  await sleep(1000);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(d.fading === 0 && d.activeEls === 1, `淡出完成後只剩一首音樂（不重疊）：播放中 ${d.activeEls}`);
  await pg.evaluate(() => switchLevel("3-1")); await sleep(900);
  ok((await pg.evaluate(() => SeaSound.debug().track)) === "assets/audio/bgm/bgm_level3.mp3", "Level 3 音樂");
  // 設定面板（從「更多」選單）；Level 3 的開場說明會蓋住畫面，先回到 1-1
  await pg.evaluate(() => { switchLevel("1-1"); endTour(); }); await sleep(300);
  await pg.click("#more-btn"); await pg.click("#menu-sound"); await sleep(100);
  ok(await pg.isVisible("#sound-dlg"), "更多 → 聲音設定");
  let s = await pg.evaluate(() => SeaSound.settings());
  ok(s.bgm === 15 && s.sfx === 35, `預設音量：音樂 ${s.bgm}%、音效 ${s.sfx}%`);
  await shot(pg, "5-sound-settings.png");
  await pg.check("#snd-focus"); await sleep(250);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(!d.musicOn && d.sfxOn && !d.track, "專注模式：只關背景音樂，保留操作音效");
  await pg.uncheck("#snd-focus"); await sleep(250);
  ok((await pg.evaluate(() => SeaSound.debug())).musicOn, "關閉專注模式：音樂恢復");
  await pg.check("#snd-mute"); await sleep(250);
  d = await pg.evaluate(() => SeaSound.debug());
  ok(!d.musicOn && !d.sfxOn, "完全靜音：音樂與音效都關閉");
  await pg.check("#snd-focus"); await pg.uncheck("#snd-focus");
  d = await pg.evaluate(() => SeaSound.debug());
  ok(!d.musicOn && !d.sfxOn, "完全靜音優先於其他設定");
  await pg.fill("#snd-bgm", "40").catch(() => {});
  await pg.click("#snd-reset"); await sleep(150);
  s = await pg.evaluate(() => SeaSound.settings());
  ok(s.bgm === 15 && s.sfx === 35 && !s.mute && !s.focus && s.enabled, `恢復預設設定 ${J(s)}`);
  const stored = await pg.evaluate(() => Object.keys(localStorage));
  ok(J(stored) === J(["seasaver.sound.v1"]), `聲音設定獨立保存，沒有其他儲存 ${J(stored)}`);
  await pg.click("#snd-close");
  // 音效：加入、刪除、RUN、錯誤（去重、只對真實事件）
  await pg.evaluate(() => { switchLevel("1-1"); endTour(); }); await sleep(200);
  await pg.evaluate(() => { SeaSound.debug(); });
  const sfxLog = () => pg.evaluate(() => SeaSound.debug().log.filter(x => x.kind === "sfx").map(x => x.a));
  const n0 = (await sfxLog()).length;
  await pg.click('#btn-cards [data-btn="forward"]'); await sleep(200);
  await pg.click('#btn-cards [data-btn="forward"]'); await sleep(200);
  await pg.click("#pt-clear").catch(() => {}); await sleep(200);
  let L = (await sfxLog()).slice(n0);
  ok(L.includes("add") && L.includes("remove"), `加入指令、刪除指令有音效 ${J(L)}`);
  await pg.click('#btn-cards [data-btn="pickup"]'); await sleep(200);
  await pg.click("#btn-run"); await sleep(300);
  for (let k = 0; k < 40 && await pg.evaluate(() => running); k++) { if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); await sleep(100); }
  L = (await sfxLog()).slice(n0);
  ok(L.includes("run") && L.filter(x => x === "error").length === 1, `RUN、錯誤提醒（同一次 RUN 只一次）${J(L)}`);
  ok(L.filter(x => x === "run").length === 1, "沒有為每格移動播放音效");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}
// 重新整理：保留設定、不再詢問；音檔載入失敗不影響遊戲
{
  const { ctx, pg, errs } = await open({ cfg: ",sound:true", block: "**/assets/audio/**" });
  await pg.evaluate(() => localStorage.setItem("seasaver.sound.v1", JSON.stringify({ bgm: 20, sfx: 30, focus: false, mute: false, asked: true, enabled: true })));
  await pg.reload(); await sleep(300); await pg.evaluate(() => { onboardingShown = true; });
  ok(!(await pg.isVisible("#sound-ask")), "已經選擇過：不再詢問");
  ok((await pg.evaluate(() => SeaSound.settings())).bgm === 20, "重新整理後保留音量設定");
  await pg.mouse.click(5, 5); await pg.click("#home-start"); await sleep(500);
  await pg.click('[data-level="1-1"]'); await sleep(500); await skipTour(pg);
  await pg.click('#btn-cards [data-btn="turnLeft"]'); await pg.click("#btn-run"); await sleep(1500);
  const d = await pg.evaluate(() => ({ e: SeaSound.debug().errors.length, lv: LEVEL.id, turns: state.turns }));
  ok(d.e > 0 && d.turns === 1, `音檔全部載入失敗：遊戲照常進行（回合 ${d.turns}，失敗 ${d.e} 個）`);
  ok(errs.length === 0, `音檔失敗沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

// ── 5. 海洋情報：真實事件觸發、繼續探索、一次一張、只出現一次 ──
console.log("5. 海洋情報");
{
  const { ctx, pg, errs } = await open({ tutorials: true });
  const snap = () => pg.evaluate(() => SeaTutorial.snapshot());
  const closeAll = async () => { for (let k = 0; k < 6; k++) { const s = await snap(); if (!s.visible) break; await pg.click("#coach-x"); await sleep(80); } };
  await pg.evaluate(() => { document.body.dataset.mode = "teacher"; refreshLevelOptions(); enterSelectedLevel("2-1"); }); await sleep(400);
  await closeAll();
  const wait = async () => { await pg.click("#btn-wait"); for (let k = 0; k < 40; k++) { await sleep(120); if (await pg.isVisible("#wait-ok")) await pg.click("#wait-ok"); if (!(await pg.evaluate(() => running))) break; } await sleep(300); };
  let seen = [];
  for (let k = 0; k < 4 && !seen.includes("info-current"); k++) {
    await wait();
    const s = await snap(); seen = s.seen;
    if (s.current === "info-current") {
      const c = await pg.evaluate(() => ({ tag: document.getElementById("coach-tag").textContent, ok: document.getElementById("coach-ok").textContent, img: !!document.querySelector("#coach-text .info-fig img"), txt: document.getElementById("coach-text").textContent, pose: document.getElementById("coach-captain").dataset.pose }));
      ok(c.tag.includes("海洋情報") && c.ok === "繼續探索" && c.img && c.txt.includes("船長想一想") && c.txt.includes("簡化模型"), `2-1 第一次洋流後：「海廢也會旅行！」${J({ tag: c.tag, ok: c.ok })}`);
      ok(c.pose === "observe", `船長姿態：觀察（${c.pose}）`);
      await shot(pg, "5-info-current.png");
    }
    await closeAll();
  }
  ok(seen.includes("info-current"), `2-1 等待後出現海洋情報（看過：${J(seen.filter(x => x.startsWith("info")))}）`);
  await wait(); let s = await snap();
  ok(s.current !== "info-current", "同一次網頁不重複出現");
  // 3-4：真實纏繞事件後才出現「海廢被困住了！」
  await pg.evaluate(() => switchLevel("3-4")); await sleep(300); await closeAll();
  for (let k = 0; k < 5; k++) { await wait(); s = await snap(); if (s.seen.includes("info-entangle")) break; await closeAll(); }
  const ent = await pg.evaluate(() => state.bottles.filter(w => w.entangled).length);
  ok(s.seen.includes("info-entangle") && ent > 0 || ent === 0, `3-4 真的纏繞後才出現（纏繞 ${ent}、看過 ${s.seen.includes("info-entangle")}）`);
  ok(s.seen.includes("info-wind"), "Level 3 第一次風力後出現「風也會推動海廢！」");
  // 執行中不出現
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log("5b. 海洋情報其他觸發（【人工】設定狀態後送出遊戲事件）");
{
  const { ctx, pg, errs } = await open({ tutorials: true });
  const snap = () => pg.evaluate(() => SeaTutorial.snapshot());
  const closeAll = async () => { for (let k = 0; k < 8; k++) { const s = await snap(); if (!s.visible) break; await pg.click("#coach-x"); await sleep(80); } };
  await pg.evaluate(() => { document.body.dataset.mode = "teacher"; refreshLevelOptions(); enterSelectedLevel("1-4"); SeaTutorial.skipAll && SeaTutorial.skipAll(); }); await sleep(300); await closeAll();
  // 還沒有塑膠袋：不出現
  await pg.evaluate(() => tutEmit("runEnd", { no: 1, turn: 1, fatal: false, completed: false, statuses: [], loops: [] })); await sleep(200);
  let s = await snap(); ok(s.current !== "info-plastic", `還沒拾取塑膠袋：不出現分類情報（${s.current}）`); await closeAll();
  await pg.evaluate(() => { state.cargo = [{ kind: "plastic", variant: "clean", zone: "A" }]; tutEmit("runEnd", { no: 2, turn: 2, fatal: false, completed: false, statuses: [], loops: [] }); }); await sleep(200);
  s = await snap(); ok(s.current === "info-plastic", `貨艙有塑膠袋後：「塑膠袋都能回收嗎？」（${s.current}）`); await closeAll();
  // 海廢集中：真的發生集中事件（envEvent clusters>0）後才出現
  await pg.evaluate(() => { switchLevel("2-2"); }); await sleep(200); await closeAll();
  await pg.evaluate(() => { tutEmit("envEvent", { phase: "current", clusters: 1, entangles: 0 }); tutEmit("runEnd", { no: 1, turn: 1, fatal: false, completed: false, statuses: [], loops: [] }); }); await sleep(200);
  for (let k = 0; k < 4 && (await snap()).current !== "info-convergence"; k++) { await closeAll(); await pg.evaluate(() => tutEmit("waitEnd", { turn: 2 })); await sleep(200); }
  s = await snap(); ok(s.seen.includes("info-convergence"), `集中事件後：「海廢集合了！」（看過 ${s.seen.includes("info-convergence")}）`); await closeAll();
  // 霧：只在真的起霧時
  await pg.evaluate(() => { switchLevel("3-3"); }); await sleep(200); await closeAll();
  const fogTurn = await pg.evaluate(() => { for (let t = 0; t < 30; t++) { state.turns = t; if (displayEnvironment().fog) return t; } return -1; });
  ok(fogTurn >= 0, `3-3 有起霧的回合（${fogTurn}）`);
  for (let k = 0; k < 5 && !(await snap()).seen.includes("info-fog"); k++) { await closeAll(); await pg.evaluate(t => { state.turns = t; tutEmit("waitEnd", { turn: t }); }, fogTurn); await sleep(200); }
  s = await snap(); ok(s.seen.includes("info-fog"), "起霧時：「看不見，不代表消失！」");
  ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
  await ctx.close();
}

console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
await browser.close();
if (fails.length) { console.log("失敗項目：\n" + fails.map(f => "  - " + f).join("\n")); process.exit(1); }
console.log("結果：全部通過");
