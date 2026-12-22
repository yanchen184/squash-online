import { spriteFor } from './art/assets';
import { Sfx } from './audio/sfx';
import { FRAME_MS, hitDetail, ringPoint, ringZones, SHOT_NAME, TIMING_TEXT, timingOf } from './game/feel';
import { CombinedInput } from './game/input';
import { IN_AUTO } from './sim/input';
import { Keyboard } from './game/keys';
import { LocalSession } from './game/local';
import { callCard, outCard, tinCard, type CallCard } from './game/referee';
import { LINE_TARGETS, stageLineTest, type LineTarget } from './game/linetest';
import type { Frame } from './game/session';
import { type CharacterId, isCharacterId, lineupStyles, randomOpponent } from './game/characters';
import { CharacterPicker } from './ui/characterPicker';
import { VersusScreen } from './ui/versus';
import { CHARACTER_CHOICES, CONTROLS_CHOICES, COURT_CHOICES, defaultSettings, oneOf, parseSettings, SETTINGS_KEY, type Settings } from './game/settings';
import { addEvents, emptyStats, type MatchStats } from './game/stats';
import { isWeather, resolveWeather, WEATHER_LABELS, type WeatherId } from './game/weather';
import { type ControlScheme, TutorialRun } from './game/tutorial';
import { TouchControls } from './game/touch';
import { SimpleControls, type PullCue, type SimpleView } from './game/simple';
import type { AimPreview } from './game/aim';
import { PauseGate } from './game/pausegate';
import { PullLog } from './game/pulllog';
import { loadTune } from './game/pulltune';
import { mountTunePanel } from './game/tunepanel';
import { PullView } from './game/pullview';
import { type CalledHit, ShotCallout } from './game/shotcall';
import { OnlineController } from './online/controller';
import { strokeOf } from './render/motion';
import { hitImpact, type Impact, TIN_IMPACT, wallImpact, withReduced } from './render/impact';
import { Presenter } from './game/present';
import { tr } from './i18n';
import { IS_CRAZYGAMES, platform } from './platform';
import type { Career } from './career/controller';
import type { Stage } from './career/tour';
import type { EffectName } from './effects/catalog';
import type { OnlineSession } from './online/session';
import { PALETTES, SHIRTS } from './render/palettes';
import { CourtScene } from './render/scene';
import type { Difficulty } from './sim/ai';
import { MOMENTUM_MAX } from './sim/constants';
import { staminaLevel, staminaMaxOf } from './sim/stamina';
import { VARIANT_COST } from './sim/shots';
import type { MatchState, Side, SimEvent } from './sim/types';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

const SHEETS = ['menu', 'pick', 'difficulty', 'settings', 'help', 'pause', 'result', 'tutorial-done', 'online', 'room', 'tours', 'replay'] as const;
type Sheet = (typeof SHEETS)[number];
const DIFFICULTY_TEXT: Record<Difficulty, string> = { easy: tr('簡單'), normal: tr('普通'), hard: tr('困難') };
const SHOT_STATS = ['drive', 'cross', 'drop', 'lob', 'kill', 'boast', 'rboast', 'bwboast', 'retrieve'] as const;
/** Cheapest variant: the momentum bar turns gold once a variant is affordable. */
const VARIANT_MIN = Math.min(...Object.values(VARIANT_COST));

const params = new URLSearchParams(location.search);
const speed = Number(params.get('speed') ?? '1') || 1;
const autopilot = params.has('autopilot');
/** Test hook: the human-proxy AI's choice is published on `window.__wallrallyHint` while touch input plays. */
const touchpilot = params.has('touchpilot');

const canvas = $<HTMLCanvasElement>('#court');
const hud = $('#hud');
const scorePoints = $('#score-points');
const scoreWho = $('#score-who');
const scoreSub = $('#score-sub');
const coach = $('#coach');
const callEl = $('#callcard');
const timingEl = $('#timing');
const shotCallout = new ShotCallout($('#shotcall'));
const weatherTag = $('#weather-tag');
const staminaMeter = $('[data-meter="stamina"]');
const momentumMeter = $('[data-meter="momentum"]');
const staminaBar = $('#stamina-bar');
const oppStaminaMeter = $('[data-meter="opp-stamina"]');
const oppStaminaBar = $('#opp-stamina-bar');
const momentumBar = $('#momentum-bar');
const pingEl = $('#ping');
const pauseBtn = $('#pause-btn');
const versus = new VersusScreen($('#versus'));
const scene = new CourtScene(canvas, PALETTES[0]!, SHIRTS[0]!.color);
/** 給 e2e 讀的美術狀態：球場是否已換成美術版、兩位球員實際播放的動畫狀態 */
Object.defineProperty(window, '__wallrallyArt', {
  get: () => ({ ready: scene.artReady, states: scene.shownStates, requested: scene.requestedStates, court: settings.court, character: settings.character, characters: [...lineup], sprites: lineup.map(spriteFor) }),
});
const sfx = new Sfx();
const touchEl = $('#touch');
/** Pull length in px that counts as a full pull: about a third of the short screen side. */
function pullRadius(): number {
  return Math.min(140, Math.max(90, Math.min(window.innerWidth, window.innerHeight) * 0.3));
}

function simpleView(): SimpleView | null {
  if (!run) return null;
  const s = run.kind === 'tutorial' ? run.tutorial.state : run.session.state;
  return s ? { s, me: viewer() } : null;
}

const pullSvg = document.querySelector<SVGSVGElement>('#pull');
if (!pullSvg) throw new Error('missing element #pull');
let pullTune = loadTune();
const pullLog = new PullLog();
if (!IS_CRAZYGAMES && params.get('tune') === '1') mountTunePanel(pullTune, (t) => { pullTune = t; }, pullLog);
/** Aim assist follows the opponent: strong against the easy AI and in practice, medium online, weak against the hard AI. */
function snapStrength(): number {
  if (!run || run.kind === 'online') return pullTune.snap.normal;
  return run.kind === 'match' ? pullTune.snap[run.difficulty] : pullTune.snap.easy;
}
function pullCue(cue: PullCue): void {
  navigator.vibrate?.(cue === 'full' ? 18 : 6);
  sfx.play('tick', cue === 'full' ? 1 : 0.3);
}
const simple = new SimpleControls(canvas, scene, new PullView(pullSvg), {
  view: simpleView,
  canTap: (type) => type === 'mouse' || settings.controls === 'simple',
  canPull: () => settings.controls === 'simple',
  radius: pullRadius,
  tune: () => pullTune,
  snap: snapStrength,
  onPress: () => sfx.unlock(),
  onCue: pullCue,
  log: pullLog,
});
const input = new CombinedInput([new Keyboard(), new TouchControls(touchEl, () => sfx.unlock()), simple]);

type Run =
  | { kind: 'match'; difficulty: Difficulty; session: LocalSession; stage: Stage | null }
  | { kind: 'practice'; session: LocalSession }
  | { kind: 'tutorial'; tutorial: TutorialRun }
  | { kind: 'online'; session: OnlineSession };

let run: Run | null = null;
let paused = false;
let stats: MatchStats = emptyStats();
let shownState: MatchState | null = null;
/** 擊球停格與追趕：模擬照牆鐘走，只有畫面停住 */
const presenter = new Presenter();
let callTimer = 0;
let timingTimer = 0;
/** CrazyGames reports the device type; elsewhere a coarse pointer means touch. */
const coarse = IS_CRAZYGAMES ? platform().device !== 'desktop' : window.matchMedia('(pointer: coarse)').matches;
let scheme: ControlScheme = coarse ? 'touch' : 'keys';
/** Tour, levels and daily goals; CrazyGames build only. */
let career: Career | null = null;

/** Bottom band kept clear of the court in portrait touch play: the stick and the shot pad sit there. */
const TOUCH_BAND_PX = 270;
/** Height (m) above the hitter's feet where the shot callout appears. */
const CALL_HEIGHT = 2.1;

function layoutTouch(): void {
  touchEl.hidden = hud.hidden || scheme !== 'touch' || settings.controls === 'simple';
  const portrait = window.innerHeight > window.innerWidth;
  scene.setBottomInset(!touchEl.hidden && portrait ? TOUCH_BAND_PX : 0);
}

/** Tutorial wording: touch play in simple mode reads as tap-and-pull. */
function tutorialScheme(): ControlScheme {
  return scheme === 'touch' && settings.controls === 'simple' ? 'simple' : scheme;
}

function setScheme(next: ControlScheme): void {
  scheme = next;
  document.documentElement.dataset.scheme = next;
  layoutTouch();
}

function storage(): Storage | ReturnType<typeof platform>['storage'] {
  if (IS_CRAZYGAMES) return platform().storage;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const stored = parseSettings(storage()?.getItem(SETTINGS_KEY) ?? null, defaultSettings(prefersReduced, coarse));
let settings: Settings = {
  ...stored,
  controls: oneOf(CONTROLS_CHOICES, params.get('controls')) ?? stored.controls,
  court: oneOf(COURT_CHOICES, params.get('court')) ?? stored.court,
  character: oneOf(CHARACTER_CHOICES, params.get('player')) ?? stored.character,
};
/** 測試用：固定 AI 對手的角色 */
const opponentParam = params.get('opponent');
/** 場上兩邊的角色，依 side 排列 */
let lineup: [CharacterId, CharacterId] = [settings.character, randomOpponent(settings.character)];

/** 單機：自己坐 side 0，對手從另外三位隨機挑 */
function rollLineup(): void {
  const mine = settings.character;
  const fixed = isCharacterId(opponentParam) && opponentParam !== mine ? opponentParam : null;
  lineup = [mine, fixed ?? randomOpponent(mine)];
  scene.setArt({ court: settings.court, characters: lineup });
}
const weatherParam = params.get('weather');
if (weatherParam === 'random' || isWeather(weatherParam)) settings = { ...settings, weather: weatherParam };

function applySettings(next: Settings): void {
  settings = next;
  scene.reduceMotion = next.reduceMotion;
  scene.autoCamera = next.autoCamera;
  sfx.setVolume(next.volume, next.sfx, next.music);
  $<HTMLInputElement>('#set-volume').value = String(Math.round(next.volume * 100));
  $<HTMLInputElement>('#set-sfx').checked = next.sfx;
  $<HTMLInputElement>('#set-music').checked = next.music;
  $<HTMLInputElement>('#set-motion').checked = next.reduceMotion;
  $<HTMLInputElement>('#set-camera').checked = next.autoCamera;
  $<HTMLInputElement>('#pause-camera').checked = next.autoCamera;
  $<HTMLSelectElement>('#set-court').value = next.court;
  $<HTMLSelectElement>('#set-weather').value = next.weather;
  $<HTMLSelectElement>('#set-controls').value = next.controls;
  $<HTMLInputElement>('#set-autochase').checked = next.autoChase;
  document.documentElement.dataset.controls = next.controls;
  layoutTouch();
  scene.setArt({ court: next.court, characters: lineup });
  storage()?.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function show(sheet: Sheet | null): void {
  for (const id of SHEETS) $(`#${id}`).hidden = id !== sheet;
  if (sheet) shotCallout.clear();
}

/** The seat the local player occupies: always 0 offline, the assigned seat online. */
function viewer(): Side {
  return run?.kind === 'online' ? run.session.viewer : 0;
}

function setPlaying(on: boolean): void {
  hud.hidden = !on;
  const isOnline = run?.kind === 'online';
  pingEl.hidden = !isOnline;
  pauseBtn.hidden = isOnline;
  layoutTouch();
  if (on) input.attach();
  else input.detach();
  if (on) platform().gameplayStart();
  else platform().gameplayStop();
  if (!on) {
    coach.hidden = true;
    callEl.hidden = true;
    timingEl.hidden = true;
  }
}

let weatherTimer = 0;
/** 開賽時顯示一次天氣名稱 */
function announceWeather(w: WeatherId): void {
  weatherTag.textContent = WEATHER_LABELS[w];
  weatherTag.hidden = false;
  window.clearTimeout(weatherTimer);
  weatherTimer = window.setTimeout(() => { weatherTag.hidden = true; }, 2400);
}

function start(next: Run, weather: WeatherId = resolveWeather(settings.weather)): void {
  sfx.unlock();
  run = next;
  paused = false;
  stats = emptyStats();
  presenter.reset();
  show(null);
  setPlaying(true);
  coach.hidden = next.kind !== 'tutorial';
  scene.setTarget(null);
  scene.setWeather(weather);
  if (next.kind === 'match' || next.kind === 'online') scene.establish();
  announceWeather(weather);
}

const seed = (): number => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

/** Seconds the versus card stays up before a match. */
const VERSUS_SECONDS = 5;

function startMatch(difficulty: Difficulty, intro = true, stage: Stage | null = null): void {
  const weather = stage?.weather ?? (career ? career.weather(settings.weather) : resolveWeather(settings.weather));
  const go = (): void => {
    start({ kind: 'match', difficulty, stage, session: new LocalSession({ mode: 'match', bestOf: stage?.bestOf ?? 3, difficulty, seed: seed(), speed, autopilot, pilotHint: touchpilot, styles: lineupStyles(lineup) }) }, weather);
    career?.matchStarted(stage);
  };
  if (!intro) return go();
  show(null);
  versus.show([{ character: lineup[0], name: tr('你') }, { character: lineup[1], name: tr('AI・{0}', DIFFICULTY_TEXT[difficulty]) }], VERSUS_SECONDS, go);
}

function startPractice(): void {
  start({ kind: 'practice', session: new LocalSession({ mode: 'practice', bestOf: 1, difficulty: 'easy', seed: seed(), speed, autopilot, pilotHint: touchpilot, styles: lineupStyles(lineup) }) });
}

function startTutorial(): void {
  start({ kind: 'tutorial', tutorial: new TutorialRun(speed, autopilot, seed()) });
}

function restart(): void {
  if (!run) return;
  if (run.kind === 'match') startMatch(run.difficulty, false, run.stage);
  else if (run.kind === 'practice') startPractice();
  else startTutorial();
}

function toMenu(): void {
  versus.hide();
  online?.leave();
  run = null;
  paused = false;
  setPlaying(false);
  scene.setTarget(null);
  show('menu');
}

function setPaused(on: boolean): void {
  if (!run || hud.hidden || run.kind === 'online') return;
  paused = on;
  show(on ? 'pause' : null);
  if (on) input.detach();
  else input.attach();
  if (on) platform().gameplayStop();
  else platform().gameplayStart();
}

/** HUD score lines: points and who is on the other side, then games (match) or streaks (practice). */
type ScoreLines = readonly [points: string, who: string, sub: string];

function scoreText(s: MatchState): ScoreLines {
  if (!run) return ['', '', ''];
  if (run.kind === 'practice') return [tr('練習　命中 {0}', s.practice.hits), '', tr('連續 {0}　最佳 {1}', s.practice.streak, s.practice.best)];
  const { points, games } = s.score;
  const me = viewer();
  const opp = me === 0 ? 1 : 0;
  const label = run.kind === 'match' ? tr('AI・{0}', DIFFICULTY_TEXT[run.difficulty]) : run.kind === 'online' && online ? online.opponentName() : tr('對手');
  return [tr('你 {0} : {1}', points[me], points[opp]), label, tr('局 {0}–{1}', games[me], games[opp])];
}

function setScore([points, who, sub]: ScoreLines): void {
  if (scorePoints.textContent !== points) scorePoints.textContent = points;
  if (scoreWho.textContent !== who) scoreWho.textContent = who;
  if (scoreSub.textContent !== sub) scoreSub.textContent = sub;
}

function showCall(card: CallCard): void {
  $('#call-title').textContent = card.title;
  $('#call-detail').textContent = card.detail;
  callEl.dataset.tone = card.tone;
  callEl.hidden = false;
  window.clearTimeout(callTimer);
  callTimer = window.setTimeout(() => { callEl.hidden = true; }, 2600);
}

/** Pops the shot name above the hitter's head and shouts it. */
function callShot(e: CalledHit, me: Side, state: MatchState): void {
  const p = state.players[e.side];
  const at = scene.screenOf(p.x, p.z, CALL_HEIGHT);
  const call = shotCallout.show(e, me, at.x, at.y);
  if (!call) return;
  sfx.play(call.heavy ? 'killShout' : 'shout', e.side === me ? 1 : 0.6);
}

function showTiming(e: Extract<SimEvent, { type: 'hit' }>): void {
  const t = timingOf(e.offset, e.window);
  const zones = ringZones(e.window);
  const mark = ringPoint(e.offset);
  $('#ring-perfect').setAttribute('d', zones.perfect);
  $('#ring-good').setAttribute('d', zones.good);
  $('#ring-mark').setAttribute('cx', String(mark.x));
  $('#ring-mark').setAttribute('cy', String(mark.y));
  $('#timing-text').textContent = e.quality === 'loose' && t === 'perfect' ? tr('鬆球') : TIMING_TEXT[t];
  $('#timing-detail').textContent = hitDetail(e);
  timingEl.dataset.timing = t;
  timingEl.dataset.quality = e.quality;
  timingEl.dataset.denied = String(e.denied);
  timingEl.hidden = false;
  timingEl.classList.remove('pop');
  void timingEl.offsetWidth;
  timingEl.classList.add('pop');
  window.clearTimeout(timingTimer);
  timingTimer = window.setTimeout(() => { timingEl.hidden = true; }, 900);
}

/** Test hook: the last sim events with the hitter's shot key, read by e2e/motion-capture.mjs. */
interface FeedItem { t: number; type: SimEvent['type']; side?: Side; key?: string; quality?: string; reach?: string; variant?: string; volley?: boolean; overhead?: boolean; wall?: string; y: number; anim: [string, string]; stamina: number }
const feed: FeedItem[] = [];

function record(events: readonly SimEvent[], now: number, state: MatchState): void {
  for (const e of events) {
    const side = 'side' in e ? e.side : undefined;
    feed.push({
      t: now, type: e.type, side,
      key: side === undefined ? undefined : state.players[side].key,
      quality: e.type === 'hit' ? e.quality : undefined,
      reach: e.type === 'hit' ? e.reach : undefined,
      variant: e.type === 'hit' ? e.variant ?? undefined : undefined,
      volley: e.type === 'hit' ? e.volley : undefined,
      overhead: e.type === 'hit' ? e.overhead : undefined,
      wall: 'wall' in e ? e.wall : undefined,
      y: state.ball.p.y,
      anim: [state.players[0].anim, state.players[1].anim],
      stamina: state.players[viewer()].stamina,
    });
  }
  if (feed.length > 80) feed.splice(0, feed.length - 80);
}

/** Hit-stop holds the picture; the shake runs on the scene camera. Both start on the frame the event is shown. */
function impact(i: Impact, kind: string): void {
  if (i.stopFrames > 0) presenter.hold(i.stopFrames * FRAME_MS);
  scene.shake(i.shake, i.shakeMs);
  if (i.stopFrames > 0 || i.shake > 0) {
    impactLog.push({ t: performance.now(), kind, stopMs: Math.round(i.stopFrames * FRAME_MS), shake: i.shake, shakeMs: i.shakeMs });
    if (impactLog.length > 40) impactLog.splice(0, impactLog.length - 40);
  }
}

/** Test hook: impacts applied and the ball as drawn each frame, read by e2e/impact.spec.ts. */
interface ImpactItem { t: number; kind: string; stopMs: number; shake: number; shakeMs: number }
interface ShownBall { t: number; frozen: boolean; lag: number; x: number; y: number; z: number; shakeX: number; shakeY: number }
const impactLog: ImpactItem[] = [];
const ballLog: ShownBall[] = [];

function logBall(now: number, prev: MatchState, curr: MatchState, alpha: number, frozen: boolean): void {
  const lerp = (a: number, b: number): number => a + (b - a) * alpha;
  const off = scene.shakeOffset;
  ballLog.push({ t: now, frozen, lag: presenter.lag, x: lerp(prev.ball.p.x, curr.ball.p.x), y: lerp(prev.ball.p.y, curr.ball.p.y), z: lerp(prev.ball.p.z, curr.ball.p.z), shakeX: off.x, shakeY: off.y });
  if (ballLog.length > 240) ballLog.splice(0, ballLog.length - 240);
}

function react(events: readonly SimEvent[], now: number, state: MatchState): void {
  record(events, now, state);
  const me = viewer();
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        sfx.play('hit', e.side === me ? 1 : 0.7);
        if (e.shot !== 'serve') {
          const stroke = strokeOf(state.players[e.side].key, e);
          impact(hitImpact(e, stroke, me, settings.reduceMotion), stroke);
        }
        if (e.side === me && e.shot !== 'serve') showTiming(e);
        callShot(e, me, state);
        break;
      case 'wall':
        sfx.play('wall', Math.min(1, e.speed / 14));
        if (e.wall === 'front') impact(wallImpact(e.speed, settings.reduceMotion), 'front');
        break;
      case 'floor':
        sfx.play('floor', Math.min(1, e.speed / 10));
        break;
      case 'tin':
        sfx.play('tin');
        impact(withReduced(TIN_IMPACT, settings.reduceMotion), 'tin');
        break;
      case 'out':
        sfx.play('call');
        showCall(outCard(e, me));
        break;
      case 'rallyEnd':
        sfx.play('point');
        if (e.reason === 'tin') showCall(tinCard(e.winner === 0 ? 1 : 0, me));
        if (stats.current >= 6) sfx.play('crowd', Math.min(1, stats.current / 14));
        break;
      case 'decision':
        sfx.play('call');
        showCall(callCard(e, viewer()));
        break;
      case 'game':
      case 'match':
        sfx.play('crowd', 1);
        break;
    }
  }
}

function finish(s: MatchState): void {
  setPlaying(false);
  const won = s.score.winner === 0;
  const title = $('#result-title');
  title.textContent = won ? tr('你贏了') : tr('你輸了');
  title.dataset.winner = won ? 'you' : 'ai';
  $('#result-score').textContent = tr('局數 {0} : {1}', s.score.games[0], s.score.games[1]);
  const mine = stats.shots[0];
  const rows: [string, string][] = [
    [tr('回合數'), String(stats.rallies)],
    [tr('最長回合'), tr('{0} 拍', stats.longest)],
    ...SHOT_STATS.map((k): [string, string] => [SHOT_NAME[k], String(mine[k])]),
    [tr('Let／Stroke'), tr('{0}／{1}', stats.lets, stats.strokes)],
  ];
  $('#rematch').textContent = tr('再來一場');
  $<HTMLButtonElement>('#rematch').disabled = false;
  const dl = $('#result-stats');
  dl.hidden = false;
  dl.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dd.dataset.stat = k;
    return [dt, dd];
  }));
  career?.finish(s, stats);
  show('result');
}

/** Online: the server decides the result; the score is shown from the viewer's side and no stats are inferred. */
function finishOnline(won: boolean, reason: 'score' | 'forfeit', games: [number, number]): void {
  setPlaying(false);
  const title = $('#result-title');
  title.textContent = won ? tr('你贏了') : tr('你輸了');
  title.dataset.winner = won ? 'you' : 'opponent';
  const forfeit = reason === 'forfeit' ? (won ? '．對手棄權' : '．斷線逾時判負') : '';
  $('#result-score').textContent = `局數 ${games[0]} : ${games[1]}${forfeit}`;
  $('#result-stats').hidden = true;
  $('#rematch').textContent = tr('再來一場');
  $<HTMLButtonElement>('#rematch').disabled = false;
  show('result');
}

function rematch(): void {
  if (run?.kind !== 'online') {
    restart();
    return;
  }
  online?.requestRematch();
  $('#rematch').textContent = '等待對手…';
  $<HTMLButtonElement>('#rematch').disabled = true;
}

function frameOf(r: Run, dt: number): Frame | null {
  if (r.kind === 'tutorial') return r.tutorial.frame(dt, () => input.read());
  if (r.kind === 'online') return r.session.frame(dt, () => online?.read(() => input.read() | autoChaseBit()) ?? 0);
  return r.session.frame(dt, () => input.read() | autoChaseBit());
}

/** Lets the sim run the player to the ball while the setting is on and no swipe is being held. */
function autoChaseBit(): number {
  return settings.autoChase && !simple.info.pulling ? IN_AUTO : 0;
}

function updateCoach(r: Extract<Run, { kind: 'tutorial' }>): void {
  const v = r.tutorial.view(tutorialScheme());
  $('#coach-step').textContent = tr('教學 {0}／{1}', v.lesson + 1, v.count);
  $('#coach-title').textContent = v.title;
  $('#coach-text').textContent = v.instruction;
  $('#coach-progress').textContent = v.complete ? tr('完成！') : v.progress;
  coach.dataset.complete = String(v.complete);
  scene.setTarget(v.target);
}

document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.go === 'menu') toMenu();
    else show(b.dataset.go as Sheet);
  }),
);
document.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((b) =>
  b.addEventListener('click', () => {
    rollLineup();
    startMatch(b.dataset.difficulty as Difficulty);
  }),
);
document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((b) =>
  b.addEventListener('click', () => {
    rollLineup();
    if (b.dataset.start === 'tutorial') startTutorial();
    else startPractice();
  }),
);
const pickPicker = new CharacterPicker($('#pick-cards'), settings.character, (character) => applySettings({ ...settings, character }));
/** Leaving the result sheet goes through the career layer, which may show a midgame ad first. */
function leaveResult(then: () => void): void {
  if (career) void career.leaveResult(then);
  else then();
}
document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => (b.closest('#result') ? leaveResult(toMenu) : toMenu())));
$('#next-stage').addEventListener('click', () => leaveResult(() => career?.next()));
const pauseGate = new PauseGate(() => simple.info.touching);
window.addEventListener('pointerdown', (e) => {
  const onButton = e.target instanceof Node && pauseBtn.contains(e.target);
  pauseGate.press(e.clientX, e.clientY, onButton ? pauseBtn.getBoundingClientRect() : null);
}, { capture: true });
pauseBtn.addEventListener('click', (e) => { if (pauseGate.click(e.detail === 0)) setPaused(true); });
$('#resume').addEventListener('click', () => setPaused(false));
$('#restart').addEventListener('click', restart);
$('#rematch').addEventListener('click', () => leaveResult(rematch));
$('#coach-skip').addEventListener('click', () => {
  if (run?.kind === 'tutorial') run.tutorial.skip();
});
$<HTMLInputElement>('#set-volume').addEventListener('input', (e) => {
  sfx.unlock();
  applySettings({ ...settings, volume: Number((e.target as HTMLInputElement).value) / 100 });
  sfx.play('hit');
});
$<HTMLInputElement>('#set-sfx').addEventListener('change', (e) => {
  applySettings({ ...settings, sfx: (e.target as HTMLInputElement).checked });
  sfx.play('hit');
});
$<HTMLInputElement>('#set-music').addEventListener('change', (e) => {
  sfx.unlock();
  applySettings({ ...settings, music: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('#set-motion').addEventListener('change', (e) => applySettings({ ...settings, reduceMotion: (e.target as HTMLInputElement).checked }));
for (const id of ['#set-camera', '#pause-camera']) {
  $<HTMLInputElement>(id).addEventListener('change', (e) => applySettings({ ...settings, autoCamera: (e.target as HTMLInputElement).checked }));
}
$<HTMLSelectElement>('#set-weather').addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === 'random' || isWeather(v)) applySettings({ ...settings, weather: v });
});
$<HTMLSelectElement>('#set-court').addEventListener('change', (e) =>
  applySettings({ ...settings, court: oneOf(COURT_CHOICES, (e.target as HTMLSelectElement).value) ?? settings.court }),
);
$<HTMLInputElement>('#set-autochase').addEventListener('change', (e) =>
  applySettings({ ...settings, autoChase: (e.target as HTMLInputElement).checked }),
);
$<HTMLSelectElement>('#set-controls').addEventListener('change', (e) =>
  applySettings({ ...settings, controls: oneOf(CONTROLS_CHOICES, (e.target as HTMLSelectElement).value) ?? settings.controls }),
);
const online = IS_CRAZYGAMES ? null : new OnlineController(
  {
    show: (sheet) => show(sheet),
    play: (session, weather, characters, introSeconds) => {
      lineup = characters;
      scene.setArt({ court: settings.court, characters });
      if (run?.kind === 'online' && run.session === session) {
        show(null);
        setPlaying(true);
        return;
      }
      start({ kind: 'online', session }, weather);
      if (introSeconds > 0) {
        const { seat, names } = online!.info();
        const me = seat ?? 0;
        const opp = me === 0 ? 1 : 0;
        versus.show([
          { character: characters[me], name: names[me] || '你' },
          { character: characters[opp], name: names[opp] || '對手' },
        ], introSeconds, () => undefined);
      }
    },
    roomWeather: () => resolveWeather(settings.weather),
    character: () => settings.character,
    pickCharacter: (character) => {
      applySettings({ ...settings, character });
      pickPicker.value = character;
    },
    result: finishOnline,
    menu: toMenu,
  },
  autopilot,
);
$('#online-btn').addEventListener('click', () => void online?.open());
/** Test hook: stages a ball at a wall's out line in the running local game and reports the expected call. */
function lineTest(target: LineTarget): { expected: string | null; contactY: number; waitMs: number } {
  if (!run || (run.kind !== 'practice' && run.kind !== 'match')) throw new Error('lineTest needs a practice or match run');
  if (!LINE_TARGETS.includes(target)) throw new Error(`unknown line target: ${target}`);
  const t = stageLineTest(run.session.state, target);
  run.session.reset(t.state);
  return { expected: t.expected, contactY: t.contactY, waitMs: 600 };
}
(window as unknown as { __wallrally: object }).__wallrally = { online: () => online?.info(), drop: () => online?.drop(), lineTest, feed: () => feed.slice(), impacts: () => impactLog.slice(), shownBall: () => ballLog.slice(), effects: () => scene.effects, establishing: () => scene.establishing, playEffect: (n: EffectName, x: number, y: number, z: number) => scene.playTestEffect(n, x, y, z), weather: () => scene.weatherState,
  simple: () => simple.info,
  guides: () => scene.guideState,
  moveMarker: () => scene.moveMarkerState,
  players: () => simpleView()?.s.players.map((p) => ({ style: p.style, stamina: p.stamina, staminaMax: staminaMaxOf(p.style) })) ?? null,
  pullLog: () => pullLog.all(),
  pullLogJson: () => pullLog.toJson(),
  screenOf: (x: number, z: number, y = 0) => scene.screenOf(x, z, y),
  camera: () => scene.zoomState,
  callShot: (hit: CalledHit) => { const v = simpleView(); if (v) callShot(hit, viewer(), v.s); },
  showAim: (p: AimPreview | null) => scene.setAimTarget(p),
  view: () => {
    const v = simpleView();
    if (!v) return null;
    const me = v.s.players[v.me];
    const them = v.s.players[v.me === 0 ? 1 : 0];
    return { me: v.me, phase: v.s.phase, x: me.x, z: me.z, vx: me.vx, vz: me.vz, anim: me.anim, animT: me.animT, swingT: me.swingT, ox: them.x, oz: them.z, ball: { ...v.s.ball.p }, lastHitter: v.s.ball.lastHitter, score: v.s.score };
  },
};

window.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (e.pointerType === 'touch' && scheme !== 'touch') setScheme('touch');
}, { capture: true });
window.addEventListener('keydown', (e) => {
  if (scheme !== 'keys' && !(e.target instanceof HTMLInputElement) && e.code !== 'Escape') setScheme('keys');
  if (e.code !== 'Escape' || !run || !$('#result').hidden || !$('#tutorial-done').hidden || !$('#replay').hidden) return;
  setPaused(!paused);
});
function autoPause(): void {
  if (run && !paused && !hud.hidden) setPaused(true);
}
/** Touch play pauses only when the page is hidden; a window blur alone pauses keyboard play. */
window.addEventListener('blur', () => { if (scheme !== 'touch') autoPause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
window.addEventListener('resize', () => {
  scene.resize(window.innerWidth, window.innerHeight);
  layoutTouch();
});
scene.resize(window.innerWidth, window.innerHeight);
applySettings(settings);
setScheme(scheme);
if (touchpilot) {
  (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint = () => (run?.kind === 'match' || run?.kind === 'practice' ? run.session.takeHint() : 0);
}

let shownMeters = '';
function updateMeters(s: MatchState): void {
  const me = s.players[viewer()];
  const opp = s.players[viewer() === 0 ? 1 : 0];
  const key = `${Math.round(me.stamina)}|${Math.round(me.momentum)}|${Math.round(opp.stamina)}|${opp.active}`;
  if (key === shownMeters) return;
  shownMeters = key;
  staminaBar.style.transform = `scaleX(${me.stamina / staminaMaxOf(me.style)})`;
  momentumBar.style.transform = `scaleX(${me.momentum / MOMENTUM_MAX})`;
  staminaMeter.dataset.level = staminaLevel(me.stamina);
  oppStaminaMeter.hidden = !opp.active;
  oppStaminaBar.style.transform = `scaleX(${opp.stamina / staminaMaxOf(opp.style)})`;
  oppStaminaMeter.dataset.level = staminaLevel(opp.stamina);
  momentumMeter.dataset.ready = String(me.momentum >= VARIANT_MIN);
}

let last = performance.now();
function loop(now: number): void {
  const wall = Math.min(250, now - last);
  last = now;
  const f = run && !paused && !hud.hidden ? frameOf(run, wall) : null;
  if (run?.kind === 'online' && !hud.hidden) online?.tick();
  if (run && f) {
    stats = addEvents(stats, f.events);
    const shown = presenter.advance(f, wall);
    react(shown.events, now, shown.curr);
    if (career && run.kind === 'match') career.frame(f.events, f.curr);
    scene.render(shown.prev, shown.curr, shown.alpha, viewer(), wall / 1000, shown.events, shown.frozen);
    logBall(now, shown.prev, shown.curr, shown.alpha, shown.frozen);
    shownState = f.curr;
    updateMeters(f.curr);
    if (run.kind === 'tutorial') {
      updateCoach(run);
      setScore(f.curr.mode === 'match' ? scoreText(f.curr) : [tr('教學'), '', '']);
      if (run.tutorial.finished) {
        setPlaying(false);
        scene.setTarget(null);
        show('tutorial-done');
      }
    } else {
      setScore(scoreText(f.curr));
      if (run.kind !== 'online' && !paused && f.curr.phase === 'matchover' && $('#result').hidden) finish(f.curr);
    }
  } else {
    shownState ??= new LocalSession({ mode: 'practice', bestOf: 1, difficulty: 'easy', seed: 1, speed: 1, autopilot: false }).state;
    scene.render(shownState, shownState, 1, viewer(), wall / 1000, []);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

const roomParam = params.get('room');
if (online && (roomParam || params.has('online'))) void online.open(roomParam?.toUpperCase() ?? null);

if (IS_CRAZYGAMES) {
  const { Career } = await import('./career/controller');
  platform().onMuteChange((m) => sfx.setMuted(m));
  career = new Career({
    show: (sheet) => show(sheet as Sheet | null),
    hold: (on) => {
      paused = on;
      if (on) input.detach();
      else input.attach();
      if (on) platform().gameplayStop();
      else platform().gameplayStart();
    },
    playStage: (stage, opponent) => {
      lineup = [settings.character, opponent];
      scene.setArt({ court: stage.court, characters: lineup });
      startMatch(stage.difficulty, true, stage);
    },
    rewind: (state) => {
      if (run?.kind !== 'match') return;
      run.session.reset(state);
      presenter.reset();
    },
    setLockedCharacters: (ids) => { pickPicker.locked = ids; },
    character: () => settings.character,
    setCharacter: (character) => {
      applySettings({ ...settings, character });
      pickPicker.value = character;
    },
    sfxMuted: (on) => sfx.setMuted(on),
    setSwingLook: (look) => scene.setSwingLook(0, look),
  });
}
