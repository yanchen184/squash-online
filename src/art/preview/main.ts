import * as THREE from 'three';
import { FACINGS, type Facing, PLAYER_STATES, type PlayerState, isFacing, isPlayerState, playbackRate } from '../animation';
import { PLAYER_IDS, PLAYER_TABLES, type PlayerId, loadedImages } from '../assets';
import { type CourtScene, buildCourt } from '../court/buildCourt';
import { COURT } from '../court/dimensions';
import { COURT_THEMES, type CourtThemeId } from '../court/themes';
import { kitSpecOf } from '../kits';
import { shownSheet } from '../fallback';
import { PlayerSprite, loadSheet } from '../playerSprite';
import { DemoRally } from './demoRally';
import { drawInspector, renderAssetTable } from './inspector';

const STATE_LABELS: Record<PlayerState, string> = {
  idle: '待機 idle',
  run: '跑步 run',
  shuffle: '側滑步 shuffle',
  swing_fore: '正手揮拍 swing_fore',
  swing_back: '反手揮拍 swing_back',
  lunge: '弓步救球 lunge',
  dive: '飛撲 dive',
  serve: '發球 serve',
  celebrate: '慶祝 celebrate',
  dejected: '失分沮喪 dejected',
};
const FACING_LABELS: Record<Facing, string> = { back: '背面（朝前牆）', front: '正面（朝鏡頭）', left: '朝左', right: '朝右' };
const PLAYER_LABELS: Record<PlayerId, string> = { kai: 'Kai（凱）', mira: 'Mira（米拉）' };
const COURT_IDS = Object.keys(COURT_THEMES) as CourtThemeId[];

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`頁面缺少 #${id}`);
  return el;
}
const select = (id: string) => $(id) as HTMLSelectElement;
const input = (id: string) => $(id) as HTMLInputElement;
const canvas = (id: string) => $(id) as HTMLCanvasElement;

function fillSelect(el: HTMLSelectElement, entries: [string, string][], value: string): void {
  el.replaceChildren(...entries.map(([v, label]) => new Option(label, v, false, v === value)));
}

interface PreviewState {
  player: PlayerId;
  kit: string;
  state: PlayerState;
  facing: Facing;
  court: CourtThemeId;
  speed: number;
  playing: boolean;
  t: number;
  demo: boolean;
  reduced: boolean;
}

function readUrl(): PreviewState {
  const q = new URLSearchParams(location.search);
  const player = (PLAYER_IDS as readonly string[]).includes(q.get('player') ?? '') ? (q.get('player') as PlayerId) : 'kai';
  const kits = kitSpecOf(player).kits;
  const kit = kits.some((k) => k.id === q.get('kit')) ? (q.get('kit') as string) : kits[0].id;
  const state = isPlayerState(q.get('state')) ? (q.get('state') as PlayerState) : 'idle';
  const facing = isFacing(q.get('facing')) ? (q.get('facing') as Facing) : 'back';
  const court = (COURT_IDS as string[]).includes(q.get('court') ?? '') ? (q.get('court') as CourtThemeId) : 'club';
  const speed = Number.isFinite(Number(q.get('speed'))) && q.get('speed') !== null ? Number(q.get('speed')) : 5;
  const frame = q.get('frame');
  const paused = q.get('paused') === '1' || frame !== null;
  const reduced = q.has('reduced') ? q.get('reduced') === '1' : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base: PreviewState = { player, kit, state, facing, court, speed, playing: !paused, t: 0, demo: q.get('demo') !== '0', reduced };
  return frame === null ? base : { ...base, t: frameTime(base, Math.max(0, Number(frame) || 0)) };
}

/** 讓 selectFrame 落在第 index 幀正中間的時間 */
function frameTime(s: Pick<PreviewState, 'player' | 'state' | 'facing' | 'speed'>, index: number): number {
  const shown = shownSheet(PLAYER_TABLES[s.player], s.state, s.facing);
  if (!shown) return 0;
  const clamped = Math.min(index, shown.sheet.frames - 1);
  return (clamped + 0.5) / (shown.sheet.fps * playbackRate(shown.state, s.speed));
}

async function main(): Promise<void> {
  const startedAt = performance.now();
  let view = readUrl();
  const loading = $('loading');
  const hud = $('hud');
  const frameLabel = $('frameLabel');
  const frameMeta = $('frameMeta');

  const renderer = new THREE.WebGLRenderer({ canvas: canvas('scene'), antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  const cameraHome = new THREE.Vector3(0, 3.4, COURT.LENGTH + 3.4);
  const lookAt = new THREE.Vector3(0, 1.1, COURT.LENGTH * 0.42);

  const hero = new PlayerSprite(view.player, view.kit);
  hero.sprite.position.set(0.25, 0, 7.2);
  const opponentId = (): PlayerId => (view.player === 'kai' ? 'mira' : 'kai');
  const opponent = new PlayerSprite(opponentId(), kitSpecOf(opponentId()).kits[0].id);
  scene.add(hero.sprite, opponent.sprite);

  let court: CourtScene | null = null;
  let rally: DemoRally | null = null;

  async function loadCourt(id: CourtThemeId): Promise<void> {
    const next = await buildCourt(id);
    if (court) scene.remove(court.group);
    court = next;
    // 鏡頭在後牆外（z > LENGTH），後牆不畫
    next.backWall.visible = false;
    scene.add(next.group);
    scene.background = new THREE.Color(next.theme.background);
    scene.fog = new THREE.Fog(next.theme.fog, 14, 34);
    next.shake.reducedMotion = view.reduced;
    rally = new DemoRally(next);
  }

  async function loadPlayers(): Promise<void> {
    await Promise.all([
      hero.setLook(view.player, view.kit, PLAYER_STATES),
      opponent.setLook(opponentId(), kitSpecOf(opponentId()).kits[0].id, ['idle', 'run', 'shuffle']),
    ]);
  }

  function syncUrl(): void {
    const q = new URLSearchParams({ player: view.player, kit: view.kit, state: view.state, facing: view.facing, court: view.court });
    if (!view.playing) q.set('paused', '1');
    history.replaceState(null, '', `?${q}`);
  }

  function syncControls(): void {
    fillSelect(select('player'), PLAYER_IDS.map((id) => [id, PLAYER_LABELS[id] ?? id]), view.player);
    fillSelect(select('kit'), kitSpecOf(view.player).kits.map((k) => [k.id, k.label]), view.kit);
    fillSelect(select('state'), PLAYER_STATES.map((s) => [s, STATE_LABELS[s]]), view.state);
    fillSelect(select('facing'), FACINGS.map((f) => [f, FACING_LABELS[f]]), view.facing);
    fillSelect(select('court'), COURT_IDS.map((c) => [c, COURT_THEMES[c].label]), view.court);
    input('speed').value = String(view.speed);
    $('speedOut').textContent = `${view.speed.toFixed(1)} m/s`;
    $('play').textContent = view.playing ? '暫停' : '播放';
    input('demo').checked = view.demo;
    input('reduced').checked = view.reduced;
  }

  function update(patch: Partial<PreviewState>): void {
    const stateChanged = patch.state !== undefined && patch.state !== view.state;
    view = { ...view, ...patch, ...(stateChanged ? { t: 0 } : {}) };
    if (court) court.shake.reducedMotion = view.reduced;
    syncControls();
    syncUrl();
  }

  function step(delta: number): void {
    const current = hero.last?.index ?? 0;
    const frames = shownSheet(PLAYER_TABLES[view.player], view.state, view.facing)?.sheet.frames ?? 1;
    const index = (current + delta + frames) % frames;
    update({ playing: false, t: frameTime(view, index) });
  }

  select('player').addEventListener('change', async (e) => {
    const player = (e.target as HTMLSelectElement).value as PlayerId;
    update({ player, kit: kitSpecOf(player).kits[0].id });
    await loadPlayers();
  });
  select('kit').addEventListener('change', async (e) => {
    update({ kit: (e.target as HTMLSelectElement).value });
    await loadPlayers();
  });
  select('state').addEventListener('change', (e) => update({ state: (e.target as HTMLSelectElement).value as PlayerState }));
  select('facing').addEventListener('change', (e) => update({ facing: (e.target as HTMLSelectElement).value as Facing }));
  select('court').addEventListener('change', async (e) => {
    update({ court: (e.target as HTMLSelectElement).value as CourtThemeId });
    await loadCourt(view.court);
  });
  input('speed').addEventListener('input', (e) => update({ speed: Number((e.target as HTMLInputElement).value) }));
  input('demo').addEventListener('change', (e) => update({ demo: (e.target as HTMLInputElement).checked }));
  input('reduced').addEventListener('change', (e) => update({ reduced: (e.target as HTMLInputElement).checked }));
  $('play').addEventListener('click', () => update({ playing: !view.playing }));
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
    if (e.key === ' ') {
      e.preventDefault();
      update({ playing: !view.playing });
    } else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });

  syncControls();
  await Promise.all([loadCourt(view.court), loadPlayers()]);
  const firstPaintMs = performance.now() - startedAt;
  loading.classList.add('done');

  function resize(): void {
    const el = renderer.domElement;
    const { clientWidth: w, clientHeight: h } = el;
    if (el.width !== Math.floor(w * renderer.getPixelRatio()) || el.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  const clock = new THREE.Clock();
  let sceneTime = 0;
  let lastAssetRefresh = -1;

  async function refreshAssets(): Promise<void> {
    const images = await loadedImages();
    renderAssetTable($('assetRows'), $('assetTotal'), images);
    $('firstPaint').textContent = `首屏可互動：${firstPaintMs.toFixed(0)} ms（含 ${images.length} 張圖下載與解碼）`;
  }

  function frame(): void {
    const dt = Math.min(clock.getDelta(), 0.05);
    sceneTime += dt;
    resize();
    if (view.playing) {
      const shown = shownSheet(PLAYER_TABLES[view.player], view.state, view.facing);
      view.t += dt;
      // 單次動作在預覽中停 0.5 秒後重播
      const duration = shown ? shown.sheet.frames / (shown.sheet.fps * playbackRate(shown.state, view.speed)) : 0;
      if (shown && !shown.sheet.loop && view.t > duration + 0.5) view.t = 0;
    }
    const selection = hero.show({ state: view.state, facing: view.facing, speed: view.speed, t: view.t });

    if (court && rally) {
      court.update(sceneTime, dt);
      const demoActive = view.demo;
      court.trail.group.visible = demoActive;
      opponent.sprite.visible = demoActive;
      if (demoActive) {
        rally.update(sceneTime, dt);
        const o = rally.opponent;
        opponent.sprite.position.copy(o.position);
        opponent.show({ state: o.state, facing: o.facing, speed: o.speed, t: o.t });
      }
      const shake = court.shake.update(sceneTime, dt);
      camera.position.copy(cameraHome).add(shake);
      camera.lookAt(lookAt);
    }
    renderer.render(scene, camera);

    if (selection) {
      const sheet = PLAYER_TABLES[view.player].states[selection.state];
      const borrowed = selection.state === view.state ? '' : `（缺圖，暫用${STATE_LABELS[selection.state]}）`;
      frameLabel.textContent = `${STATE_LABELS[view.state]}${borrowed} · ${FACING_LABELS[selection.facing]} · 第 ${selection.index + 1}/${sheet.frames} 幀`;
      frameMeta.textContent = `${sheet.fps} fps${sheet.loop ? ' 循環' : ' 單次'} · 幀 ${selection.rect.w}×${selection.rect.h}`;
      void loadSheet(view.player, selection.state, view.kit).then((s) =>
        drawInspector(canvas('frameView'), canvas('strip'), s.texture.image as HTMLCanvasElement, PLAYER_TABLES[view.player], selection),
      );
    }
    hud.textContent = `${court?.theme.label ?? ''} · 觀眾 ${court?.crowd.count ?? 0} · 粒子 ${court?.particles.count ?? 0} · 牆痕 ${court?.wallMarks.count ?? 0}${view.reduced ? ' · 減少動態' : ''}`;

    if (Math.floor(sceneTime) !== lastAssetRefresh) {
      lastAssetRefresh = Math.floor(sceneTime);
      void refreshAssets();
    }
    (window as unknown as { __artPreview: unknown }).__artPreview = {
      ready: true,
      firstPaintMs,
      state: view.state,
      facing: view.facing,
      frame: selection?.index ?? null,
      court: view.court,
      player: view.player,
    };
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

main().catch((error: unknown) => {
  const el = document.getElementById('loading');
  if (el) {
    el.textContent = `預覽載入失敗：${error instanceof Error ? error.message : String(error)}`;
    el.classList.add('error');
  }
  throw error;
});
