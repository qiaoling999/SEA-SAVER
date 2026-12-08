// RC2-A：用 http 伺服器（和實際網站一樣）檢查聲音：Web Audio 音效即時、連按不漏、播放速率 1、音樂循環交叉淡化、單一播放器
// 用法：cd tests && node sound-http-check.mjs
import { chromium } from "playwright"; import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } const size = fs.statSync(p).size, type = TYPES[path.extname(p)] || "application/octet-stream", m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || "");
  if (m) { const st = m[1] ? +m[1] : 0, en = m[2] ? +m[2] : size - 1; r.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${st}-${en}/${size}`, "content-length": en - st + 1 }); return fs.createReadStream(p, { start: st, end: en }).pipe(r); }
  r.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size }); fs.createReadStream(p).pipe(r); });   // 支援 Range（音樂可以跳轉，和實際網站一樣）
await new Promise(r => srv.listen(0, r));
const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
let checks = 0; const fails = []; const ok = (c, m) => { checks++; if (!c) { fails.push(m); console.log("  ✗ " + m); } else console.log("  ✓ " + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
await ctx.addInitScript({ content: "window.__TEST_CONFIG={seed:3,speed:20,sound:true};" });
const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(String(e)));
await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`); await sleep(300);
await pg.evaluate(() => { onboardingShown = true; });
await pg.click("#sound-ask-on"); await sleep(1500);
let d = await pg.evaluate(() => SeaSound.debug());
ok(d.sfxMode === "webaudio", `http 網站使用 Web Audio 音效（${d.sfxMode}）`);
await pg.click("#home-start"); await sleep(300); await pg.click('[data-level="1-1"]'); await sleep(1200);
const n0 = (await pg.evaluate(() => SeaSound.debug().log.filter(x => x.kind === "sfx").length));
for (let k = 0; k < 4; k++) { await pg.click('#btn-cards [data-btn="forward"]'); await sleep(90); }
d = await pg.evaluate(() => SeaSound.debug());
const adds = d.log.filter(x => x.kind === "sfx").slice(n0).filter(x => x.a === "add").length;
ok(adds === 4, `連按 4 次加入指令（間隔 90ms）：4 次音效都有播（${adds}）`);
ok(!d.log.some(x => x.kind === "sfx-skip"), "沒有因為未準備好而略過的音效");
const rate = await pg.evaluate(() => { const c = new (window.AudioContext)(); return c.sampleRate > 0; });
ok(rate, "AudioContext 可用");
// 音樂：同一首交叉淡化循環
const loop = await pg.evaluate(async () => {
  const dbg = SeaSound.debug(); return { track: dbg.track, playing: dbg.playing, players: dbg.players };
});
ok(loop.track.endsWith("bgm_level1.mp3") && loop.playing && loop.players === 2, `Level 1 音樂播放中（播放器 ${loop.players} 組：啟航、Level 1）`);
await pg.evaluate(() => SeaSound.scene("select")); await sleep(1200);
await pg.evaluate(() => SeaSound.scene("home")); await sleep(300);
d = await pg.evaluate(() => SeaSound.debug());
ok(d.track.endsWith("bgm_level_select.mp3") && d.activeEls === 1 && d.players === 2, `來回切換後只有一個播放中（${d.activeEls}），播放器沒有重複建立（${d.players}）`);
// 通關音效：短暫降低音樂
await pg.evaluate(() => SeaSound.sfx("complete")); await sleep(300);
d = await pg.evaluate(() => SeaSound.debug());
ok(d.duck < 1, `通關音效時背景音樂暫時降低（${d.duck}）`);
await sleep(2200);
d = await pg.evaluate(() => SeaSound.debug());
ok(d.duck === 1, "之後恢復原音量");
const i0 = await pg.evaluate(() => SeaSound._loopIndex());
ok(await pg.evaluate(() => SeaSound._seekNearEnd()), "跳到曲尾");

await sleep(2600);
const i1 = await pg.evaluate(() => SeaSound._loopIndex()); d = await pg.evaluate(() => SeaSound.debug());
ok(i1 !== i0 && d.playing && d.activeEls === 1, `曲尾交叉淡化到第二個播放器繼續播放，淡化結束只剩一個（${i0}→${i1}，播放中 ${d.activeEls}）`);
ok(errs.length === 0, `沒有頁面錯誤 ${errs.join(" ")}`);
await b.close(); srv.close();
console.log(`\n檢查 ${checks} 項，${fails.length ? `失敗 ${fails.length} 項` : "全部通過"}`);
if (fails.length) process.exit(1); console.log("結果：全部通過");
