# wallrally CrazyGames verification (chromium)

Run at: 2026-12-22T06:40:45.206Z
Result: 56/56 passed

- PASS zip has index.html at its root
- PASS zip within CrazyGames limits (<=1500 files, <=250 MB) — 89 files, 7.7 MB
- PASS SDK runs in local mode
- PASS no online / lobby entry in the menu
- PASS menu in English — WallRally / Original 3D squash / Level 1 / 0/100 XP / ★ 0/36 / 1-day streak / Play: Club Circuit 1/4 / Tour map / Daily 
- PASS one click from the menu starts gameplay
- PASS initial download before first gameplay start <= 20 MB — 2.08 MB game + 0.03 MB SDK in 57 requests, 10.6 s
- PASS in-game tutorial hint in English — Arrows/WASD move. J drive, K drop, L lob, I kill / Got it
- PASS match HUD in English — You 0 : 0 CPU · Easy Games 0–0 Stamina Momentum Rival Pause
- PASS replay offer requests a rewarded ad
- PASS rewarded: SDK reported adStarted
- PASS rewarded: UI blocked during ad
- PASS rewarded: game paused during ad
- PASS rewarded: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS rewarded: UI unblocked after ad
- PASS stage 1 match plays to the result screen
- PASS no shot callout over the result sheet
- PASS gameplay stop sent on the result screen
- PASS result screen in English with XP — You win / Games 1 : 0 / Rallies / 29 / Longest rally / 12 shots / Straight / 12 / Cross-court / 8 / Drop / 13 / Lob / 11 / Kill / 11 / Boast / 8 / Reverse boast
- PASS result shows total stars and a racket unlock teaser — Next racket / Ember / Win Club Circuit stage 3
- PASS double XP withheld only after a loss or within 60 s of the last ad — won: true; 23 s since the last ad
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
- PASS player screen has the 7-racket row in English with one equipped — Racket / Classic / Equipped / Ember / Win Club Circuit stage 3 / Tidal / Unlocks at ★ 6 / Neon Volt / Win City Open stage 2 / Sakura / Unlocks at ★ 15 / Frost /
- PASS a locked racket cannot be equipped
- PASS progress kept after reload — Level 4, ★ 3/36, stage 1 won: true
- PASS SDK events seen — 0.5s game loading start > 1.8s game loading stop > 10.6s gameplay start > 101.1s gameplay stop > 102.0s rewarded ad > 107.0s gameplay start > 129.6s gameplay stop > 129.6s happytime > 135.4s gameplay start > 199.1s gameplay stop > 199.1s happytime > 200.0s rewarded ad > 205.0s happytime > 386.1s midgame ad > 392.0s game loading start > 392.6s game loading stop
- PASS loading stop comes before the first gameplay start
- PASS no 404 or other failed responses
- PASS no page errors
- PASS SDK muteAudio setting silences the game
- PASS tutorial hint stays up until skipped and closes on Got it
- PASS Play button inside 800x450 without scrolling — bottom 255px
- PASS menu text >= 11px at 800x450
- PASS match HUD and hint text >= 11px at 800x450
- PASS result text >= 11px at 800x450
- PASS phone: racket row fits the 390px width — 41-349px
- PASS phone: tap on Play starts gameplay
- PASS phone: full match plays to the result screen
- PASS phone: no shot callout over the result sheet
- PASS phone: no page errors

Console errors: 0
