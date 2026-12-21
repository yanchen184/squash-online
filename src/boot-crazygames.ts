import './platform/cg-bridge.js';
import { setLang } from './i18n';
import { setPlatform } from './platform';
import { crazyGamesPlatform } from './platform/crazygames';

/** CrazyGames 版入口：先完成 SDK init、決定語言與平台，再載入遊戲本體（字串表在模組載入時就依語言建立） */
async function boot(): Promise<void> {
  const bridge = window.CGBridge;
  if (!bridge) throw new Error('cg-bridge.js did not install window.CGBridge');
  bridge.loadingStart();
  await bridge.init();
  setLang(bridge.lang);
  setPlatform(crazyGamesPlatform(bridge));
  await import('./main');
}

void boot();
