import { Keyboard } from './game/keys';
import { LocalSession } from './game/local';
import { PALETTES, SHIRTS } from './render/palettes';
import { CourtScene } from './render/scene';
import type { MatchState, Mode } from './sim/types';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

const canvas = $<HTMLCanvasElement>('#court');
const hud = $('#hud');
const score = $('[data-testid="score"]');
const menu = $('#menu');
const result = $('#result');
const params = new URLSearchParams(location.search);
const speed = Number(params.get('speed') ?? '1') || 1;
const autopilot = params.has('autopilot');

const scene = new CourtScene(canvas, PALETTES[0]!, SHIRTS[0]!.color);
const keys = new Keyboard();
let session: LocalSession | null = null;
let shownState: MatchState | null = null;

function resize(): void {
  scene.resize(window.innerWidth, window.innerHeight);
}

function scoreText(s: MatchState): string {
  if (s.mode === 'practice') return `練習　命中 ${s.practice.hits}　連續 ${s.practice.streak}　最佳 ${s.practice.best}`;
  const { points, games } = s.score;
  return `你 ${points[0]} : ${points[1]} AI　局數 ${games[0]}–${games[1]}`;
}

function start(mode: Mode): void {
  session?.dispose();
  session = new LocalSession({ mode, bestOf: 3, difficulty: 'easy', seed: Date.now() >>> 0, speed, autopilot });
  menu.hidden = true;
  result.hidden = true;
  hud.hidden = false;
  keys.attach();
}

function toMenu(): void {
  session?.dispose();
  session = null;
  keys.detach();
  hud.hidden = true;
  result.hidden = true;
  menu.hidden = false;
}

function finish(s: MatchState): void {
  keys.detach();
  hud.hidden = true;
  $('#result-title').textContent = s.score.winner === 0 ? '你贏了' : '你輸了';
  $('#result-score').textContent = `局數 ${s.score.games[0]} : ${s.score.games[1]}`;
  result.hidden = false;
}

document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((b) =>
  b.addEventListener('click', () => start(b.dataset.start === 'practice' ? 'practice' : 'match')),
);
document.querySelector('[data-menu]')?.addEventListener('click', toMenu);
$('#quit').addEventListener('click', toMenu);
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function loop(now: number): void {
  const dt = now - last;
  last = now;
  if (session) {
    const f = session.frame(dt, () => keys.read());
    if (f) {
      scene.render(f.prev, f.curr, f.alpha, 0, dt / 1000, f.events);
      shownState = f.curr;
      score.textContent = scoreText(f.curr);
      if (f.curr.phase === 'matchover' && result.hidden) finish(f.curr);
    }
  } else if (shownState) {
    scene.render(shownState, shownState, 1, 0, dt / 1000, []);
  } else {
    const idle = new LocalSession({ mode: 'practice', bestOf: 1, difficulty: 'easy', seed: 1, speed: 1, autopilot: false }).state;
    shownState = idle;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
