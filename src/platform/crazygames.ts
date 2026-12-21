import type { CGBridgeApi } from './cg-bridge';
import type { Platform } from './index';

/** 把 window.CGBridge（cg-bridge.js）包成 Platform；SDK 不在時 CGBridge 的每個呼叫都是 no-op */
export function crazyGamesPlatform(bridge: CGBridgeApi): Platform {
  return {
    id: 'crazygames',
    get device() { return bridge.deviceType; },
    storage: bridge.storage,
    get adsAvailable() { return bridge.available; },
    get muted() { return bridge.isMuted; },
    onMuteChange: (fn) => { bridge.onMuteChange(fn); },
    loadingStop: () => bridge.loadingStop(),
    gameplayStart: () => bridge.gameplayStart(),
    gameplayStop: () => bridge.gameplayStop(),
    happytime: () => bridge.happytime(),
    midgame: (hooks) => bridge.midgame(hooks),
    rewarded: (hooks) => bridge.rewarded(hooks),
  };
}
