import { moveBits } from '../sim/ai';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_SWING } from '../sim/input';
import type { MatchState, Mode, ShotType, SimEvent } from '../sim/types';
import { LocalSession } from './local';
import type { Frame } from './session';

export type ShotGroup = 'drive' | 'cross' | 'short' | 'lob';
export const SHOT_GROUPS: readonly ShotGroup[] = ['drive', 'cross', 'short', 'lob'];
export const GROUP_TEXT: Record<ShotGroup, string> = { drive: '直線', cross: '斜線', short: '短球', lob: '高球' };
const GROUP_BITS: Record<ShotGroup, number> = { drive: 0, cross: IN_LEFT, short: IN_FORWARD, lob: IN_BACK };

export function groupOf(shot: ShotType): ShotGroup | null {
  if (shot === 'drive' || shot === 'cross' || shot === 'lob') return shot;
  if (shot === 'drop' || shot === 'boast') return 'short';
  return null;
}

/** Lesson 1: the spot to walk to before returning balls. */
export const TARGET = { x: 1.9, z: 7.0 };
export const TARGET_RADIUS = 0.45;
export const MOVE_HITS = 3;

export interface Lesson {
  readonly title: string;
  readonly instruction: string;
  /** The same instruction worded for the on-screen stick and buttons. */
  readonly touchInstruction: string;
  readonly mode: Mode;
}

/** Which controls the wording refers to. */
export type ControlScheme = 'keys' | 'touch';

export const LESSONS: readonly Lesson[] = [
  { title: '移動與擊球', instruction: '用方向鍵走到綠圈，再按空白鍵把發球機的球打回前牆 3 次', touchInstruction: '拖曳左下搖桿走到綠圈，再按揮拍把發球機的球打回前牆 3 次', mode: 'practice' },
  { title: '四種球路', instruction: '擊球瞬間按住方向：不按＝直線、左右＝斜線、前＝短球、後＝高球。四種各打一次', touchInstruction: '按揮拍＝直線，或直接按斜線、短球、高球鍵。四種各打一次', mode: 'practice' },
  { title: '計分與 Let', instruction: '對手擋在你身後，你揮拍會打到他。按空白鍵揮拍，看裁判怎麼判；再打完一分', touchInstruction: '對手擋在你身後，你揮拍會打到他。按揮拍，看裁判怎麼判；再打完一分', mode: 'match' },
];

export interface Progress {
  readonly reached: boolean;
  readonly hits: number;
  readonly groups: readonly ShotGroup[];
  readonly letSeen: boolean;
  readonly pointPlayed: boolean;
}

export const NO_PROGRESS: Progress = { reached: false, hits: 0, groups: [], letSeen: false, pointPlayed: false };

/** Applies one frame of play to a lesson's progress. Returns a new object. */
export function advance(lesson: number, p: Progress, s: MatchState, events: readonly SimEvent[]): Progress {
  let next = p;
  if (lesson === 0 && !next.reached) {
    const me = s.players[0];
    if (Math.hypot(me.x - TARGET.x, me.z - TARGET.z) <= TARGET_RADIUS) next = { ...next, reached: true };
  }
  for (const e of events) {
    if (e.type === 'hit' && e.side === 0) {
      if (lesson === 0 && next.reached) next = { ...next, hits: next.hits + 1 };
      const g = groupOf(e.shot);
      if (lesson === 1 && g && !next.groups.includes(g)) next = { ...next, groups: [...next.groups, g] };
    } else if (lesson === 2 && e.type === 'decision' && e.call === 'let') {
      next = { ...next, letSeen: true };
    } else if (lesson === 2 && e.type === 'rallyEnd' && next.letSeen) {
      next = { ...next, pointPlayed: true };
    }
  }
  return next;
}

export function lessonDone(lesson: number, p: Progress): boolean {
  if (lesson === 0) return p.reached && p.hits >= MOVE_HITS;
  if (lesson === 1) return SHOT_GROUPS.every((g) => p.groups.includes(g));
  return p.letSeen && p.pointPlayed;
}

export function progressText(lesson: number, p: Progress, scheme: ControlScheme = 'keys'): string {
  if (lesson === 0) return p.reached ? `回擊 ${Math.min(p.hits, MOVE_HITS)}／${MOVE_HITS}` : '走到綠圈';
  if (lesson === 1) return SHOT_GROUPS.map((g) => `${p.groups.includes(g) ? '✓' : '○'} ${GROUP_TEXT[g]}`).join('　');
  if (!p.letSeen) return scheme === 'touch' ? '按揮拍' : '按空白鍵揮拍';
  return p.pointPlayed ? '完成' : '11 分先到者贏一局，三局兩勝。打完這一分';
}

/** Lesson 3 scene: the opponent's ball comes back down the right; the opponent stands inside the player's swing space. */
export function stagedLet(base: MatchState): MatchState {
  return {
    ...base,
    phase: 'rally',
    phaseT: 0,
    shotsThisRally: 2,
    judgedShot: -1,
    lastRally: null,
    events: [],
    players: [
      { ...base.players[0], x: 4.6, z: 7.8, vx: 0, vz: 0, swingT: -1, cooldown: 0, swingHit: false, prevBits: 0, facing: 0 },
      { ...base.players[1], x: 4.15, z: 8.4, vx: 0, vz: 0, swingT: -1, cooldown: 0, swingHit: false, prevBits: 0, facing: 0 },
    ],
    ball: {
      ...base.ball,
      p: { x: 4.6, y: 1.3, z: 2 },
      v: { x: 0.5, y: 1.5, z: 7 },
      lastHitter: 1,
      needFront: false,
      floorBounces: 0,
      serve: false,
      sideBeforeFront: false,
      shot: 'drive',
      spin: { top: 0, side: 0 },
    },
  };
}

/** Wall-clock pause after a lesson is complete before the next one opens. */
export const LESSON_GAP_MS = 1400;
/** The autopilot swings this long after the lesson 3 scene appears. */
const PILOT_STAGE_MS = 1200;

export interface TutorialView {
  readonly lesson: number;
  readonly title: string;
  readonly instruction: string;
  readonly progress: string;
  readonly complete: boolean;
  readonly finished: boolean;
  readonly target: { x: number; z: number } | null;
}

/** Runs the three lessons in order; each lesson is a fresh local session. */
export class TutorialRun {
  private lesson = 0;
  private progress: Progress = NO_PROGRESS;
  private session: LocalSession;
  private staged: MatchState | null = null;
  private stageMs = 0;
  private swingQueued = false;
  private gapMs = -1;

  constructor(private readonly speed: number, private readonly autopilot: boolean, private readonly seed: number) {
    this.session = this.open(0);
  }

  get finished(): boolean {
    return this.lesson >= LESSONS.length;
  }

  get state(): MatchState {
    return this.staged ?? this.session.state;
  }

  private open(i: number): LocalSession {
    const lesson = LESSONS[i]!;
    const session = new LocalSession({ mode: lesson.mode, bestOf: 1, difficulty: 'easy', seed: this.seed + i, speed: this.speed, autopilot: this.autopilot });
    this.progress = NO_PROGRESS;
    this.gapMs = -1;
    this.swingQueued = false;
    this.stageMs = 0;
    this.staged = i === 2 ? stagedLet(session.state) : null;
    session.opponentActive = i !== 2;
    session.inputFilter = (bits, s, piloted) => this.filter(bits, s, piloted);
    return session;
  }

  /** Autopilot help so the tutorial completes in automated tests; a human's input passes through unchanged. */
  private filter(bits: number, s: MatchState, piloted: boolean): number {
    let out = bits;
    if (this.swingQueued) {
      this.swingQueued = false;
      out |= IN_SWING;
    }
    if (!piloted) return out;
    const me = s.players[0];
    if (this.lesson === 0 && !this.progress.reached) return moveBits(me, TARGET, 0.05);
    if (this.lesson === 1 && (me.swingT >= 0 || (out & IN_SWING) !== 0)) {
      const missing = SHOT_GROUPS.find((g) => !this.progress.groups.includes(g));
      if (missing) return (out & IN_SWING) | GROUP_BITS[missing];
    }
    return out;
  }

  skip(): void {
    this.lesson += 1;
    if (!this.finished) this.session = this.open(this.lesson);
  }

  frame(dtMs: number, read: () => number): Frame {
    if (this.staged) {
      this.stageMs += dtMs * this.speed;
      const swing = this.autopilot ? this.stageMs >= PILOT_STAGE_MS : (read() & IN_SWING) !== 0;
      if (!swing) return { prev: this.staged, curr: this.staged, alpha: 0, events: [] };
      this.session.reset(this.staged);
      this.staged = null;
      this.swingQueued = true;
    }
    const f = this.session.frame(dtMs, read);
    this.progress = advance(this.lesson, this.progress, f.curr, f.events);
    if (this.lesson === 2 && this.progress.letSeen) this.session.opponentActive = true;
    if (this.gapMs < 0 && lessonDone(this.lesson, this.progress)) this.gapMs = 0;
    else if (this.gapMs >= 0) {
      this.gapMs += dtMs;
      if (this.gapMs >= LESSON_GAP_MS) this.skip();
    }
    return f;
  }

  view(scheme: ControlScheme = 'keys'): TutorialView {
    const i = Math.min(this.lesson, LESSONS.length - 1);
    const lesson = LESSONS[i]!;
    return {
      lesson: i,
      title: lesson.title,
      instruction: scheme === 'touch' ? lesson.touchInstruction : lesson.instruction,
      progress: progressText(i, this.progress, scheme),
      complete: this.gapMs >= 0,
      finished: this.finished,
      target: i === 0 && !this.progress.reached ? TARGET : null,
    };
  }
}
