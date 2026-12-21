/** 遊戲對發佈平台的依賴：存檔、廣告、遊玩狀態回報、靜音、裝置類型 */
export type DeviceType = 'desktop' | 'mobile' | 'tablet';

export interface AdHooks {
  readonly onPause?: () => void;
  readonly onResume?: (shown: boolean) => void;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Platform {
  readonly id: 'web' | 'crazygames';
  /** 平台回報的裝置類型；null 表示平台不提供，改用 pointer 媒體查詢 */
  readonly device: DeviceType | null;
  readonly storage: KeyValueStore | null;
  /** 平台有廣告可播時為 true */
  readonly adsAvailable: boolean;
  readonly muted: boolean;
  onMuteChange(fn: (muted: boolean) => void): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  midgame(hooks: AdHooks): Promise<boolean>;
  rewarded(hooks: AdHooks): Promise<boolean>;
}

/** 平台旗標：CrazyGames 建置時為 true，正式站建置時為 false（Vite 編譯期替換，未用到的分支會被移除） */
export const IS_CRAZYGAMES: boolean = import.meta.env.MODE === 'crazygames';

function localStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const webPlatform: Platform = {
  id: 'web',
  device: null,
  storage: localStore(),
  adsAvailable: false,
  muted: false,
  onMuteChange: () => undefined,
  loadingStop: () => undefined,
  gameplayStart: () => undefined,
  gameplayStop: () => undefined,
  happytime: () => undefined,
  midgame: () => Promise.resolve(false),
  rewarded: () => Promise.resolve(false),
};

let current: Platform = webPlatform;

export function setPlatform(next: Platform): void {
  current = next;
}

export function platform(): Platform {
  return current;
}
