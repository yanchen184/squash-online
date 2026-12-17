import { describe, expect, it } from 'vitest';
import { RoomCore } from '../src/net/room';
import { defaultSettings, parseSettings } from '../src/game/settings';
import { isWeather, resolveWeather, WEATHER_IDS, WEATHER_LABELS } from '../src/game/weather';

describe('weather', () => {
  it('has six weathers, each with a label', () => {
    expect(WEATHER_IDS).toEqual(['clear', 'dusk', 'night', 'sakura', 'snow', 'aurora']);
    for (const id of WEATHER_IDS) expect(WEATHER_LABELS[id]).toBeTruthy();
    expect(isWeather('fog')).toBe(false);
  });

  it('random picks every weather across the range; a fixed choice is kept', () => {
    const picked = new Set([0, 0.2, 0.4, 0.6, 0.8, 0.999].map((r) => resolveWeather('random', () => r)));
    expect([...picked].sort()).toEqual([...WEATHER_IDS].sort());
    expect(resolveWeather('snow', () => 0)).toBe('snow');
  });

  it('settings default to random and reject unknown weather', () => {
    const fb = defaultSettings(false);
    expect(fb.weather).toBe('random');
    expect(parseSettings(JSON.stringify({ ...fb, weather: 'aurora' }), fb).weather).toBe('aurora');
    expect(parseSettings(JSON.stringify({ ...fb, weather: 'fog' }), fb).weather).toBe('random');
  });

  it('the room broadcasts the weather chosen at creation to both players', () => {
    const r = new RoomCore('ABCD', 1, 'sakura');
    r.join('a', 'Ann');
    r.join('b', 'Bo');
    r.configure('a', 1);
    r.setReady('a', true, 1);
    const starts = r.setReady('b', true, 1).filter((o) => o.msg.t === 'start');
    expect(starts).toEqual([{ to: 'all', msg: expect.objectContaining({ weather: 'sakura' }) }]);
  });
});
