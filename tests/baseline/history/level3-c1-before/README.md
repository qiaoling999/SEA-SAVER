# 封存：Stage 4.5C-1 之前的 `l3b-3-3-play`

- 封存日期：2026-12-07（使用者驗收 C-1 並同意採用候選基準）。
- 原因：Stage 4.5C-1 起 Level 3 的預判改為額外挑戰（`bonusPrediction`），不再是通關條件。
- 差異：第 1～9 回合完全相同；第 10 回合送達第 5 個海廢 → 新規則通關（`completed:true`、`completedStats {turns:10,swaps:1,execs:33}`、`settle:true`），情境在第 10 回合結束。舊基準因霧天預判沒答對，玩到第 16 回合。
- 差異說明：`tests/baseline/candidates/2026-12-07-stage-4.5c-1/README.md`。
- 其他 43 個情境沒有變動。
