import './platform/cg-bridge.js';
import { applyLang, localizeDom } from './i18n/dom';
import { setPlatform } from './platform';
import { crazyGamesPlatform } from './platform/crazygames';

/** CrazyGames 版入口：先完成 SDK init、決定語言與平台，再載入遊戲本體（字串表在模組載入時就依語言建立） */
async function boot(): Promise<void> {
  const bridge = window.CGBridge;
  if (!bridge) throw new Error('cg-bridge.js did not install window.CGBridge');
  await bridge.init();
  bridge.loadingStart();
  applyLang(bridge.lang);
  setPlatform(crazyGamesPlatform(bridge));
  document.getElementById('login')?.remove();
  localizeDom(document);
  await import('./main');
  bridge.loadingStop();
}

void boot();
