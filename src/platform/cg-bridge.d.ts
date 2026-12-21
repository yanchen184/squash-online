export {};

interface CGAdHooks {
  onPause?: () => void;
  onResume?: (shown: boolean) => void;
}

export interface CGBridgeApi {
  init(): Promise<unknown>;
  readonly available: boolean;
  readonly environment: string;
  readonly lang: 'zh' | 'en';
  readonly isMuted: boolean;
  readonly adActive: boolean;
  readonly deviceType: 'desktop' | 'mobile' | 'tablet';
  onMuteChange(fn: (muted: boolean) => void): void;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  midgame(hooks?: CGAdHooks): Promise<boolean>;
  rewarded(hooks?: CGAdHooks): Promise<boolean>;
  readonly storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  };
}

declare global {
  interface Window {
    CGBridge?: CGBridgeApi;
  }
}
