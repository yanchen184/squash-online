import { afterEach, describe, expect, it, vi } from 'vitest';
import { Music } from '../src/audio/music';
import { MUSIC_BUS, Sfx, SFX_BUS, type Sound } from '../src/audio/sfx';
import { CombinedInput, type InputSource } from '../src/game/input';
import { DIVE_TAP_MS, HOLD_KEYS, lungeTap, PRESS_KEYS } from '../src/game/keys';
import { stickBits, TouchPad } from '../src/game/touch';
import { progressText, NO_PROGRESS, TutorialRun } from '../src/game/tutorial';
import {
  IN_BACK, IN_BOAST, IN_DIVE, IN_DROP, IN_FORWARD, IN_KILL, IN_LEFT, IN_LOB, IN_LUNGE, IN_RBOAST, IN_RIGHT, IN_SWING, IN_VARIANT,
} from '../src/sim/input';

describe('virtual stick', () => {
  const r = 56;
  it('ignores small offsets and maps screen up to forward', () => {
    expect(stickBits(5, -8, r)).toBe(0);
    expect(stickBits(0, -40, r)).toBe(IN_FORWARD);
    expect(stickBits(0, 40, r)).toBe(IN_BACK);
    expect(stickBits(-40, 0, r)).toBe(IN_LEFT);
    expect(stickBits(40, 0, r)).toBe(IN_RIGHT);
  });

  it('presses two directions on a diagonal push', () => {
    expect(stickBits(35, -35, r)).toBe(IN_FORWARD | IN_RIGHT);
    expect(stickBits(-35, 35, r)).toBe(IN_BACK | IN_LEFT);
  });
});

describe('touch pad', () => {
  it('latches a shot press for one read and keeps the stick direction', () => {
    const pad = new TouchPad();
    pad.setStick(IN_LEFT);
    pad.press('drive');
    expect(pad.read()).toBe(IN_LEFT | IN_SWING);
    expect(pad.read()).toBe(IN_LEFT);
  });

  it('sends every shot button as its own shot key', () => {
    const pad = new TouchPad();
    const sent = (['drive', 'drop', 'lob', 'kill', 'boast', 'rboast'] as const).map((b) => {
      pad.press(b);
      return pad.read();
    });
    expect(sent).toEqual([IN_SWING, IN_DROP, IN_LOB, IN_KILL, IN_BOAST, IN_RBOAST]);
  });

  it('holds the variant bit while the variant button is down', () => {
    const pad = new TouchPad();
    pad.holdVariant(true);
    pad.press('drop');
    expect(pad.read()).toBe(IN_VARIANT | IN_DROP);
    expect(pad.read()).toBe(IN_VARIANT);
    pad.holdVariant(false);
    expect(pad.read()).toBe(0);
  });

  it('a lunge tap lunges, a second tap within the dive window dives', () => {
    const pad = new TouchPad();
    pad.press('lunge', 1000);
    expect(pad.read()).toBe(IN_LUNGE);
    pad.press('lunge', 1000 + DIVE_TAP_MS - 10);
    expect(pad.read()).toBe(IN_DIVE);
    pad.press('lunge', 3000);
    expect(pad.read()).toBe(IN_LUNGE);
  });
});

describe('keyboard taps', () => {
  it('a second lunge key-down within the dive window is a dive', () => {
    expect(lungeTap(1000, -Infinity)).toBe(IN_LUNGE);
    expect(lungeTap(1200, 1000)).toBe(IN_DIVE);
    expect(lungeTap(1000 + DIVE_TAP_MS + 1, 1000)).toBe(IN_LUNGE);
  });

  it('maps J K L I U O to the six shot keys and Shift to the held variant', () => {
    expect([PRESS_KEYS.KeyJ, PRESS_KEYS.KeyK, PRESS_KEYS.KeyL, PRESS_KEYS.KeyI, PRESS_KEYS.KeyU, PRESS_KEYS.KeyO])
      .toEqual([IN_SWING, IN_DROP, IN_LOB, IN_KILL, IN_BOAST, IN_RBOAST]);
    expect(HOLD_KEYS.ShiftLeft).toBe(IN_VARIANT);
    expect(PRESS_KEYS.Space).toBe(IN_LUNGE);
  });
});

describe('combined input', () => {
  const source = (bits: number): InputSource & { attached: boolean } => ({
    attached: false,
    attach() { this.attached = true; },
    detach() { this.attached = false; },
    read: () => bits,
  });

  it('ORs every source into one value and attaches all of them', () => {
    const a = source(IN_LEFT);
    const b = source(IN_SWING);
    const input = new CombinedInput([a, b]);
    input.attach();
    expect(a.attached && b.attached).toBe(true);
    expect(input.read()).toBe(IN_LEFT | IN_SWING);
    input.detach();
    expect(a.attached || b.attached).toBe(false);
  });
});

describe('tutorial texts per control scheme', () => {
  it('names the stick and the swing button on touch', () => {
    const run = new TutorialRun(1, false, 11);
    expect(run.view('touch').instruction).toContain('搖桿');
    expect(run.view('keys').instruction).toContain('方向鍵');
    expect(progressText(0, NO_PROGRESS, 'touch')).not.toContain('空白鍵');
  });
});

/** Fake Web Audio graph that records every voice so loudness can be estimated without a browser. */
type Param = { value: number; peak: number; setValueAtTime(v: number): void; exponentialRampToValueAtTime(v: number): void };
const param = (value = 0): Param => ({
  value,
  peak: 0,
  setValueAtTime(v) { this.peak = Math.max(this.peak, v); },
  exponentialRampToValueAtTime(v) { this.peak = Math.max(this.peak, v); },
});
interface FakeNode { kind: string; type?: string; gain?: Param; frequency?: Param; Q?: Param; next?: FakeNode; connect(n: FakeNode): FakeNode }
const node = (kind: string, extra: Partial<FakeNode> = {}): FakeNode => ({
  kind,
  ...extra,
  connect(n) { this.next = n; return n; },
});

class FakeContext {
  readonly sampleRate = 48000;
  currentTime = 0;
  state = 'running';
  readonly destination = node('destination');
  readonly sources: FakeNode[] = [];
  createGain() { return node('gain', { gain: param(1) }); }
  createDynamicsCompressor() { return node('compressor', { threshold: param(), ratio: param() } as Partial<FakeNode>); }
  createBiquadFilter() { return node('filter', { frequency: param(), Q: param() }); }
  createOscillator() {
    const n = node('osc', { frequency: param() });
    Object.assign(n, { start() {}, stop() {} });
    this.sources.push(n);
    return n;
  }
  createBufferSource() {
    const n = node('noise');
    Object.assign(n, { start() {}, stop() {} });
    this.sources.push(n);
    return n;
  }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; }
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

const WAVE_RMS: Record<string, number> = { sine: Math.SQRT1_2, triangle: 1 / Math.sqrt(3), square: 1 };

/** RMS estimate of one voice: its envelope peak times the RMS of the waveform (bandpassed noise keeps bandwidth/Nyquist of the power). */
function voiceLevel(src: FakeNode, sampleRate: number): number {
  let level = src.kind === 'osc' ? WAVE_RMS[src.type!]! : 1 / Math.sqrt(3);
  let n = src.next;
  while (n && n.kind !== 'gain') {
    if (n.kind === 'filter' && n.type === 'bandpass') level *= Math.sqrt(Math.min(1, n.frequency!.value / n.Q!.value / (sampleRate / 2)));
    n = n.next;
  }
  return n ? level * n.gain!.peak : 0;
}

function loudness(ctx: FakeContext, from: number): number {
  return ctx.sources.slice(from).reduce((sum, s) => sum + voiceLevel(s, ctx.sampleRate), 0);
}

describe('sound balance', () => {
  afterEach(() => vi.useRealTimers());

  function measure(sound: Sound): number {
    const ctx = new FakeContext();
    const sfx = new Sfx(() => ctx as unknown as AudioContext);
    sfx.setVolume(1, true, false);
    sfx.unlock();
    const before = ctx.sources.length;
    sfx.play(sound);
    return loudness(ctx, before);
  }

  it('keeps the racket hit the loudest effect and the bounces below it', () => {
    const hit = measure('hit');
    const wall = measure('wall');
    const floor = measure('floor');
    expect(wall).toBeLessThan(hit);
    expect(floor).toBeLessThan(wall);
    for (const cue of ['tin', 'point', 'call', 'crowd'] as const) expect(measure(cue)).toBeLessThanOrEqual(hit * 0.7);
  });

  it('keeps one bar of music under the racket hit', () => {
    const ctx = new FakeContext();
    const music = new Music(ctx as unknown as BaseAudioContext, node('bus') as unknown as AudioNode);
    for (let b = 0; b < 4; b++) music.playBeat(b, b);
    const peakBeat = loudness(ctx, 0) * MUSIC_BUS;
    expect(MUSIC_BUS).toBeLessThan(SFX_BUS);
    expect(peakBeat).toBeLessThan(measure('hit'));
  });

  it('honours the sound and music switches', () => {
    vi.useFakeTimers();
    const ctx = new FakeContext();
    const sfx = new Sfx(() => ctx as unknown as AudioContext);
    sfx.setVolume(0.8, false, true);
    sfx.unlock();
    expect(sfx.musicPlaying).toBe(true);
    const before = ctx.sources.length;
    sfx.play('hit');
    expect(ctx.sources.length).toBe(before);
    sfx.setVolume(0.8, true, false);
    expect(sfx.musicPlaying).toBe(false);
    sfx.play('hit');
    expect(ctx.sources.length).toBeGreaterThan(before);
    sfx.dispose();
  });
});
