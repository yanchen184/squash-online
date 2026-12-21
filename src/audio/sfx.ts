import { Music } from './music';

/**
 * Sound effects and music synthesised with the Web Audio API at runtime. No audio files are shipped.
 * Mix: effects bus and music bus → master gain → limiter → speakers.
 */
export type Sound = 'hit' | 'wall' | 'floor' | 'tin' | 'point' | 'call' | 'crowd' | 'tick' | 'shout' | 'killShout';

/** Minimum gap between two plays of the same sound, in seconds. */
const MIN_GAP = 0.03;
/** Bus gains: music sits under the effects so the hit stays the loudest thing in the mix. */
export const SFX_BUS = 1;
export const MUSIC_BUS = 0.32;

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private music: Music | null = null;
  private volume = 0.7;
  private sfxOn = true;
  private musicOn = true;
  private muted = false;
  private readonly last = new Map<Sound, number>();

  constructor(private readonly createContext: () => AudioContext | null = () =>
    typeof AudioContext === 'undefined' ? null : new AudioContext()) {}

  /** Creates the audio context; call from a user gesture so the browser lets it start. */
  unlock(): void {
    if (!this.ctx) {
      const ctx = this.createContext();
      if (!ctx) return;
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(limiter);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = SFX_BUS;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = MUSIC_BUS;
      this.musicBus.connect(this.master);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.music = new Music(ctx, this.musicBus);
      this.apply();
    }
    if (this.muted) void this.ctx.suspend();
    else if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Platform mute: suspends the audio context so nothing plays until unmuted. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx) return;
    if (muted) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** Master volume 0..1 and the two switches. */
  setVolume(volume: number, sfxOn: boolean, musicOn: boolean): void {
    this.volume = volume;
    this.sfxOn = sfxOn;
    this.musicOn = musicOn;
    this.apply();
  }

  get musicPlaying(): boolean {
    return this.music?.playing ?? false;
  }

  private apply(): void {
    if (this.master) this.master.gain.value = this.volume;
    if (this.sfxBus) this.sfxBus.gain.value = this.sfxOn ? SFX_BUS : 0;
    if (!this.music) return;
    if (this.musicOn && this.volume > 0) this.music.start();
    else this.music.stop();
  }

  /** `strength` 0..1 scales loudness. */
  play(sound: Sound, strength = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.sfxOn || this.volume === 0) return;
    const t = ctx.currentTime;
    if (t - (this.last.get(sound) ?? -1) < MIN_GAP) return;
    this.last.set(sound, t);
    const k = Math.max(0.1, Math.min(1, strength));
    switch (sound) {
      case 'hit':
        this.tone('triangle', 210, 120, 0.07, 0.6 * k, t);
        this.burst(2400, 4, 0.05, 0.7 * k, t);
        break;
      case 'wall':
        this.tone('sine', 140, 80, 0.09, 0.32 * k, t);
        this.burst(900, 1.5, 0.06, 0.3 * k, t);
        break;
      case 'floor':
        this.tone('sine', 95, 60, 0.07, 0.22 * k, t);
        break;
      case 'tin':
        this.tone('square', 740, 700, 0.28, 0.09, t);
        this.tone('square', 1110, 1050, 0.22, 0.06, t);
        break;
      case 'point':
        this.tone('sine', 660, 660, 0.14, 0.2, t);
        this.tone('sine', 990, 990, 0.22, 0.2, t + 0.12);
        break;
      case 'call':
        this.tone('triangle', 1250, 1180, 0.18, 0.24, t);
        this.tone('triangle', 1250, 1180, 0.3, 0.24, t + 0.22);
        break;
      case 'crowd':
        this.swell(1.4 + k, 0.3 * k, t);
        break;
      case 'tick':
        this.tone('square', 1500 + 700 * k, 1400 + 700 * k, 0.025, 0.05 + 0.07 * k, t);
        break;
      case 'shout':
        this.tone('sawtooth', 420, 260, 0.12, 0.12 * k, t);
        this.burst(1400, 2, 0.06, 0.18 * k, t);
        break;
      case 'killShout':
        this.tone('sawtooth', 360, 150, 0.2, 0.18 * k, t);
        this.tone('square', 120, 50, 0.26, 0.2 * k, t);
        this.burst(700, 1.2, 0.14, 0.35 * k, t);
        break;
    }
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, gain: number, at: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(g).connect(this.sfxBus!);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  private burst(freq: number, q: number, dur: number, gain: number, at: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(at);
    src.stop(at + dur + 0.02);
  }

  /** Crowd: band-limited noise that rises and falls. */
  private swell(dur: number, gain: number, at: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  dispose(): void {
    this.music?.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}

