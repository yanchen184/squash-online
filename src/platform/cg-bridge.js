/*
 * CrazyGames HTML5 SDK v3 bridge shared by every game in this repo.
 * Load order in index.html:
 *   <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
 *   <script src="cg-bridge.js"></script>
 * Exposes window.CGBridge. When the SDK is missing or its environment is
 * "disabled", every call becomes a no-op and ads resolve as "not shown".
 */
(function () {
  'use strict';

  let sdk = null;
  let initPromise = null;
  let inGameplay = false;
  let adBusy = false;
  let adMuted = false;
  let settingsMuted = false;
  let lang = 'en';
  let blocker = null;
  const muteListeners = new Set();

  const log = (...args) => console.info('[CGBridge]', ...args);

  function emitMute() {
    const m = adMuted || settingsMuted;
    muteListeners.forEach((fn) => {
      try { fn(m); } catch (e) { console.error('[CGBridge] mute listener failed', e); }
    });
  }

  function pickLang(locale) {
    return /^zh/i.test(locale || '') ? 'zh' : 'en';
  }

  function applyDevice(type) {
    const device = type === 'mobile' || type === 'tablet' ? type : 'desktop';
    document.documentElement.dataset.device = device;
    document.documentElement.classList.toggle('cg-touch', device !== 'desktop');
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const api = window.CrazyGames && window.CrazyGames.SDK;
      if (!api) {
        log('SDK script not loaded, running without SDK');
      } else {
        try {
          await api.init();
          if (api.environment !== 'disabled') sdk = api;
          log('SDK environment', api.environment);
        } catch (e) {
          console.warn('[CGBridge] SDK init failed, running without SDK', e);
        }
      }
      const info = sdk ? sdk.user.systemInfo : null;
      lang = pickLang(info && info.locale ? info.locale : navigator.language);
      document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
      applyDevice(info ? info.device.type : (matchMedia('(pointer:coarse)').matches ? 'mobile' : 'desktop'));
      if (sdk) {
        settingsMuted = !!sdk.game.settings.muteAudio;
        sdk.game.addSettingsChangeListener((s) => {
          settingsMuted = !!s.muteAudio;
          emitMute();
        });
      }
      emitMute();
      return api;
    })();
    return initPromise;
  }

  function call(fn) {
    if (!sdk) return;
    try { fn(sdk); } catch (e) { console.warn('[CGBridge] SDK call failed', e); }
  }

  function showBlocker(on) {
    if (!blocker) {
      blocker = document.createElement('div');
      blocker.id = 'cg-ad-blocker';
      blocker.setAttribute('aria-busy', 'true');
      blocker.style.cssText =
        'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.35);display:none;' +
        'align-items:center;justify-content:center;cursor:wait;touch-action:none';
      blocker.innerHTML =
        '<div style="width:38px;height:38px;border-radius:50%;border:4px solid rgba(255,255,255,.35);' +
        'border-top-color:#fff;animation:cgspin 0.9s linear infinite"></div>' +
        '<style>@keyframes cgspin{to{transform:rotate(360deg)}}</style>';
      ['pointerdown', 'pointerup', 'click', 'touchstart', 'keydown'].forEach((t) =>
        blocker.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); }, true));
      document.body.appendChild(blocker);
    }
    blocker.style.display = on ? 'flex' : 'none';
  }

  /**
   * Requests an ad. The UI is blocked from request until adFinished/adError,
   * audio is muted only after adStarted. Resolves true only on adFinished.
   * hooks.onPause / hooks.onResume let the game freeze its own loop.
   */
  function requestAd(type, hooks) {
    hooks = hooks || {};
    if (!sdk || adBusy) return Promise.resolve(false);
    adBusy = true;
    showBlocker(true);
    const swallowKeys = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    window.addEventListener('keydown', swallowKeys, true);
    if (hooks.onPause) hooks.onPause();
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok, err) => {
        if (done) return;
        done = true;
        adBusy = false;
        adMuted = false;
        emitMute();
        window.removeEventListener('keydown', swallowKeys, true);
        showBlocker(false);
        if (err) log(type, 'ad error', err && err.code);
        if (hooks.onResume) hooks.onResume(ok);
        resolve(ok);
      };
      try {
        sdk.ad.requestAd(type, {
          adStarted: () => { adMuted = true; emitMute(); log(type, 'ad started'); },
          adFinished: () => finish(true),
          adError: (e) => finish(false, e || { code: 'other' }),
        });
      } catch (e) {
        finish(false, e);
      }
    });
  }

  function makeStorage() {
    const backing = () => (sdk && sdk.data ? sdk.data : window.localStorage);
    const guard = (fn, fallback) => {
      try { return fn(backing()); } catch (e) {
        console.warn('[CGBridge] storage failed', e);
        return fallback;
      }
    };
    return {
      getItem: (k) => guard((s) => s.getItem(k), null),
      setItem: (k, v) => guard((s) => s.setItem(k, String(v)), undefined),
      removeItem: (k) => guard((s) => s.removeItem(k), undefined),
    };
  }

  window.CGBridge = {
    init,
    get available() { return !!sdk; },
    get environment() { return sdk ? sdk.environment : 'none'; },
    get lang() { return lang; },
    get isMuted() { return adMuted || settingsMuted; },
    get adActive() { return adBusy; },
    get deviceType() { return document.documentElement.dataset.device || 'desktop'; },
    t(en, zh) { return lang === 'zh' && zh ? zh : en; },
    onMuteChange(fn) {
      muteListeners.add(fn);
      fn(adMuted || settingsMuted);
      return () => muteListeners.delete(fn);
    },
    loadingStart() { call((s) => s.game.loadingStart()); },
    loadingStop() { call((s) => s.game.loadingStop()); },
    gameplayStart() {
      if (inGameplay) return;
      inGameplay = true;
      call((s) => s.game.gameplayStart());
    },
    gameplayStop() {
      if (!inGameplay) return;
      inGameplay = false;
      call((s) => s.game.gameplayStop());
    },
    happytime() { call((s) => s.game.happytime()); },
    midgame(hooks) { return requestAd('midgame', hooks); },
    rewarded(hooks) { return requestAd('rewarded', hooks); },
    storage: makeStorage(),
  };
})();
