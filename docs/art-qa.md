# 美術素材逐幀檢查

由 `python art-src/qa_report.py` 產生。量測來自 `art-src/process_players.py` 去背切格時的每幀統計；人工檢查是把每張 sheet 疊在灰底上（`python art-src/qa_preview.py <球員> <狀態>`）逐格看過。

## 自動量測（每個原圖 = 一個朝向列的 8 幀）

色彩漂移 = 每幀色相直方圖與整列平均的最大 L1 距離，> 0.35 判為不一致。left 列由 right 原圖鏡像，與 right 共用量測。

| 原圖 | 幀數 | 身高 px（最大/最小） | 色彩漂移 | 結果 |
|------|------|------|------|------|
| kai-idle-back | 8 | 439–454 (1.03) | 0.027 | ✅ |
| kai-idle-front | 8 | 441–449 (1.02) | 0.020 | ✅ |
| kai-idle-left | 8 | 455–478 (1.05) | 0.018 | ✅ |
| kai-idle-right | 8 | 444–477 (1.07) | 0.042 | ✅ |
| kai-lunge-back | 8 | 339–437 (1.29) | 0.061 | ✅ |
| kai-run-back | 8 | 403–458 (1.14) | 0.095 | ✅ |
| kai-run-front | 8 | 431–471 (1.09) | 0.059 | ✅ |
| kai-run-left | 8 | 392–410 (1.05) | 0.063 | ✅ |
| kai-run-right | 8 | 400–433 (1.08) | 0.081 | ✅ |
| kai-shuffle-back | 8 | 416–434 (1.04) | 0.051 | ✅ |
| kai-shuffle-front | 8 | 421–451 (1.07) | 0.041 | ✅ |
| kai-shuffle-left | 8 | 414–441 (1.07) | 0.039 | ✅ |
| kai-shuffle-right | 8 | 441–449 (1.02) | 0.040 | ✅ |
| kai-swing_back-back | 8 | 394–446 (1.13) | 0.120 | ✅ |
| kai-swing_back-front | 8 | 437–463 (1.06) | 0.111 | ✅ |
| kai-swing_back-left | 8 | 403–474 (1.18) | 0.167 | ✅ |
| kai-swing_back-right | 8 | 380–453 (1.19) | 0.081 | ✅ |
| kai-swing_fore-back | 8 | 404–455 (1.13) | 0.053 | ✅ |
| kai-swing_fore-front | 8 | 441–470 (1.07) | 0.093 | ✅ |
| kai-swing_fore-left | 8 | 434–470 (1.08) | 0.090 | ✅ |
| kai-swing_fore-right | 8 | 390–420 (1.08) | 0.096 | ✅ |

自動量測：21/21 通過。

## 人工逐格檢查

| sheet | 角色一致（臉、髮、球衣） | 球拍可見 | 動作連貫 | 備註 |
|------|------|------|------|------|
| kai/idle | ✅ | ✅ | ✅ | 呼吸起伏 8 幀，第 8 幀接回第 1 幀 |
| kai/run | ✅ | ✅ | ✅ | 跨步、騰空、落地完整；left 列為 right 鏡像，球拍換到左手 |
| kai/shuffle | ✅ | ✅ | ✅ | 低重心側步 |
| kai/swing_back | ✅ | ✅ | ✅ | 引拍過左肩、擊球後高隨揮 |
| kai/swing_fore | ✅ | ✅ | ✅ | 準備→引拍→擊球→隨揮→回位；32 格臉、頭帶、斜條一致 |
