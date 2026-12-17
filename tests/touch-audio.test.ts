import { afterEach, describe, expect, it, vi } from 'vitest';
import { Music } from '../src/audio/music';
import { MUSIC_BUS, Sfx, SFX_BUS, type Sound } from '../src/audio/sfx';
import { CombinedInput, type InputSource } from '../src/game/input';
import { stickBits, TouchPad } from '../src/game/touch';
import { progressText, NO_PROGRESS, TutorialRun } from '../src/game/tutorial';
import { SWING_TICKS } from '../src/sim/constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from '../src/sim/input';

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
  it('latches a swing press until the next read and keeps the stick direction', () => {
    const pad = new TouchPad();
    pad.setStick(IN_LEFT);
    pad.press('swing');
    expect(pad.read()).toBe(IN_LEFT | IN_SWING);
    expect(pad.read()).toBe(IN_LEFT);
  });

  it('holds the shot direction of a shot button for a whole swing, then returns to the stick', () => {
    const pad = new TouchPad();
    pad.setStick(IN_RIGHT);
    pad.press('lob');
    const reads = Array.from({ length: SWING_TICKS + 1 }, () => pad.read());
    expect(reads[0]).toBe(IN_BACK | IN_SWING);
    expect(reads.slice(1, SWING_TICKS)).toEqual(Array(SWING_TICKS - 1).fill(IN_BACK));
    expect(reads[SWING_TICKS]).toBe(IN_RIGHT);
  });

  it('maps drop and cross buttons to the keyboard shot directions', () => {
    const pad = new TouchPad();
    pad.press('drop');
    expect(pad.read()).toBe(IN_FORWARD | IN_SWING);
    pad.reset();
    pad.press('cross');
    expect(pad.read()).toBe(IN_LEFT | IN_SWING);
    pad.reset();
    expect(pad.read()).toBe(0);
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
