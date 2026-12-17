/**
 * Background music synthesised at runtime: a slow four-chord loop (pad, bass, soft hi-hat). No audio files.
 */
const BPM = 96;
const BEAT = 60 / BPM;
/** Each chord lasts one bar of four beats; frequencies in Hz (A minor, F, C, G). */
const CHORDS: readonly (readonly number[])[] = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [196, 261.63, 329.63],
  [196, 246.94, 293.66],
];
const BASS = [110, 87.31, 130.81, 98];
/** How far ahead notes are scheduled, in seconds, and how often the scheduler runs, in ms. */
const LOOKAHEAD = 0.3;
const TICK_MS = 100;

export class Music {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private beat = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode) {}

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.nextBeat = this.ctx.currentTime + 0.05;
    this.beat = 0;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    while (this.nextBeat < this.ctx.currentTime + LOOKAHEAD) {
      this.playBeat(this.beat, this.nextBeat);
      this.beat += 1;
      this.nextBeat += BEAT;
    }
  }

  /** One beat of the loop at time `at`. */
  playBeat(beat: number, at: number): void {
    const bar = Math.floor(beat / 4) % CHORDS.length;
    const inBar = beat % 4;
    if (inBar === 0) {
      for (const f of CHORDS[bar]!) this.note('triangle', f, at, BEAT * 4, 0.05);
      this.note('sine', BASS[bar]!, at, BEAT * 1.8, 0.14);
    }
    if (inBar === 2) this.note('sine', BASS[bar]!, at, BEAT * 1.6, 0.1);
    this.hat(at + BEAT / 2, 0.025);
  }

  private note(type: OscillatorType, freq: number, at: number, dur: number, gain: number): void {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.out);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  private hat(at: number, gain: number): void {
    const osc = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(7200, at);
    f.type = 'highpass';
    f.frequency.value = 6000;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
    osc.connect(f).connect(g).connect(this.out);
    osc.start(at);
    osc.stop(at + 0.06);
  }
}
