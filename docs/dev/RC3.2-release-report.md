# SEA SAVER 畢展正式發布報告（RC3.2）

日期：2026-12-22

## 正式版本

| 項目 | 內容 |
|---|---|
| 正式網址 | https://qiaoling999.github.io/SEA-SAVER/ |
| 最終 commit | `15e0922ce278377e1d9ad01e036b851d3d6c382c`（main） |
| 固定版本網址 | https://github.com/qiaoling999/SEA-SAVER/tree/15e0922ce278377e1d9ad01e036b851d3d6c382c |
| 固定版本試玩 | https://raw.githack.com/qiaoling999/SEA-SAVER/15e0922ce278377e1d9ad01e036b851d3d6c382c/index.html（第一次開啟可能先出現 githack 說明頁） |
| 舊 main 回復點 | 分支 `backup/main-before-rc3.2` = `166da8b` |
| 開發分支 | `level2-current-forecast`（保留） |
| 上一個穩定版 | RC3.1 `36f842a` |

## A1 結算紀錄一致性

- 原本截圖中「RUN 0 次」「迴圈筆記出現在 2-3」的情況，是測試直接寫入假資料造成的。Level 2 沒有迴圈指令，正常遊玩不會出現這種情況。
- 用真實遊玩重新驗證（`tests/rc32-settle-play.mjs`，20 項全過）：
  - 2-3（等待 1 次 + RUN 6 次）：顯示「共 7 回合＝RUN 6 次＋等待 1 次」，冒險筆記只有「完成」和「等待」。
  - 完成後繼續清理：官方紀錄不會被覆蓋。
  - 進入 2-4：計數歸零，不會混入上一關的資料。
  - 3-1 使用迴圈：出現迴圈筆記，數字和實際遊玩相符。
  - 重新開始：全部歸零。
- 遊戲程式沒有修改，只換成真實截圖（`docs/dev/img/rc32/settle-2-3-real.png`、`settle-3-1-real.png`）。

## A2 徽章呈現順序

- 1-5、2-5、3-5 第一次獲得徽章時，結算畫面的順序是：完成訊息與船長鼓勵 → 新徽章 → 冒險筆記 → 基本統計 → 加分／詳細／學習回顧（💭）。
- 在 1366×768 的畫面上不用捲動就能看到徽章，按鈕也都在畫面內。
- 只調整了 `index.html` 的區塊順序和 `script.js` 的回顧文字位置。徽章條件、按鈕和流程都沒有改。

## B 驗證（A2 修改後，針對受影響的部分）

以下測試全部通過：
- 基準比對 run.mjs，基準檔沒有任何變動。
- rc32 64 項、settle-play 20 項、completion 180、stage5 66、rc2-ui 33、rc3 180。
- rc31 99 項：教師模式和學生紀錄互相獨立。
- layout。
- playthrough 1366／1024／390：15 關加教師模式，0 問題。

核心規則和引擎沒有修改，所以沒有重跑完整回歸（RC3.2 的完整回歸結果見 `RC3.2-regression-summary.txt`）。

## C 正式上線

1. 舊 main（`166da8b`）已保留為 `backup/main-before-rc3.2`。
2. main 以 fast-forward 更新到 `15e0922`，沒有使用 force push。
3. GitHub Pages「pages build and deployment」：success。
4. 在正式網址實際檢查：

| 項目 | 結果 |
|---|---|
| 首頁 | 載入到 100%「準備完成！」，主視覺正常 |
| 素材 | 地圖、小船、海廢、礁石、指令卡（含新的卸載卡）、船長圖、徽章地圖都正常顯示 |
| 聲音 | 開啟聲音後，按鈕顯示「音樂與音效開啟」 |
| 新手出航 | 開場故事 → 1-1 新手教學 1／7，有海域故事 |
| 立即出航 | 清除紀錄後再按 START 會出現選擇畫面；選「立即出航」直接進 1-1，不跳出教學 |
| 關卡遊玩 | 1-1 排「前進、左轉、拾取」後按 RUN：小船移到 E7，貨艙 1／2，教學提示正常 |
| 存檔 | 重新整理後按 START 直接進地圖（出航方式已存檔）；清除紀錄後回到選擇畫面 |
| 教師模式 | 教師入口對話框能正常開啟。教師碼沒有在正式網址輸入，請創作者現場測試；本機的 rc31 測試已確認功能正常 |

截圖：`docs/dev/img/rc32/live-launch.jpg`、`live-map.jpg`、`live-1-1-run.jpg`

## D 展場備援

- 離線包：`SEA_SAVER_RC3.2_Offline.zip`（15.4 MB）
  - 由 `15e0922` 重新建立，`index.html`、`script.js` 和正式版逐字相同。
  - `offline-check` 33 項全部通過。
  - SHA-256：`5bf7f831c5e4a1d97885795e99be685757af65415b30a7b0cd701a830f0e7cca`
- Windows 啟動方式：解壓縮後雙擊「啟動遊戲（Windows）.bat」。
  - 程式會依序尋找 py、node、python，然後自動開啟 http://localhost:8000/。
- 故障備援：
  1. 找不到 Python 或 Node 時，用 Chrome 或 Edge 直接開啟 `index.html`（可以玩，也可以存檔）。
  2. 8000 埠被占用時，在資料夾中執行 `py -3 -m http.server 8001`，再開啟 http://localhost:8001/。
  3. 網路斷線時，改用離線包。
  4. iPad 只能使用線上網址。
- QR Code：`docs/release/SEA_SAVER_QR.png`，內容是正式網址。已用 OpenCV 解碼驗證，原尺寸、25%、12% 都能正確讀出。

## 需要創作者實機驗收的項目

- [ ] 展場電腦（Windows）雙擊 .bat 能啟動；Mac 雙擊 .command 能啟動。
- [ ] 展場網路能開啟正式網址；手機掃 QR Code 能正確開啟。
- [ ] iPad／平板：觸控、版面、聲音（需要先點一下畫面）。
- [ ] 在正式網址輸入教師碼，能開啟所有關卡，而且不會影響學生進度。
- [ ] 展場喇叭的音量，以及背景音樂和音效的平衡。
- [ ] 完整玩到 1-5／2-5／3-5，確認新徽章顯示在最上方。

## 回復方式

- 網站回到 RC3.2 之前：把 main 指回 `166da8b`（`backup/main-before-rc3.2`）。
- 回到 RC3.1：使用 `36f842a`。

本階段沒有新增颱風關卡，也沒有修改 15 關的核心規則、指令上限、美術或教學流程，沒有刪除任何素材或基準檔。
