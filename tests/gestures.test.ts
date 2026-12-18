import { describe, expect, test } from 'vitest';
import { HABITS, habitShare, keyOfGesture } from '../scripts/feel/gestures';

describe('phone swipes pick the shot they look like', () => {
  test.each([
    ['drop', 'short slow nudge'],
    ['kill', 'long fast flick'],
    ['lob', 'long unhurried pull'],
    ['drive', 'medium brisk swipe'],
  ] as const)('%s from a %s comes out at least 80%% of the time', (key, _gesture) => {
    expect(habitShare(HABITS[key])[key]).toBeGreaterThanOrEqual(0.8);
  });

  test('typical swipes land on their shot', () => {
    expect(keyOfGesture({ lengthPx: 35, durationMs: 320, lift: 1, dwellMs: 60 })).toBe('drop');
    expect(keyOfGesture({ lengthPx: 120, durationMs: 110, lift: 0.85, dwellMs: 0 })).toBe('kill');
    expect(keyOfGesture({ lengthPx: 110, durationMs: 400, lift: 1, dwellMs: 60 })).toBe('lob');
    expect(keyOfGesture({ lengthPx: 68, durationMs: 160, lift: 0.95, dwellMs: 0 })).toBe('drive');
  });
});
