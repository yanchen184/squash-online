import { describe, expect, test } from 'vitest';
import { shotCall } from '../src/game/shotcall';

describe('shot callout', () => {
  test.each([
    ['drive', '抽球！'], ['cross', '抽球！'], ['drop', '短球！'], ['lob', '高球！'], ['kill', '殺球！'],
    ['boast', '反角！'], ['rboast', '逆反角！'], ['bwboast', '後牆！'], ['retrieve', '救球！'],
  ] as const)('%s calls %s', (shot, text) => {
    expect(shotCall(shot, null)?.text).toBe(text);
  });

  test('only the kill and the smash are power calls', () => {
    expect(shotCall('kill', null)?.heavy).toBe(true);
    expect(shotCall('drive', 'smash')).toEqual({ text: '跳殺！', heavy: true });
    expect(shotCall('kill', 'slice')).toEqual({ text: '切削！', heavy: true });
    expect(shotCall('lob', null)?.heavy).toBe(false);
  });

  test('a serve is not called', () => {
    expect(shotCall('serve', null)).toBeNull();
  });
});
