#!/bin/bash
# RC3.2-D2：建立畢展離線備援包（只放遊戲實際用到的檔案）
# 用法：tools/build-offline.sh <commit> <輸出 zip 路徑>
set -euo pipefail
cd "$(dirname "$0")/.."
COMMIT=${1:?commit}; OUT=${2:?out.zip}
NAME=SEA_SAVER_RC3.2_Offline
TMP=$(mktemp -d); DST=$TMP/$NAME; mkdir -p $DST
git archive "$COMMIT" index.html css js assets | tar -x -C $DST
cd $DST
# 不需要的檔案：舊版／歷史素材、沒有在遊戲流程使用的音樂、PNG 原檔（遊戲只載入 .webp）、說明文件
rm -f assets/cards/SEA_SAVER_unload_poster_button.webp assets/cards/SEA_SAVER_unload_poster_button_AB_old.webp
rm -f assets/rc3/cards/SEA_SAVER_unload_RC2.webp assets/rc3/README.md assets/rc3/manifest.json
rm -f assets/audio/bgm/theme_song.mp3
find assets -name "*.png" -delete
rm -rf "assets/waste without water"
find assets -type d -empty -delete
# 每個保留的素材都要在程式裡被引用（直接路徑或樣板資料夾）；找不到引用就列出來
cat > "啟動遊戲（Windows）.bat" <<'BAT'
@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "SEACMD="
where py >nul 2>nul && set "SEACMD=py -3 -m http.server 8000 --bind 127.0.0.1"
if not defined SEACMD where node >nul 2>nul && set "SEACMD=node serve.js"
if not defined SEACMD where python >nul 2>nul && set "SEACMD=python -m http.server 8000 --bind 127.0.0.1"
if not defined SEACMD (
  echo 找不到 Python 或 Node.js。請改用「操作說明.txt」的方法二（用 Chrome 或 Edge 直接開啟 index.html）。
  pause
  exit /b
)
echo SEA SAVER 離線版：正在啟動本機伺服器……
echo 瀏覽器會自動打開 http://localhost:8000/ 。玩完後關閉這個黑色視窗即可。
start "" cmd /c "timeout /t 2 >nul & start "" http://localhost:8000/"
%SEACMD%
BAT
cat > "啟動遊戲（Mac）.command" <<'CMD'
#!/bin/bash
cd "$(dirname "$0")"
echo "SEA SAVER 離線版：正在啟動本機伺服器……（玩完後關閉這個視窗即可）"
( sleep 1; open "http://localhost:8000/" ) &
if command -v python3 >/dev/null; then exec python3 -m http.server 8000 --bind 127.0.0.1
elif command -v node >/dev/null; then exec node serve.js
else echo "找不到 Python 3 或 Node.js。請改用「操作說明.txt」的方法二。"; read -r; fi
CMD
chmod +x "啟動遊戲（Mac）.command"
sed -i 's/$/\r/' "啟動遊戲（Windows）.bat"   # Windows 批次檔用 CRLF
cat > serve.js <<'JS'
// 沒有 Python 時的備用本機伺服器（Node.js 內建模組，不需安裝套件）：node serve.js → http://localhost:8000
const http = require("http"), fs = require("fs"), path = require("path");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".json": "application/json" };
const root = __dirname;
http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, path.normalize(p).replace(/^([/\\])+/, ""));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end("not found"); }
  r.writeHead(200, { "content-type": T[path.extname(f).toLowerCase()] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
}).listen(8000, "127.0.0.1", () => console.log("SEA SAVER：http://localhost:8000/ （按 Ctrl+C 結束）"));
JS
cat > "操作說明.txt" <<'TXT'
SEA SAVER 離線備援包｜操作說明
================================

這是畢展現場網路不穩時使用的備用版本，內容和線上候選版本相同。

【方法一（建議）：用本機伺服器開啟】
需要：電腦上有 Python 3 或 Node.js（任一種即可）。
・Windows：雙擊「啟動遊戲（Windows）.bat」。
・Mac：雙擊「啟動遊戲（Mac）.command」（第一次若被擋，請按右鍵 →「打開」）。
・也可以自己在這個資料夾打開終端機，輸入：
    python3 -m http.server 8000      （或 Windows：py -3 -m http.server 8000）
    或 node serve.js
  然後用瀏覽器打開 http://localhost:8000/
・玩完後關閉伺服器的黑色視窗即可。

【方法二：直接開啟 index.html】
在 Chrome 或 Edge 中直接開啟 index.html，經測試可以遊玩與存檔；
但音效改用較簡單的播放方式，其他瀏覽器（例如 Safari）可能有限制。
展場請優先使用方法一。

【離線時的差異】
・畫面字型：線上版使用 Google 字型；離線時改用電腦內建的中文字型，字形會略有不同，不影響遊玩。
・第一次需要點一下畫面（例如「START」或聲音詢問）才會有聲音，這是瀏覽器的規定。
・iPad／手機無法執行本機伺服器，請使用線上網址。

【存檔】
・進度存在「這台電腦的這個瀏覽器」裡。
・不同網址的存檔不共用：http://localhost:8000、直接開啟 index.html、線上網址，各自是獨立的進度。
・清除進度：遊戲中「更多 → 清除遊戲紀錄」。
・教師模式：首頁「教師入口」，輸入教師碼（和線上版相同；只在這次開啟的網頁有效）。

【版本】
請看「版本資訊.txt」。
TXT
FULL=$(cd - >/dev/null; git rev-parse "$COMMIT")
cat > "版本資訊.txt" <<TXT
SEA SAVER RC3.2 畢展候選版本（離線備援包）
來源：github.com/qiaoling999/SEA-SAVER　分支 level2-current-forecast
Commit：$FULL
建立日期：$(date +%Y-%m-%d)
TXT
cd "$TMP"; rm -f "$OUT"; zip -qr -X "$OUT" "$NAME"
echo "$OUT"; du -h "$OUT" | cut -f1; rm -rf "$TMP"
