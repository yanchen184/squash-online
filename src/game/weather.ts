/** 天氣只影響畫面：天空、燈光色調與粒子，不進 sim。 */
export const WEATHER_IDS = ['clear', 'dusk', 'night', 'sakura', 'snow', 'aurora'] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];
export type WeatherChoice = WeatherId | 'random';

export const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: '晴天',
  dusk: '黃昏',
  night: '夜晚・螢火蟲',
  sakura: '櫻花',
  snow: '下雪',
  aurora: '極光',
};

export function isWeather(value: unknown): value is WeatherId {
  return typeof value === 'string' && (WEATHER_IDS as readonly string[]).includes(value);
}

/** 設定值轉成實際天氣；random 用 random() 抽一個 */
export function resolveWeather(choice: WeatherChoice, random: () => number = Math.random): WeatherId {
  if (choice !== 'random') return choice;
  return WEATHER_IDS[Math.min(WEATHER_IDS.length - 1, Math.floor(random() * WEATHER_IDS.length))]!;
}
