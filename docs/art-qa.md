# 美術素材逐幀檢查

由 `python art-src/qa_report.py` 產生。量測來自 `art-src/process_players.py` 去背切格時的每幀統計；人工檢查是把每張 sheet 疊在灰底上（`python art-src/qa_preview.py <球員> <狀態>`）逐格看過。

## 自動量測（每個原圖 = 一個朝向列的 8 幀）

色彩漂移 = 每幀色相直方圖與整列平均的最大 L1 距離，> 0.35 判為不一致。left 列由 right 原圖鏡像，與 right 共用量測。

| 原圖 | 幀數 | 身高 px（最大/最小） | 色彩漂移 | 結果 |
|------|------|------|------|------|
| kai-celebrate-back | 8 | 322–487 (1.51) | 0.160 | ✅ |
| kai-celebrate-front | 8 | 344–495 (1.44) | 0.077 | ✅ |
| kai-celebrate-left | 8 | 384–480 (1.25) | 0.082 | ✅ |
| kai-celebrate-right | 8 | 384–480 (1.25) | 0.082 | ✅ |
| kai-dejected-back | 8 | 423–464 (1.10) | 0.043 | ✅ |
| kai-dejected-front | 8 | 464–480 (1.03) | 0.055 | ✅ |
| kai-dejected-left | 8 | 445–459 (1.03) | 0.062 | ✅ |
| kai-dejected-right | 8 | 445–459 (1.03) | 0.062 | ✅ |
| kai-dive-back | 8 | 326–455 (1.40) | 0.140 | ✅ |
| kai-dive-front | 8 | 194–452 (2.33) | 0.160 | ✅ |
| kai-dive-left | 8 | 119–357 (3.00) | 0.099 | ✅ |
| kai-dive-right | 8 | 119–357 (3.00) | 0.099 | ✅ |
| kai-idle-back | 8 | 439–454 (1.03) | 0.027 | ✅ |
| kai-idle-front | 8 | 441–449 (1.02) | 0.020 | ✅ |
| kai-idle-left | 8 | 444–477 (1.07) | 0.042 | ✅ |
| kai-idle-right | 8 | 444–477 (1.07) | 0.042 | ✅ |
| kai-lunge-back | 8 | 339–437 (1.29) | 0.061 | ✅ |
| kai-lunge-front | 8 | 367–466 (1.27) | 0.121 | ✅ |
| kai-lunge-left | 8 | 352–453 (1.29) | 0.059 | ✅ |
| kai-lunge-right | 8 | 352–453 (1.29) | 0.059 | ✅ |
| kai-run-back | 8 | 403–458 (1.14) | 0.095 | ✅ |
| kai-run-front | 8 | 431–471 (1.09) | 0.059 | ✅ |
| kai-run-left | 8 | 400–433 (1.08) | 0.081 | ✅ |
| kai-run-right | 8 | 400–433 (1.08) | 0.081 | ✅ |
| kai-serve-back | 8 | 381–475 (1.25) | 0.069 | ✅ |
| kai-serve-front | 8 | 418–494 (1.18) | 0.179 | ✅ |
| kai-serve-left | 8 | 392–480 (1.22) | 0.081 | ✅ |
| kai-serve-right | 8 | 392–480 (1.22) | 0.081 | ✅ |
| kai-shuffle-back | 8 | 416–434 (1.04) | 0.051 | ✅ |
| kai-shuffle-front | 8 | 421–451 (1.07) | 0.041 | ✅ |
| kai-shuffle-left | 8 | 441–449 (1.02) | 0.040 | ✅ |
| kai-shuffle-right | 8 | 441–449 (1.02) | 0.040 | ✅ |
| kai-swing_back-back | 8 | 394–446 (1.13) | 0.120 | ✅ |
| kai-swing_back-front | 8 | 437–463 (1.06) | 0.111 | ✅ |
| kai-swing_back-left | 8 | 380–453 (1.19) | 0.081 | ✅ |
| kai-swing_back-right | 8 | 380–453 (1.19) | 0.081 | ✅ |
| kai-swing_fore-back | 8 | 404–455 (1.13) | 0.053 | ✅ |
| kai-swing_fore-front | 8 | 441–470 (1.07) | 0.093 | ✅ |
| kai-swing_fore-left | 8 | 390–420 (1.08) | 0.096 | ✅ |
| kai-swing_fore-right | 8 | 390–420 (1.08) | 0.096 | ✅ |
| mira-idle-back | 8 | 449–481 (1.07) | 0.046 | ✅ |
| mira-idle-front | 8 | 437–462 (1.06) | 0.040 | ✅ |
| mira-idle-left | 8 | 459–482 (1.05) | 0.020 | ✅ |
| mira-idle-right | 8 | 459–482 (1.05) | 0.020 | ✅ |
| mira-run-back | 8 | 439–464 (1.06) | 0.049 | ✅ |
| mira-run-front | 8 | 437–476 (1.09) | 0.090 | ✅ |
| mira-run-left | 8 | 416–436 (1.05) | 0.052 | ✅ |
| mira-run-right | 8 | 416–436 (1.05) | 0.052 | ✅ |
| mira-shuffle-back | 8 | 428–463 (1.08) | 0.037 | ✅ |
| mira-shuffle-front | 8 | 423–440 (1.04) | 0.026 | ✅ |
| mira-shuffle-left | 8 | 389–432 (1.11) | 0.043 | ✅ |
| mira-shuffle-right | 8 | 389–432 (1.11) | 0.043 | ✅ |
| mira-swing_back-back | 8 | 402–468 (1.16) | 0.118 | ✅ |
| mira-swing_fore-back | 8 | 381–477 (1.25) | 0.083 | ✅ |
| mira-swing_fore-front | 8 | 445–474 (1.07) | 0.080 | ✅ |
| mira-swing_fore-left | 8 | 415–460 (1.11) | 0.063 | ✅ |
| mira-swing_fore-right | 8 | 415–460 (1.11) | 0.063 | ✅ |

自動量測：57/57 通過。

## 人工逐格檢查

| sheet | 角色一致（臉、髮、球衣） | 球拍可見 | 動作連貫 | 備註 |
|------|------|------|------|------|
| court/crowd-a | ✅ | — | ✅ | 4 人 × 4 幀（坐看、鼓掌、合掌、歡呼），臉與服裝四幀一致 |
| court/crowd-b | ✅ | — | ✅ | 4 人 × 4 幀（緊張、抱頭、指向、揮手），三角旗四幀都在 |
| court/fx | — | — | ✅ | 球痕、小灰塵、大灰塵、汗滴、撞擊星、閃光、球、拖尾 8 格，無裁切 |
| kai/celebrate | ✅ | ✅ | ✅ | 蹲→起跳雙手高舉→落地→舉拍指向前方，第 8 幀回站姿 |
| kai/dejected | ✅ | ✅ | ✅ | 低頭垂拍、抬手擦汗、吐氣，第 7 幀拖步，第 8 幀回站姿 |
| kai/dive | ✅ | ✅ | ✅ | 起跳→撲地滑行→撐地→起身，第 8 幀回站姿 |
| kai/idle | ✅ | ✅ | ✅ | 呼吸起伏 8 幀，第 8 幀接回第 1 幀 |
| kai/lunge | ✅ | ✅ | ✅ | 弓步前伸到最低點後收回站姿，球拍伸到前方地面 |
| kai/run | ✅ | ✅ | ✅ | 跨步、騰空、落地完整；left 列為 right 鏡像，球拍換到左手 |
| kai/serve | ✅ | ✅ | ✅ | 拋球→引拍過頭→擊球→隨揮，球在第 2–5 幀可見 |
| kai/shuffle | ✅ | ✅ | ✅ | 低重心側步 |
| kai/swing_back | ✅ | ✅ | ✅ | 引拍過左肩、擊球後高隨揮 |
| kai/swing_fore | ✅ | ✅ | ✅ | 準備→引拍→擊球→隨揮→回位；32 格臉、頭帶、斜條一致 |
| mira/idle | ✅ | ✅ | ✅ | 馬尾、紫衣黑裙、黃綠球拍 32 格一致；呼吸起伏 8 幀 |
| mira/run | ✅ | ✅ | ✅ | 跨步、騰空、落地完整，馬尾隨步幅擺動；right 列朝右 |
| mira/shuffle | ✅ | ✅ | ✅ | 低重心側步，雙腳開合 8 幀 |
| mira/swing_fore | ✅ | ✅ | ✅ | 準備→引拍→擊球（第 5–6 幀球拍掃過身側）→隨揮過肩→回位 |
