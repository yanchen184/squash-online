# wallrally CrazyGames verification (chromium)

Run at: 2026-12-21T23:35:43.285Z
Result: 47/47 passed

- PASS zip has index.html at its root
- PASS zip within CrazyGames limits (<=1500 files, <=250 MB) — 89 files, 7.7 MB
- PASS SDK runs in local mode
- PASS no online / lobby entry in the menu
- PASS menu in English — WallRally / Original 3D squash / Level 1 / 0/100 XP / ★ 0/36 / 1-day streak / Play: Club Circuit 1/4 / Tour map / Daily 
- PASS one click from the menu starts gameplay
- PASS initial download before first gameplay start <= 20 MB — 1.71 MB game + 0.03 MB SDK in 45 requests, 9.6 s
- PASS in-game tutorial hint in English — Arrows/WASD move. J drive, K drop, L lob, I kill / Got it
- PASS match HUD in English — You 0 : 0 CPU · Easy Games 0–0 Stamina Momentum Rival Pause
- PASS stage 1 match plays to the result screen
- PASS gameplay stop sent on the result screen
- PASS result screen in English with XP — You win / Games 1 : 0 / Rallies / 19 / Longest rally / 21 shots / Straight / 7 / Cross-court / 8 / Drop / 3 / Lob / 9 / Kill / 10 / Boast / 7 / Reverse boast / 
- PASS result shows total stars and a racket unlock teaser — Next racket / Ember / Win Club Circuit stage 3
- PASS double XP button requests a rewarded ad
- PASS rewarded: SDK reported adStarted
- PASS rewarded: UI blocked during ad
- PASS rewarded: game paused during ad
- PASS rewarded: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS rewarded: UI unblocked after ad
- PASS double XP confirmed and the offer removed
- PASS leaving the result within 3 minutes of the last ad shows no midgame ad
- PASS next stage starts gameplay
- PASS second match plays to the result screen
- PASS double XP rewarded flow exercised in one of the two matches
- PASS back to menu 3 minutes after the last ad requests a midgame ad
- PASS midgame: SDK reported adStarted
- PASS midgame: UI blocked during ad
- PASS midgame: game paused during ad
- PASS midgame: audio silent during ad — {"contexts":["suspended"],"media":[]}
- PASS midgame: UI unblocked after ad
- PASS player screen has the 7-racket row in English with one equipped — Racket / Classic / Equipped / Ember / Win Club Circuit stage 3 / Tidal / Unlocks at ★ 6 / Neon Volt / Win City Open stage 2 / Sakura / Unlocks at ★ 15 / Frost /
- PASS a locked racket cannot be equipped
- PASS progress kept after reload — Level 3, ★ 2/36, stage 1 won: true
- PASS SDK events seen — 0.3s game loading start > 0.7s game loading stop > 9.6s gameplay start > 88.6s gameplay stop > 88.6s happytime > 89.4s rewarded ad > 94.5s happytime > 102.8s gameplay start > 208.6s gameplay stop > 208.6s happytime > 275.6s midgame ad > 315.5s game loading start > 315.7s game loading stop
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
- PASS phone: no page errors

Console errors: 0
