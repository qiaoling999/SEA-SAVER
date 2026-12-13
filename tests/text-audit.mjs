// 4.5B-6：學生／教師「畫面上看得到」的文字盤點（不是原始碼搜尋）
// 依序打開 15 關的各種狀態，收集可見文字，列出舊抽牌用語與其他過時說法。
// 用法：CHROME_PATH=/usr/bin/google-chrome node text-audit.mjs [--json out.json] [--strict]
//   --strict：發現任何過時用語就以失敗結束（第 4.5B-6 修正後當作測試使用）
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const STRICT = args.includes("--strict");
const LEVELS = ["1-1", "1-2", "1-3", "1-4", "1-5", "2-1", "2-2", "2-3", "2-4", "2-5", "3-1", "3-2", "3-3", "3-4", "3-5"];

// 過時用語（按鈕輸入模式下不該出現）
export const STALE = [
  [/抽牌|手牌|牌庫|補牌|洗牌|棄牌|出牌/, "舊抽牌模式用語"],
  [/換牌/, "換牌（已改成等待一回合）"],
  [/最多\s*\d+\s*張|\d+\s*張(指令|卡)?(。|，|$)|幾張/, "以「張」計算指令（已改成指令單位）"],
  [/沒有新的工具/, "3-4 規則：實際有解纏"],
  // Stage 4.5C-2：Level 3 小船也會被洋流與風推動
  [/小船(不會再?被|不受|仍然不受)(洋流|風|吹動|推動)|船不受風|小船不會被(推動|吹動)/, "小船不受洋流或風影響（4.5C-2 起小船會漂移）"],
];

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const found = [];   // { level, state, text, why }
const all = {};
const vis = `el => { if (!el) return ""; const s = getComputedStyle(el); return (el.hidden || s.display === "none" || s.visibility === "hidden") ? "" : el.innerText; }`;

async function open(level, { teacher = false, tut = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript({ content: `window.__TEST_CONFIG={seed:3,speed:20,tutorials:${tut}};` });
  await ctx.addInitScript({ path: path.join(root, "tests/lib/driver.js") });
  const pg = await ctx.newPage();
  await pg.goto("file://" + path.join(root, "index.html"));
  await pg.evaluate(l => { LEVEL_ORDER.forEach(x => unlockedLevelIds.add(x)); enterSelectedLevel(l); }, level);
  await pg.waitForTimeout(500);
  if (teacher) await pg.evaluate(() => { document.body.dataset.mode = "teacher"; });
  return { ctx, pg };
}
const collect = (level, state, text) => {
  (all[level] ||= {})[state] = text;
  for (const line of String(text || "").split(/\n+/).map(s => s.trim()).filter(Boolean))
    for (const [re, why] of STALE) if (re.test(line)) found.push({ level, state, text: line, why });
};
const bodyText = pg => pg.evaluate(() => document.body.innerText);
const tourSteps = async pg => { const out = []; for (let i = 0; i < 20 && await pg.isVisible("#tour"); i++) { out.push(await pg.evaluate(() => document.getElementById("tour").innerText)); if (await pg.isVisible("#tour-next")) await pg.click("#tour-next"); else break; await pg.waitForTimeout(120); } if (await pg.isVisible("#tour")) { const sk = await pg.$("#tour-skip"); if (sk) await sk.click().catch(() => {}); } return out.join("\n"); };
const runToEnd = async pg => { await pg.click("#btn-run"); for (let i = 0; i < 600 && await pg.evaluate(() => running); i++) { if (await pg.isVisible("#btn-continue")) await pg.click("#btn-continue").catch(() => {}); await pg.waitForTimeout(40); } await pg.waitForTimeout(200); };

for (const lv of LEVELS) {
  // 1. 開場導覽（教學層關閉時的原本導覽）
  {
    const { ctx, pg } = await open(lv);
    collect(lv, "開場導覽", await tourSteps(pg));
    // 2. 一般畫面＋本關小提醒（展開）
    await pg.evaluate(() => { const f = document.getElementById("rules-fold"); if (f && !f.hidden) f.open = true; const m = document.getElementById("rules-more"); if (m && !m.hidden) m.open = true; });
    collect(lv, "畫面（含本關小提醒）", await bodyText(pg));
    // 3. 操作說明
    await pg.click("#more-btn"); await pg.click("#menu-tour"); await pg.waitForTimeout(200);
    collect(lv, "操作說明", await tourSteps(pg));
    // 4. 指令上限
    for (let i = 0; i < 6; i++) await pg.click('#btn-cards [data-btn="turnLeft"]').catch(() => {});
    await pg.waitForTimeout(150);
    collect(lv, "指令上限", await bodyText(pg));
    // 5. RUN 結果（預判先略過）＋執行紀錄
    await pg.evaluate(x => __T.buildProgram(x), ["forward", "turnLeft"]); await pg.waitForTimeout(200);
    if (await pg.isVisible("#pred-skip")) await pg.click("#pred-skip");
    collect(lv, "預判卡", await pg.evaluate(new Function(`return (${vis})(document.getElementById("pred-card"))`)));
    await runToEnd(pg);
    await pg.evaluate(() => document.querySelectorAll("#history details").forEach(d => { d.open = true; }));
    collect(lv, "RUN 後（結果、預判結果、紀錄）", await bodyText(pg));
    // 6. 撞礁／條件不成立的訊息：往前直走到底
    await pg.evaluate(x => __T.buildProgram(x), ["forward", "forward", "forward", "forward", "forward"]); await pg.waitForTimeout(200);
    if (await pg.isVisible("#pred-skip")) await pg.click("#pred-skip");
    await runToEnd(pg);
    collect(lv, "錯誤訊息（直走）", await bodyText(pg));
    // 7. 等待一回合
    if (await pg.isVisible("#btn-wait")) {
      await pg.click("#btn-wait"); await pg.waitForTimeout(120);
      collect(lv, "等待確認視窗", await pg.evaluate(() => document.getElementById("wait-dlg").innerText));
      await pg.click("#wait-ok"); for (let i = 0; i < 300 && await pg.evaluate(() => running); i++) await pg.waitForTimeout(40);
      await pg.waitForTimeout(200);
      collect(lv, "等待後", await bodyText(pg));
    }
    // 8. 重新開始視窗、結算視窗（直接開啟結算畫面的文字）
    await pg.click("#more-btn"); await pg.click("#menu-restart"); await pg.waitForTimeout(120);
    collect(lv, "重新開始視窗", await pg.evaluate(() => document.getElementById("restart-dlg").innerText));
    await pg.click("#restart-cancel").catch(() => {});
    await pg.evaluate(() => { try { openSettlement(); } catch (e) {} });
    await pg.waitForTimeout(150);
    collect(lv, "結算視窗", await pg.evaluate(() => document.getElementById("settle-dlg").innerText));
    await ctx.close();
  }
  // 9. 教師模式（任務細節、完整規則）
  {
    const { ctx, pg } = await open(lv, { teacher: true });
    await tourSteps(pg);
    await pg.evaluate(() => { const f = document.getElementById("rules-fold"); if (f && !f.hidden) f.open = true; document.querySelectorAll("details").forEach(d => { d.open = true; }); });
    collect(lv, "教師模式畫面", await bodyText(pg));
    await ctx.close();
  }
  // 10. 教學層開啟：開場卡、教學回顧
  {
    const { ctx, pg } = await open(lv, { tut: true });
    collect(lv, "教學卡（開場）", await pg.evaluate(() => document.getElementById("coach").innerText));
    await pg.click("#more-btn"); await pg.click("#menu-review"); await pg.waitForTimeout(150);
    collect(lv, "教學回顧", await pg.evaluate(() => document.getElementById("tut-review").innerText));
    await ctx.close();
  }
  process.stdout.write(`${lv} `);
}
await browser.close();
console.log("");
// 同一段文字在多個狀態重複出現時只列一次
const uniq = new Map();
for (const f of found) { const k = f.text + "|" + f.why; if (!uniq.has(k)) uniq.set(k, { ...f, levels: new Set([f.level]), states: new Set([f.state]) }); else { uniq.get(k).levels.add(f.level); uniq.get(k).states.add(f.state); } }
const rows = [...uniq.values()].map(r => ({ why: r.why, text: r.text, levels: [...r.levels].join(" "), states: [...r.states].join("、") }));
for (const r of rows) console.log(`✗ [${r.why}] ${r.text}\n    關卡：${r.levels}\n    出現在：${r.states}`);
console.log(`\n過時用語：${rows.length} 段`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, all }, null, 1));
if (STRICT && rows.length) process.exit(1);
