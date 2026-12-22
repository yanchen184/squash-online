import { describe, expect, test, vi } from 'vitest';
import { ShotCallout, shotCall } from '../src/game/shotcall';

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

  test('clear hides a callout that is still showing', () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout, innerWidth: 800 });
    const classes = new Set<string>();
    const el = {
      hidden: true, textContent: '', dataset: {}, style: {}, offsetWidth: 80, offsetHeight: 30,
      classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
    } as unknown as HTMLElement;
    const callout = new ShotCallout(el);
    callout.show({ side: 0, shot: 'kill', variant: null }, 0, 400, 300);
    expect(el.hidden).toBe(false);
    callout.clear();
    expect(el.hidden).toBe(true);
    expect(classes.has('pop')).toBe(false);
    vi.unstubAllGlobals();
  });
});
