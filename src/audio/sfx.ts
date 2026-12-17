/**
 * Sound effects synthesised with the Web Audio API at runtime. No audio files are shipped.
 */
export type Sound = 'hit' | 'wall' | 'floor' | 'tin' | 'point' | 'call' | 'crowd';

/** Minimum gap between two plays of the same sound, in seconds. */
const MIN_GAP = 0.03;

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;
  private readonly last = new Map<Sound, number>();

  /** Creates the audio context; call from a user gesture so the browser lets it start. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    this.applyGain();
  }

  private applyGain(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  /** `strength` 0..1 scales loudness. */
  play(sound: Sound, strength = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || this.volume === 0) return;
    const t = ctx.currentTime;
    if (t - (this.last.get(sound) ?? -1) < MIN_GAP) return;
    this.last.set(sound, t);
    const k = Math.max(0.1, Math.min(1, strength));
    switch (sound) {
      case 'hit':
        this.tone('triangle', 210, 120, 0.07, 0.5 * k, t);
        this.burst(2400, 4, 0.05, 0.45 * k, t);
        break;
      case 'wall':
        this.tone('sine', 140, 80, 0.09, 0.45 * k, t);
        this.burst(900, 1.5, 0.06, 0.25 * k, t);
        break;
      case 'floor':
        this.tone('sine', 95, 60, 0.07, 0.3 * k, t);
        break;
      case 'tin':
        this.tone('square', 740, 700, 0.28, 0.12, t);
        this.tone('square', 1110, 1050, 0.22, 0.08, t);
        break;
      case 'point':
        this.tone('sine', 660, 660, 0.14, 0.22, t);
        this.tone('sine', 990, 990, 0.22, 0.22, t + 0.12);
        break;
      case 'call':
        this.tone('triangle', 1250, 1180, 0.18, 0.2, t);
        this.tone('triangle', 1250, 1180, 0.3, 0.2, t + 0.22);
        break;
      case 'crowd':
        this.swell(1.4 + k, 0.18 * k, t);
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
    osc.connect(g).connect(this.master!);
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
    src.connect(f).connect(g).connect(this.master!);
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
    src.connect(f).connect(g).connect(this.master!);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
