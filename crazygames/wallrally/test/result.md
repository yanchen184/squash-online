# wallrally CrazyGames verification (chromium)

Run at: 2026-12-21T16:51:22.510Z
Result: 39/41 passed

- PASS zip has index.html at its root
- PASS zip within CrazyGames limits (<=1500 files, <=250 MB) — 82 files, 7.6 MB
- PASS SDK runs in local mode
- PASS no online / lobby entry in the menu
- PASS menu in English — WallRally / Original 3D squash / Level 1 / 0/100 XP / ★ 0/36 / 1-day streak / Play: Club Circuit 1/4 / Tour map / Daily 
- PASS one click from the menu starts gameplay
- PASS initial download before first gameplay start <= 20 MB — 1.70 MB game + 0.03 MB SDK in 45 requests, 11.5 s
- PASS in-game tutorial hint in English and skippable — Arrows/WASD move. J drive, K drop, L lob, I kill / Got it
- PASS match HUD in English — You 0 : 0 CPU · Easy Games 0–0 Stamina Momentum Rival Pause
- PASS replay offer requests a rewarded ad
- PASS rewarded: SDK reported adStarted
- PASS rewarded: UI blocked during ad
- PASS rewarded: game paused during ad
- PASS rewarded: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS rewarded: UI unblocked after ad
- PASS stage 1 match plays to the result screen
- PASS gameplay stop sent on the result screen
- PASS result screen in English with XP — You lose / Games 0 : 1 / Rallies / 20 / Longest rally / 13 shots / Straight / 8 / Cross-court / 5 / Drop / 10 / Lob / 12 / Kill / 2 / Boast / 1 / Reverse boast 
- FAIL double XP offered after the first match (rewarded gap 60 s from session start) — 98 s since start; replay offer used: true
- PASS leaving the result within 3 minutes of the last ad shows no midgame ad
- PASS next stage starts gameplay
- PASS second match plays to the result screen
- PASS back to menu 3 minutes after the last ad requests a midgame ad
- PASS midgame: SDK reported adStarted
- PASS midgame: UI blocked during ad
- PASS midgame: game paused during ad
- PASS midgame: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS midgame: UI unblocked after ad
- PASS progress kept after reload — Level 2, ★ 1/36, stage 1 won: false
- FAIL SDK events seen — 0.9s game loading stop > 11.5s gameplay start > 79.9s gameplay stop > 83.4s rewarded ad > 88.4s gameplay start > 92.4s gameplay stop > 92.5s happytime > 103.1s gameplay start > 200.0s gameplay stop > 270.4s midgame ad > 283.7s game loading stop
- PASS loading stop comes before the first gameplay start
- PASS no 404 or other failed responses
- PASS no page errors
- PASS SDK muteAudio setting silences the game
- PASS Play button inside 800x450 without scrolling — bottom 255px
- PASS menu text >= 11px at 800x450
- PASS match HUD and hint text >= 11px at 800x450
- PASS result text >= 11px at 800x450
- PASS phone: tap on Play starts gameplay
- PASS phone: full match plays to the result screen
- PASS phone: no page errors

Console errors: 0
