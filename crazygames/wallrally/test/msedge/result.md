# wallrally CrazyGames verification (msedge)

Run at: 2026-12-21T19:25:55.094Z
Result: 50/50 passed

- PASS zip has index.html at its root
- PASS zip within CrazyGames limits (<=1500 files, <=250 MB) — 82 files, 7.6 MB
- PASS SDK runs in local mode
- PASS no online / lobby entry in the menu
- PASS menu in English — WallRally / Original 3D squash / Level 1 / 0/100 XP / ★ 0/36 / 1-day streak / Play: Club Circuit 1/4 / Tour map / Daily 
- PASS one click from the menu starts gameplay
- PASS initial download before first gameplay start <= 20 MB — 1.96 MB game + 0.03 MB SDK in 57 requests, 11.0 s
- PASS in-game tutorial hint in English — Arrows/WASD move. J drive, K drop, L lob, I kill / Got it
- PASS match HUD in English — You 1 : 0 CPU · Easy Games 0–0 Stamina Momentum Rival Pause
- PASS replay offer requests a rewarded ad
- PASS rewarded: SDK reported adStarted
- PASS rewarded: UI blocked during ad
- PASS rewarded: game paused during ad
- PASS rewarded: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS rewarded: UI unblocked after ad
- PASS stage 1 match plays to the result screen
- PASS gameplay stop sent on the result screen
- PASS result screen in English with XP — You lose / Games 0 : 1 / Rallies / 19 / Longest rally / 25 shots / Straight / 10 / Cross-court / 10 / Drop / 10 / Lob / 15 / Kill / 5 / Boast / 5 / Reverse boas
- PASS double XP withheld only after a loss or within 60 s of the last ad — won: false; 14 s since the last ad
- PASS leaving the result within 3 minutes of the last ad shows no midgame ad
- PASS next stage starts gameplay
- PASS second match plays to the result screen
- PASS double XP button requests a rewarded ad
- PASS rewarded: SDK reported adStarted
- PASS rewarded: UI blocked during ad
- PASS rewarded: game paused during ad
- PASS rewarded: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS rewarded: UI unblocked after ad
- PASS double XP confirmed and the offer removed
- PASS double XP rewarded flow exercised in one of the two matches
- PASS back to menu 3 minutes after the last ad requests a midgame ad
- PASS midgame: SDK reported adStarted
- PASS midgame: UI blocked during ad
- PASS midgame: game paused during ad
- PASS midgame: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS midgame: UI unblocked after ad
- PASS progress kept after reload — Level 3, ★ 2/36, stage 1 won: false
- PASS SDK events seen — 0.5s game loading start > 1.4s game loading stop > 11.0s gameplay start > 82.6s gameplay stop > 83.8s rewarded ad > 88.8s gameplay start > 101.3s gameplay stop > 101.3s happytime > 108.0s gameplay start > 163.7s gameplay stop > 164.9s rewarded ad > 169.9s happytime > 351.3s midgame ad > 364.7s game loading start > 374.7s game loading stop
- PASS loading stop comes before the first gameplay start
- PASS no 404 or other failed responses
- PASS no page errors
- PASS SDK muteAudio setting silences the game
- PASS tutorial hint stays up until skipped and closes on Got it
- PASS Play button inside 800x450 without scrolling — bottom 255px
- PASS menu text >= 11px at 800x450
- PASS match HUD and hint text >= 11px at 800x450
- PASS result text >= 11px at 800x450
- PASS phone: tap on Play starts gameplay
- PASS phone: full match plays to the result screen
- PASS phone: no page errors

Console errors: 0
