import { Sfx } from './audio/sfx';
import { HIT_STOP_MS, TIMING_TEXT, timingOf } from './game/feel';
import { Keyboard } from './game/keys';
import { LocalSession } from './game/local';
import { callCard } from './game/referee';
import type { Frame } from './game/session';
import { defaultSettings, parseSettings, SETTINGS_KEY, type Settings } from './game/settings';
import { addEvents, emptyStats, type MatchStats } from './game/stats';
import { TutorialRun } from './game/tutorial';
import { PALETTES, SHIRTS } from './render/palettes';
import { CourtScene } from './render/scene';
import type { Difficulty } from './sim/ai';
import type { MatchState, SimEvent } from './sim/types';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

const SHEETS = ['menu', 'difficulty', 'settings', 'pause', 'result', 'tutorial-done'] as const;
type Sheet = (typeof SHEETS)[number];
const DIFFICULTY_TEXT: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };
const SHOT_TEXT = [['drive', '直線'], ['cross', '斜線'], ['drop', '短球'], ['boast', '反角'], ['lob', '高球']] as const;

const params = new URLSearchParams(location.search);
const speed = Number(params.get('speed') ?? '1') || 1;
const autopilot = params.has('autopilot');

const canvas = $<HTMLCanvasElement>('#court');
const hud = $('#hud');
const score = $('[data-testid="score"]');
const coach = $('#coach');
const callEl = $('#callcard');
const timingEl = $('#timing');
const scene = new CourtScene(canvas, PALETTES[0]!, SHIRTS[0]!.color);
const keys = new Keyboard();
const sfx = new Sfx();

type Run =
  | { kind: 'match'; difficulty: Difficulty; session: LocalSession }
  | { kind: 'practice'; session: LocalSession }
  | { kind: 'tutorial'; tutorial: TutorialRun };

let run: Run | null = null;
let paused = false;
let stats: MatchStats = emptyStats();
let shownState: MatchState | null = null;
let stopUntil = 0;
let callTimer = 0;
let timingTimer = 0;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let settings: Settings = parseSettings(storage()?.getItem(SETTINGS_KEY) ?? null, defaultSettings(prefersReduced));

function applySettings(next: Settings): void {
  settings = next;
  scene.reduceMotion = next.reduceMotion;
  sfx.setVolume(next.volume, next.muted);
  $<HTMLInputElement>('#set-volume').value = String(Math.round(next.volume * 100));
  $<HTMLInputElement>('#set-muted').checked = next.muted;
  $<HTMLInputElement>('#set-motion').checked = next.reduceMotion;
  storage()?.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function show(sheet: Sheet | null): void {
  for (const id of SHEETS) $(`#${id}`).hidden = id !== sheet;
}

function setPlaying(on: boolean): void {
  hud.hidden = !on;
  if (on) keys.attach();
  else keys.detach();
  if (!on) {
    coach.hidden = true;
    callEl.hidden = true;
    timingEl.hidden = true;
  }
}

function start(next: Run): void {
  sfx.unlock();
  run = next;
  paused = false;
  stats = emptyStats();
  stopUntil = 0;
  show(null);
  setPlaying(true);
  coach.hidden = next.kind !== 'tutorial';
  scene.setTarget(null);
}

const seed = (): number => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

function startMatch(difficulty: Difficulty): void {
  start({ kind: 'match', difficulty, session: new LocalSession({ mode: 'match', bestOf: 3, difficulty, seed: seed(), speed, autopilot }) });
}

function startPractice(): void {
  start({ kind: 'practice', session: new LocalSession({ mode: 'practice', bestOf: 1, difficulty: 'easy', seed: seed(), speed, autopilot }) });
}

function startTutorial(): void {
  start({ kind: 'tutorial', tutorial: new TutorialRun(speed, autopilot, seed()) });
}

function restart(): void {
  if (!run) return;
  if (run.kind === 'match') startMatch(run.difficulty);
  else if (run.kind === 'practice') startPractice();
  else startTutorial();
}

function toMenu(): void {
  run = null;
  paused = false;
  setPlaying(false);
  scene.setTarget(null);
  show('menu');
}

function setPaused(on: boolean): void {
  if (!run || hud.hidden) return;
  paused = on;
  show(on ? 'pause' : null);
  if (on) keys.detach();
  else keys.attach();
}

function scoreText(s: MatchState): string {
  if (!run) return '';
  if (run.kind === 'practice') return `練習　命中 ${s.practice.hits}　連續 ${s.practice.streak}　最佳 ${s.practice.best}`;
  const { points, games } = s.score;
  const label = run.kind === 'match' ? `AI・${DIFFICULTY_TEXT[run.difficulty]}` : '對手';
  return `你 ${points[0]} : ${points[1]} ${label}　局 ${games[0]}–${games[1]}`;
}

function showCall(e: Extract<SimEvent, { type: 'decision' }>): void {
  const card = callCard(e, 0);
  $('#call-title').textContent = card.title;
  $('#call-detail').textContent = card.detail;
  callEl.dataset.tone = card.tone;
  callEl.hidden = false;
  window.clearTimeout(callTimer);
  callTimer = window.setTimeout(() => { callEl.hidden = true; }, 2600);
}

function showTiming(offset: number): void {
  const t = timingOf(offset);
  timingEl.textContent = TIMING_TEXT[t];
  timingEl.dataset.timing = t;
  timingEl.hidden = false;
  timingEl.classList.remove('pop');
  void timingEl.offsetWidth;
  timingEl.classList.add('pop');
  window.clearTimeout(timingTimer);
  timingTimer = window.setTimeout(() => { timingEl.hidden = true; }, 700);
}

function react(events: readonly SimEvent[], now: number): void {
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        sfx.play('hit', e.side === 0 ? 1 : 0.7);
        if (e.side === 0 && e.shot !== 'serve') {
          showTiming(e.offset);
          if (!settings.reduceMotion) stopUntil = now + HIT_STOP_MS;
          scene.shake(0.035);
        }
        break;
      case 'wall':
        sfx.play('wall', Math.min(1, e.speed / 14));
        break;
      case 'floor':
        sfx.play('floor', Math.min(1, e.speed / 10));
        break;
      case 'tin':
        sfx.play('tin');
        scene.shake(0.06);
        break;
      case 'rallyEnd':
        sfx.play('point');
        if (stats.current >= 6) sfx.play('crowd', Math.min(1, stats.current / 14));
        break;
      case 'decision':
        sfx.play('call');
        showCall(e);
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
  title.textContent = won ? '你贏了' : '你輸了';
  title.dataset.winner = won ? 'you' : 'ai';
  $('#result-score').textContent = `局數 ${s.score.games[0]} : ${s.score.games[1]}`;
  const mine = stats.shots[0];
  const rows: [string, string][] = [
    ['回合數', String(stats.rallies)],
    ['最長回合', `${stats.longest} 拍`],
    ...SHOT_TEXT.map(([k, label]): [string, string] => [label, String(mine[k])]),
    ['Let／Stroke', `${stats.lets}／${stats.strokes}`],
  ];
  const dl = $('#result-stats');
  dl.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dd.dataset.stat = k;
    return [dt, dd];
  }));
  show('result');
}

function frameOf(r: Run, dt: number): Frame {
  return r.kind === 'tutorial' ? r.tutorial.frame(dt, () => keys.read()) : r.session.frame(dt, () => keys.read());
}

function updateCoach(r: Extract<Run, { kind: 'tutorial' }>): void {
  const v = r.tutorial.view();
  $('#coach-step').textContent = `教學 ${v.lesson + 1}／3`;
  $('#coach-title').textContent = v.title;
  $('#coach-text').textContent = v.instruction;
  $('#coach-progress').textContent = v.complete ? '完成！' : v.progress;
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
  b.addEventListener('click', () => startMatch(b.dataset.difficulty as Difficulty)),
);
document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((b) =>
  b.addEventListener('click', () => (b.dataset.start === 'tutorial' ? startTutorial() : startPractice())),
);
document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', toMenu));
$('#pause-btn').addEventListener('click', () => setPaused(true));
$('#resume').addEventListener('click', () => setPaused(false));
$('#restart').addEventListener('click', restart);
$('#rematch').addEventListener('click', restart);
$('#coach-skip').addEventListener('click', () => {
  if (run?.kind === 'tutorial') run.tutorial.skip();
});
$<HTMLInputElement>('#set-volume').addEventListener('input', (e) => {
  sfx.unlock();
  applySettings({ ...settings, volume: Number((e.target as HTMLInputElement).value) / 100 });
  sfx.play('hit');
});
$<HTMLInputElement>('#set-muted').addEventListener('change', (e) => applySettings({ ...settings, muted: (e.target as HTMLInputElement).checked }));
$<HTMLInputElement>('#set-motion').addEventListener('change', (e) => applySettings({ ...settings, reduceMotion: (e.target as HTMLInputElement).checked }));
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || !run || !$('#result').hidden || !$('#tutorial-done').hidden) return;
  setPaused(!paused);
});
window.addEventListener('blur', () => { if (run && !paused && !hud.hidden) setPaused(true); });
window.addEventListener('resize', () => scene.resize(window.innerWidth, window.innerHeight));
scene.resize(window.innerWidth, window.innerHeight);
applySettings(settings);

let last = performance.now();
function loop(now: number): void {
  const wall = Math.min(250, now - last);
  last = now;
  if (run && !paused && !hud.hidden) {
    const f = frameOf(run, now < stopUntil ? 0 : wall);
    react(f.events, now);
    stats = addEvents(stats, f.events);
    scene.render(f.prev, f.curr, f.alpha, 0, wall / 1000, f.events);
    shownState = f.curr;
    if (run.kind === 'tutorial') {
      updateCoach(run);
      score.textContent = f.curr.mode === 'match' ? scoreText(f.curr) : '教學';
      if (run.tutorial.finished) {
        setPlaying(false);
        scene.setTarget(null);
        show('tutorial-done');
      }
    } else {
      score.textContent = scoreText(f.curr);
      if (f.curr.phase === 'matchover' && $('#result').hidden) finish(f.curr);
    }
  } else {
    shownState ??= new LocalSession({ mode: 'practice', bestOf: 1, difficulty: 'easy', seed: 1, speed: 1, autopilot: false }).state;
    scene.render(shownState, shownState, 1, 0, wall / 1000, []);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
