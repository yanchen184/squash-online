import { tr } from '../i18n';
import { moveBits } from '../sim/ai';
import { MOMENTUM_MAX } from '../sim/constants';
import { IN_DIRS, IN_LUNGE, IN_SWING, IN_VARIANT, SHOT_KEY_BITS, SHOT_KEYS, type ShotKey } from '../sim/input';
import type { MatchState, Mode, ServeKind, ShotType, SimEvent } from '../sim/types';
import { LocalSession } from './local';
import type { Frame } from './session';

/** Lesson 1: the spot to walk to before returning balls. */
export const TARGET = { x: 1.9, z: 7.0 };
export const TARGET_RADIUS = 0.45;
export const MOVE_HITS = 3;

export type LessonKind = 'move' | 'shots' | 'variant' | 'footwork' | 'serves' | 'clear' | 'let';

export interface Lesson {
  readonly kind: LessonKind;
  readonly title: string;
  readonly instruction: string;
  /** The same instruction worded for the on-screen stick and buttons. */
  readonly touchInstruction: string;
  /** The same instruction for simple controls: tap the floor to run, pull and release to swing. */
  readonly simpleInstruction: string;
  readonly mode: Mode;
  /** Checklist items the lesson needs, each ticked by one matching play. */
  readonly items: readonly string[];
}

const SHOT_ITEMS: readonly ShotKey[] = ['drive', 'drop', 'lob', 'kill', 'boast', 'rboast'];
const SERVE_ITEMS: readonly ServeKind[] = ['lob', 'hard', 'slice', 'body', 'angle'];

export const ITEM_TEXT: Record<string, string> = {
  drive: tr('抽球'), drop: tr('短球'), lob: tr('高球'), kill: tr('殺球'), boast: tr('反角'), rboast: tr('逆反角'),
  variant: tr('變化球'), lunge: tr('弓步'), dive: tr('飛撲'), clear: tr('讓位'),
  'serve:lob': tr('高吊'), 'serve:hard': tr('重發'), 'serve:slice': tr('切削'), 'serve:body': tr('追身'), 'serve:angle': tr('角度'),
};

/** Shot key that serves each serve kind (see serveKindFor). */
const SERVE_KEY: Record<ServeKind, ShotKey> = { lob: 'lob', hard: 'drive', slice: 'drop', body: 'kill', angle: 'boast' };

export const LESSONS: readonly Lesson[] = [
  { kind: 'move', title: tr('移動與擊球'), mode: 'practice', items: [],
    instruction: tr('用方向鍵走到綠圈，再按 J 把發球機的球打回前牆 3 次'),
    touchInstruction: tr('拖曳左下搖桿走到綠圈，再按抽球把發球機的球打回前牆 3 次'),
    simpleInstruction: tr('點地板跑到綠圈。球來時按住往前牆方向拉、放開就擊球，打回前牆 3 次') },
  { kind: 'shots', title: tr('六種球路'), mode: 'practice', items: SHOT_ITEMS,
    instruction: tr('J 抽球、K 短球、L 高球、I 殺球、U 反角、O 逆反角，各打一次。擊球時按左右選直線或斜線'),
    touchInstruction: tr('抽球、短球、高球、殺球、反角、逆反角鍵各打一次。擊球時推搖桿左右選直線或斜線'),
    simpleInstruction: tr('往哪拉球就往哪飛；拉越快球越快，拉越遠球越高。輕拉慢放＝短球、拉中段＝抽球、拉長慢放＝高球、拉長快甩＝殺球、往側邊拉＝反角／逆反角') },
  { kind: 'variant', title: tr('變化球'), mode: 'practice', items: ['variant'],
    instruction: tr('氣勢條已滿。按住 Shift 再按任一球路鍵，打出一次變化球（切削、假動作短球、跳殺或欺敵）'),
    touchInstruction: tr('氣勢條已滿。按住「變化」再按任一球路鍵，打出一次變化球'),
    simpleInstruction: tr('氣勢條已滿。氣勢滿時拉出去擊球，會自動打出變化球（切削、假動作短球、跳殺或欺敵）') },
  { kind: 'footwork', title: tr('弓步與飛撲'), mode: 'practice', items: ['lunge', 'dive'],
    instruction: tr('球離你一步多時，按空白鍵弓步去接；更遠的低球連按兩下空白鍵飛撲。各接到一次。跑太多會累，累了會變慢；站在中間（T 點）休息回得比較快'),
    touchInstruction: tr('球離你一步多時按弓步去接；更遠的低球連按兩下弓步飛撲。各接到一次。跑太多會累，累了會變慢；站在中間（T 點）休息回得比較快'),
    simpleInstruction: tr('球離你一步多時直接拉出去擊球，會自動弓步；更遠的低球會自動飛撲。各接到一次。跑太多會累，累了會變慢；站在中間（T 點）休息回得比較快') },
  { kind: 'serves', title: tr('五種發球'), mode: 'match', items: SERVE_ITEMS.map((k) => `serve:${k}`),
    instruction: tr('發球時 J 重發、K 切削、L 高吊、I 追身、U 角度，各發一次。方向鍵可微調'),
    touchInstruction: tr('發球時抽球＝重發、短球＝切削、高球＝高吊、殺球＝追身、反角＝角度，各發一次'),
    simpleInstruction: tr('發球也用拉的：拉中段＝重發、輕拉慢放＝切削、拉長慢放＝高吊、拉長快甩＝追身、往側邊拉＝角度，各發一次') },
  { kind: 'clear', title: tr('讓位'), mode: 'match', items: ['clear'],
    instruction: tr('對手擊球時按空白鍵，自動讓出他的擊球路線。讓位不擋路，就不會被判 Stroke'),
    touchInstruction: tr('對手擊球時按弓步，自動讓出他的擊球路線。讓位不擋路，就不會被判 Stroke'),
    simpleInstruction: tr('站在對手旁邊等他擊球。你擋到他時會自動讓位，讓位不擋路，就不會被判 Stroke') },
  { kind: 'let', title: tr('計分與 Let'), mode: 'match', items: [],
    instruction: tr('對手擋在你身後，你揮拍會打到他。按 J 揮拍，看裁判怎麼判；再打完一分'),
    touchInstruction: tr('對手擋在你身後，你揮拍會打到他。按抽球，看裁判怎麼判；再打完一分'),
    simpleInstruction: tr('對手擋在你身後，你揮拍會打到他。拉出去擊球，看裁判怎麼判；再打完一分') },
];

export interface Progress {
  readonly reached: boolean;
  readonly hits: number;
  /** Ticked checklist items of the current lesson. */
  readonly done: readonly string[];
  readonly letSeen: boolean;
  readonly pointPlayed: boolean;
}

export const NO_PROGRESS: Progress = { reached: false, hits: 0, done: [], letSeen: false, pointPlayed: false };

/** Shot key group a played shot counts for; a cross is a drive played across, a retrieve counts for nothing. */
export function shotItem(shot: ShotType): ShotKey | null {
  if (shot === 'cross') return 'drive';
  if (shot === 'bwboast') return 'boast';
  if (shot === 'serve' || shot === 'retrieve') return null;
  return shot;
}

/** Checklist item an event ticks in a lesson, or null. */
function itemOf(kind: LessonKind, e: SimEvent): string | null {
  if (kind === 'clear') return e.type === 'clear' && e.side === 0 ? 'clear' : null;
  if (e.type !== 'hit' || e.side !== 0) return null;
  switch (kind) {
    case 'shots': return shotItem(e.shot);
    case 'variant': return e.variant ? 'variant' : null;
    case 'footwork': return e.reach === 'normal' ? null : e.reach;
    case 'serves': return e.serveKind ? `serve:${e.serveKind}` : null;
    default: return null;
  }
}

/** Applies one frame of play to a lesson's progress. Returns a new object. */
export function advance(lesson: number, p: Progress, s: MatchState, events: readonly SimEvent[]): Progress {
  const kind = LESSONS[lesson]!.kind;
  let next = p;
  if (kind === 'move' && !next.reached) {
    const me = s.players[0];
    if (Math.hypot(me.x - TARGET.x, me.z - TARGET.z) <= TARGET_RADIUS) next = { ...next, reached: true };
  }
  for (const e of events) {
    if (kind === 'move' && e.type === 'hit' && e.side === 0 && next.reached) next = { ...next, hits: next.hits + 1 };
    else if (kind === 'let' && e.type === 'decision' && e.call === 'let') next = { ...next, letSeen: true };
    else if (kind === 'let' && e.type === 'rallyEnd' && next.letSeen) next = { ...next, pointPlayed: true };
    const item = itemOf(kind, e);
    if (item && !next.done.includes(item)) next = { ...next, done: [...next.done, item] };
  }
  return next;
}

export function lessonDone(lesson: number, p: Progress): boolean {
  const l = LESSONS[lesson]!;
  if (l.kind === 'move') return p.reached && p.hits >= MOVE_HITS;
  if (l.kind === 'let') return p.letSeen && p.pointPlayed;
  return l.items.every((i) => p.done.includes(i));
}

export function progressText(lesson: number, p: Progress, scheme: ControlScheme = 'keys'): string {
  const l = LESSONS[lesson]!;
  if (l.kind === 'move') return p.reached ? tr('回擊 {0}／{1}', Math.min(p.hits, MOVE_HITS), MOVE_HITS) : tr('走到綠圈');
  if (l.kind === 'let') {
    if (!p.letSeen) return LET_PROMPT[scheme];
    return p.pointPlayed ? tr('完成') : tr('11 分先到者贏一局，三局兩勝。打完這一分');
  }
  return l.items.map((i) => `${p.done.includes(i) ? '✓' : '○'} ${ITEM_TEXT[i]}`).join('　');
}

/** Which controls the wording refers to: keyboard, the on-screen stick and buttons, or simple tap-and-pull. */
export type ControlScheme = 'keys' | 'touch' | 'simple';

const LET_PROMPT: Record<ControlScheme, string> = { keys: tr('按 J 揮拍'), touch: tr('按抽球'), simple: tr('拉出去擊球') };

/** The lesson's instruction worded for a control scheme. */
export function instructionFor(lesson: Lesson, scheme: ControlScheme): string {
  if (scheme === 'touch') return lesson.touchInstruction;
  if (scheme === 'simple') return lesson.simpleInstruction;
  return lesson.instruction;
}

/** Let lesson scene: the opponent's ball comes back down the right; the opponent stands inside the player's swing space. */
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

/** Variant lesson: the player starts with a full momentum bar. */
function withFullMomentum(s: MatchState): MatchState {
  return { ...s, players: [{ ...s.players[0], momentum: MOMENTUM_MAX }, s.players[1]] };
}

/** Wall-clock pause after a lesson is complete before the next one opens. */
export const LESSON_GAP_MS = 1400;
/** The autopilot swings this long after the let scene appears. */
const PILOT_STAGE_MS = 1200;
/** Footwork autopilot stops walking this far from the ball so the swing must lunge or dive. */
const PILOT_STOP: Record<'lunge' | 'dive', number> = { lunge: 1.25, dive: 1.62 };

export interface TutorialView {
  readonly lesson: number;
  readonly count: number;
  readonly title: string;
  readonly instruction: string;
  readonly progress: string;
  readonly complete: boolean;
  readonly finished: boolean;
  readonly target: { x: number; z: number } | null;
}

/** Runs the lessons in order; each lesson is a fresh local session. */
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

  private get kind(): LessonKind {
    return LESSONS[this.lesson]!.kind;
  }

  private open(i: number): LocalSession {
    const lesson = LESSONS[i]!;
    const session = new LocalSession({ mode: lesson.mode, bestOf: 1, difficulty: 'easy', seed: this.seed + i, speed: this.speed, autopilot: this.autopilot });
    this.progress = NO_PROGRESS;
    this.gapMs = -1;
    this.swingQueued = false;
    this.stageMs = 0;
    this.staged = lesson.kind === 'let' ? stagedLet(session.state) : null;
    if (lesson.kind === 'variant') session.reset(withFullMomentum(session.state));
    session.opponentActive = lesson.kind !== 'let' && lesson.kind !== 'serves';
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
    const missing = LESSONS[this.lesson]!.items.find((i) => !this.progress.done.includes(i));
    switch (this.kind) {
      case 'move':
        return this.progress.reached ? out : moveBits(me, TARGET, 0.05);
      case 'shots':
        return missing ? withShotKey(out, missing as ShotKey) : out;
      case 'serves':
        return missing ? withShotKey(out, SERVE_KEY[missing.slice('serve:'.length) as ServeKind]) : out;
      case 'variant':
        return out | IN_VARIANT;
      case 'footwork': {
        if (missing !== 'lunge' && missing !== 'dive') return out;
        const d = Math.hypot(s.ball.p.x - me.x, s.ball.p.z - me.z);
        return s.phase === 'rally' && d <= PILOT_STOP[missing] ? out & ~IN_DIRS : out;
      }
      case 'clear': {
        const theirTurn = s.phase === 'rally' && s.ball.lastHitter === 0;
        return theirTurn && s.tick % 2 === 0 ? out | IN_LUNGE : out;
      }
      default:
        return out;
    }
  }

  skip(): void {
    this.lesson += 1;
    if (!this.finished) this.session = this.open(this.lesson);
  }

  frame(dtMs: number, read: () => number): Frame {
    if (this.staged) {
      this.stageMs += dtMs * this.speed;
      const swing = this.autopilot ? this.stageMs >= PILOT_STAGE_MS : (read() & SHOT_KEYS) !== 0;
      if (!swing) return { prev: this.staged, curr: this.staged, alpha: 0, events: [] };
      this.session.reset(this.staged);
      this.staged = null;
      this.swingQueued = true;
    }
    const f = this.session.frame(dtMs, read);
    this.progress = advance(this.lesson, this.progress, f.curr, f.events);
    if (this.kind === 'let' && this.progress.letSeen) this.session.opponentActive = true;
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
      count: LESSONS.length,
      title: lesson.title,
      instruction: instructionFor(lesson, scheme),
      progress: progressText(i, this.progress, scheme),
      complete: this.gapMs >= 0,
      finished: this.finished,
      target: lesson.kind === 'move' && !this.progress.reached ? TARGET : null,
    };
  }
}

/** Replaces a pressed shot key with `key`, keeping every other bit. */
function withShotKey(bits: number, key: ShotKey): number {
  return bits & SHOT_KEYS ? (bits & ~SHOT_KEYS) | SHOT_KEY_BITS[key] : bits;
}
