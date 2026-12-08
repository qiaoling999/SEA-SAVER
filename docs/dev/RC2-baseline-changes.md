# RC2 基準變動說明（`tests/baseline/`）

- 變動前的全部基準封存在 `tests/baseline/history/rc1-before/`（RC1 `0cf5ec7` 的版本，41 個）。
- 只有下列基準改變，其他基準（Level 2 規則情境、`l2cap5-path-2-1～2-4`、`l2s33-2-4-route` 等）內容不變。
- 每一個變動都對應 RC2 已確認的規則變動，沒有為了讓測試通過而改基準。

| 原因 | 基準 |
|---|---|
| **A-2 處理區不能開進去**：舊路線會穿過回收區（G1）或垃圾區（B1） | `l1b-1-5-route`、`l3b-3-2-route`、`l3b-3-3-route`、`l3b-3-4-route`（改用 `tests/route-search.mjs` 的新路線）；`l1b-1-3-play`（隨機遊玩的同一個指令改為停在處理區旁） |
| **B-1 指令上限 Level 2＝6、Level 3＝8**：隨機遊玩每回合可以排更多指令；規則測試第 7 個被擋下 | `l2v3-2-1-play`～`l2v3-2-5-play`、`l3b-3-1-play`～`l3b-3-5-play`、`l2s33-2-4-rules`；`l2s3-ui-2-1`、`l2s3-ui-2-2`、`l2s33-ui-2-4` 只改規格（6 個單位），基準內容沒有變 |
| **B-2 迴圈改為額外挑戰**：不用迴圈、送達數量達標就過關 | `l1b-1-4-noloop`、`l1b-1-4-still-loop`（第 7 回合由「不能過關」改為「過關」） |
| **新增**（新規則下每一關都有可行路線） | `rc2-route-1-1`～`rc2-route-2-5`（`tests/lib/rc2-routes.mjs`；Level 3 用 `l3b-*-route`） |

**B-3 預判降頻與測試**：測試要作答時，像學生一樣先按「我想預判」（`tests/lib/driver.js`、`completion-check.mjs`），所以有作答的情境紀錄和原本相同，沒有因為降頻而改基準。

**不再執行：** `l2cap5-path-2-5`（階段 3.1 研究路線會開進處理區，舊引擎沒有擋）。基準保留在 `history/rc1-before/`；2-5 的可通關性改由 `rc2-route-2-5` 驗證。
