import * as THREE from 'three';
import { NICK_IMPACT, ShakeRig } from './impact';
import { BALL_RADIUS, BACK_OUT, CENTER_X, COURT_L, COURT_W, FRONT_OUT, LINE_W, REACH, TIN } from '../sim/constants';
import { outHeight } from '../sim/court';
import { animationOf } from '../sim/anim';
import { canHit, inReach } from '../sim/match';
import type { MatchState, Side, SimEvent } from '../sim/types';
import type { CourtThemeId } from '../art/court/themes';
import { ArtCourtLayer } from './artCourt';
import { backLineOpacity, buildCourt, disposeTree } from './court';
import { type Palette, paletteById } from './palettes';
import { type PlayerFactory, type PlayerRenderer } from './player';
import { DEFAULT_TRAIL, SpritePlayer } from './spritePlayer';
import type { AimPreview } from '../game/aim';
import { CourtGuides, type GuideState } from './guides';
import { AdaptiveResolution } from './resolution';
import { EffectLayer } from '../effects/layer';
import type { EffectName } from '../effects/catalog';
import type { WeatherId } from '../game/weather';
import { WeatherLayer } from './weather';
import { SweatLayer } from './sweat';
import { MoveMarker } from './moveMarker';
import { ESTABLISH_POSE, ESTABLISH_SECONDS, establishBlend, playPose } from './camera';
import { aimOffset, desiredZoom, type FrameScene, fitZoom, fovFor, framePoints, type ZoomKick, ZoomRig, type ZoomTuning, zoomTuning } from './autoCamera';
import { type LastHit, motionOf, STROKES, strokeOf } from './motion';
import { DEFAULT_CHARACTER, styleOf } from '../game/characters';
import { facingFromAngle } from './spritePlayer';

const BALL_VISUAL_R = 0.095;
const TRAIL = 6;
/** 美術球場自帶燈光；掛上後把灰盒用的燈調暗，避免過曝 */
const ART_LIGHT_SCALE = 0.25;
const GREYBOX_PALETTE: Record<CourtThemeId, Palette['id']> = { club: 'maple', glass: 'glass' };

/** 球拍皮膚在場上的樣子 */
export interface SwingLook {
  readonly trail: number;
  readonly flash: readonly string[];
  readonly perfect: readonly string[];
}

export interface ArtLook {
  court: CourtThemeId;
  /** 依 side 排列的名冊角色 id */
  characters: readonly [string, string];
}

function reportArtError(error: unknown): void {
  console.error('美術素材載入失敗，改用灰盒畫面', error);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface Flash {
  mesh: THREE.Mesh;
  life: number;
}

/** How long a line-call marker stays on screen (s). */
const MARK_LIFE = 1.8;
const MARK_COLOR = 0xff2d2d;
const SIDE_SLOPE = Math.atan2(FRONT_OUT - BACK_OUT, COURT_L);

type LineEvent = Extract<SimEvent, { type: 'out' }> | Extract<SimEvent, { type: 'tin' }>;

/**
 * Marker for a line call: a ring where the ball touched and a highlight on the touched line.
 * Exported for tests; positions are in court coordinates.
 */
export function lineMarker(e: LineEvent): THREE.Group {
  const g = new THREE.Group();
  g.name = 'line-mark';
  const mat = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: MARK_COLOR, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide });
  const wall = e.type === 'tin' ? 'front' : e.wall;
  const z = e.type === 'tin' ? 0 : e.z;
  const spot = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.15, 24), mat());
  spot.name = 'mark:spot';
  spot.renderOrder = 4;
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.1, LINE_W * 1.6), mat());
  bar.name = 'mark:line';
  bar.renderOrder = 4;
  const inset = 0.02;
  if (wall === 'front' || wall === 'back') {
    const wz = wall === 'front' ? inset : COURT_L - inset;
    spot.position.set(e.x, e.y, wz);
    const lineY = e.type === 'tin' ? TIN - LINE_W / 2 : outHeight(wall) + LINE_W / 2;
    bar.position.set(Math.min(COURT_W - 0.55, Math.max(0.55, e.x)), lineY, wz);
  } else if (wall === 'left' || wall === 'right') {
    const facing = wall === 'left' ? 1 : -1;
    const wx = wall === 'left' ? inset : COURT_W - inset;
    spot.position.set(wx, e.y, z);
    spot.rotation.y = Math.PI / 2;
    bar.position.set(wx, outHeight(wall, z) + LINE_W / 2, z);
    bar.rotation.set(0, facing * Math.PI / 2, facing * SIDE_SLOPE);
  } else {
    spot.position.set(e.x, e.y, z);
    spot.rotation.x = Math.PI / 2;
    bar.visible = false;
  }
  g.userData.wall = wall;
  g.add(spot, bar);
  return g;
}

/** 撲救落地那一幀（dive 開始後的 tick），播落地塵土 */
const DIVE_LAND_TICK = 11;
/** 側牆撞擊點低於這個高度（m）視為擦到牆角（nick），只影響特效 */
export const NICK_HEIGHT = 0.14;

export function isNick(ballY: number): boolean {
  return ballY <= NICK_HEIGHT;
}

/** 揮拍側在畫面左右：背對鏡頭時正手在右，面向鏡頭時左右對調，側身時朝面向的那邊 */
export function handOf(facing: number, fore: boolean): 1 | -1 {
  const f = facingFromAngle(facing);
  if (f === 'right') return 1;
  if (f === 'left') return -1;
  const base = fore ? 1 : -1;
  return (f === 'back' ? base : -base) as 1 | -1;
}

/** 球朝球員飛來、快進入擊球範圍的程度 0～1（對手能提早看出要揮拍） */
export function incomingOf(s: MatchState, side: Side): number {
  if (s.phase !== 'rally' || !canHit(s, side)) return 0;
  const pl = s.players[side];
  if (pl.swingT >= 0) return 0;
  const d = Math.hypot(s.ball.p.x - pl.x, s.ball.p.z - pl.z);
  const closing = (s.ball.p.x - pl.x) * s.ball.v.x + (s.ball.p.z - pl.z) * s.ball.v.z < 0;
  if (!closing) return 0;
  return Math.max(0, Math.min(1, 1 - (d - REACH) / 1.8));
}

/** 視線偏移的跟隨速度（每秒） */
const AIM_FOLLOW = 2.5;

/** sim 事件對應的強調拉近：殺球／高壓最明顯、飛撲救球、得分、自己擊球 */
function kickOf(e: SimEvent, curr: MatchState, viewer: Side): ZoomKick | null {
  if (e.type === 'rallyEnd') return 'point';
  if (e.type !== 'hit' || e.shot === 'serve') return null;
  if (STROKES[strokeOf(curr.players[e.side].key, e)].heavy && e.quality !== 'loose') return 'kill';
  if (e.reach === 'dive') return 'save';
  return e.side === viewer ? 'hit' : null;
}

/** The 3D view of a match. Reads states only; never changes them. */
export class CourtScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  private court: THREE.Group | null = null;
  private readonly players: [PlayerRenderer, PlayerRenderer];
  private readonly moveMarker = new MoveMarker();
  private readonly guides = new CourtGuides();
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly shakeRig = new ShakeRig();
  private lastShake = { x: 0, y: 0 };
  /** When true, camera shake is off. */
  reduceMotion = false;
  /** 自動鏡頭（拉近拉遠）；只影響畫面 */
  autoCamera = true;
  private readonly zoomRig = new ZoomRig();
  private baseFov = 50;
  /** 平順後的視線偏移（m） */
  private readonly aim = { dy: 0, dz: 0 };
  private readonly resolution: AdaptiveResolution;
  private size = { w: 1, h: 1 };
  private bottomInset = 0;
  private readonly ball: THREE.Mesh;
  private readonly ballMat: THREE.MeshLambertMaterial;
  private readonly trail: THREE.Mesh[] = [];
  private readonly trailPos: THREE.Vector3[] = [];
  private readonly shadow: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly target: THREE.Mesh;
  private readonly feeder: THREE.Mesh;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly flashes: Flash[] = [];
  private readonly marks: { obj: THREE.Group; life: number }[] = [];
  private palette: Palette;
  private camX = CENTER_X;
  /** 實際拿來畫的鏡頭；平時等於比賽鏡頭，開場時從前場往後牆的鏡頭移過來。點擊與投影一律用比賽鏡頭。 */
  private readonly shotCamera = new THREE.PerspectiveCamera();
  /** 開場鏡頭已經過的秒數；null 表示沒有開場鏡頭 */
  private establishT: number | null = null;
  private readonly shown = { x: [0, 0], z: [0, 0] };
  private readonly art = new ArtCourtLayer();
  private readonly ballWorld = new THREE.Vector3();
  private lastPhase: MatchState['phase'] | null = null;
  private readonly fx = new EffectLayer();
  private readonly weather = new WeatherLayer();
  private readonly sweat = new SweatLayer();
  private weatherId: WeatherId | null = null;
  private readonly lastHit: [LastHit | null, LastHit | null] = [null, null];
  private readonly swing: [SwingLook | null, SwingLook | null] = [null, null];
  private readonly fxPoint = new THREE.Vector3();
  private readonly ballVel = new THREE.Vector3();
  private time = 0;

  constructor(canvas: HTMLCanvasElement, palette: Palette, shirt: number, makePlayer: PlayerFactory = (c) => new SpritePlayer(DEFAULT_CHARACTER, c, reportArtError)) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.resolution = new AdaptiveResolution(Math.min(window.devicePixelRatio, 2));
    this.renderer.setPixelRatio(this.resolution.current);
    this.palette = palette;
    this.hemi = new THREE.HemisphereLight(palette.light, palette.ambient, 1.6);
    this.sun = new THREE.DirectionalLight(palette.light, 1.4);
    this.sun.position.set(2, 9, 7);
    this.scene.add(this.hemi, this.sun);

    this.players = [makePlayer(shirt), makePlayer(palette.opponentShirt)];
    this.scene.add(this.players[0].root, this.players[1].root);

    this.ballMat = new THREE.MeshLambertMaterial({ color: palette.ball, emissive: palette.ball, emissiveIntensity: 0.15 });
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(BALL_VISUAL_R, 1), this.ballMat);
    this.scene.add(this.ball);
    for (let i = 0; i < TRAIL; i++) {
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(BALL_VISUAL_R * (0.8 - i * 0.1), 0),
        new THREE.MeshBasicMaterial({ color: palette.ball, transparent: true, opacity: 0.25 - i * 0.035, depthWrite: false }),
      );
      this.trail.push(m);
      this.trailPos.push(new THREE.Vector3());
      this.scene.add(m);
    }

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_VISUAL_R * 1.3, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);

    this.ringMat = new THREE.MeshBasicMaterial({ color: palette.ring, transparent: true, opacity: 0.55, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(REACH - 0.05, REACH, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.scene.add(this.ring);

    this.scene.add(this.guides.root);

    this.scene.add(this.moveMarker.root);

    this.target = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.06, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.target.visible = false;
    this.scene.add(this.target);

    this.feeder = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.4), new THREE.MeshLambertMaterial({ color: 0x334155, flatShading: true }));
    this.feeder.position.set(CENTER_X, 0.35, 0.5);
    this.scene.add(this.feeder);

    this.fx.onError = reportArtError;
    this.scene.add(this.fx.root);
    this.scene.add(this.sweat.root);
    this.art.onError = reportArtError;
    this.art.onReady = () => this.applyArtCourt();
    this.scene.add(this.art.root);
    this.art.root.add(this.weather.root);

    this.setPalette(palette);
  }

  /** 換球場主題與兩邊球員的角色。美術載好前畫灰盒。 */
  setArt(look: ArtLook): void {
    this.setPalette(paletteById(GREYBOX_PALETTE[look.court]));
    this.art.setTheme(look.court);
    this.players.forEach((p, side) => {
      if (p instanceof SpritePlayer) p.setCharacter(look.characters[side]);
    });
    this.applyArtCourt();
  }

  /** 一邊球員的揮拍外觀（殘影色、擊球閃光色盤）；null 回到預設 */
  setSwingLook(side: Side, look: SwingLook | null): void {
    this.swing[side] = look;
    const p = this.players[side];
    if (p instanceof SpritePlayer) p.setTrail(look?.trail ?? DEFAULT_TRAIL);
  }

  /** 美術球場目前是否已顯示 */
  get artReady(): boolean {
    return this.art.ready;
  }

  /** 每位球員實際播放的美術狀態（灰盒時為 null），供測試與除錯 */
  get shownStates(): (string | null)[] {
    return this.players.map((p) => (p instanceof SpritePlayer ? p.shownState : null));
  }

  get requestedStates(): (string | null)[] {
    return this.players.map((p) => (p instanceof SpritePlayer ? p.requestedState : null));
  }

  private applyArtCourt(): void {
    const ready = this.art.ready;
    if (this.court) this.court.visible = !ready;
    this.art.root.visible = ready;
    if (ready) {
      this.art.applyFog(this.scene);
      this.applyWeather();
    }
    else {
      this.scene.background = new THREE.Color(this.palette.sky);
      this.scene.fog = new THREE.Fog(this.palette.sky, 22, 45);
    }
    this.hemi.intensity = ready ? 1.6 * ART_LIGHT_SCALE : 1.6;
    this.sun.intensity = ready ? 1.4 * ART_LIGHT_SCALE : 1.4;
  }

  /** 套用天氣；null 表示不顯示天氣（例如選單畫面） */
  setWeather(id: WeatherId | null): void {
    this.weatherId = id;
    this.applyWeather();
  }

  /** 目前畫面上的天氣，供測試讀取 */
  get weatherState(): { weather: WeatherId; court: string; particles: number } | null {
    return this.weather.active;
  }

  private applyWeather(): void {
    const court = this.art.current;
    if (!this.art.ready || !court) return;
    if (this.weatherId) this.weather.apply(this.weatherId, court.theme.id, court.group, this.scene);
    else {
      this.weather.clear(court.group);
      this.art.applyFog(this.scene);
    }
  }

  setPalette(p: Palette): void {
    this.palette = p;
    if (this.court) {
      this.scene.remove(this.court);
      disposeTree(this.court);
    }
    this.court = buildCourt(p);
    this.scene.add(this.court);
    this.applyArtCourt();
    this.hemi.color.setHex(p.light);
    this.hemi.groundColor.setHex(p.ambient);
    this.sun.color.setHex(p.light);
    this.ballMat.color.setHex(p.ball);
    this.ballMat.emissive.setHex(p.ball);
    for (const t of this.trail) (t.material as THREE.MeshBasicMaterial).color.setHex(p.ball);
    this.players[1].setShirt(p.opponentShirt);
  }

  setShirts(mine: number, viewer: Side): void {
    this.players[viewer].setShirt(mine);
    this.players[viewer === 0 ? 1 : 0].setShirt(this.palette.opponentShirt);
  }

  /** Tutorial marker on the floor; null hides it. */
  setTarget(spot: { x: number; z: number } | null): void {
    this.target.visible = spot !== null;
    if (spot) this.target.position.set(spot.x, 0.03, spot.z);
  }

  /** Predicted flight of the shot being pulled; null hides it. */
  setAimTarget(preview: AimPreview | null): void {
    this.guides.setAim(preview);
  }

  /** What the court guides show, for tests. */
  get guideState(): GuideState {
    return this.guides.state;
  }

  /** Tap-to-move marker on the floor; null fades it out. */
  setMoveTarget(spot: { x: number; z: number } | null): void {
    this.moveMarker.set(spot);
  }

  /** What the tap-to-move marker shows now. */
  get moveMarkerState(): MoveMarker['state'] {
    return this.moveMarker.state;
  }

  /** Floor point (court coordinates) under a client pixel, or null when the ray misses the floor. */
  floorAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.floorPlane, new THREE.Vector3());
    return hit ? { x: hit.x, z: hit.z } : null;
  }

  /** Client pixel of a court point; used by e2e to tap a spot. */
  screenOf(x: number, z: number, y = 0): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const framed = Math.max(1, h - this.bottomInset);
    const aspect = w / framed;
    this.camera.aspect = aspect;
    this.baseFov = aspect >= 1.2 ? 50 : Math.min(82, 50 * (1.2 / aspect) ** 0.75);
    this.camera.fov = fovFor(this.baseFov, this.zoomRig.zoom);
    if (this.bottomInset > 0) this.camera.setViewOffset(w, framed, 0, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Frames the court in the top `h - px` pixels, so on-screen controls along the bottom edge leave it visible. */
  setBottomInset(px: number): void {
    if (px === this.bottomInset) return;
    this.bottomInset = px;
    this.resize(this.size.w, this.size.h);
  }

  /** Draws `curr`, blended from `prev` by alpha in [0,1]; `events` are the simulation events since the last frame. */
  /** `frozen` is hit-stop: players, ball, trail and effects hold still while the camera (zoom, shake) keeps moving. */
  render(prev: MatchState, curr: MatchState, alpha: number, viewer: Side, dt: number, events: readonly SimEvent[], frozen = false): void {
    const ratio = this.resolution.sample(dt * 1000);
    if (ratio !== null) this.renderer.setPixelRatio(ratio);
    const t = Math.max(0, Math.min(1, alpha));
    const step = frozen ? 0 : dt;
    this.time += step;
    this.fx.reduceMotion = this.reduceMotion;
    this.sweat.reduceMotion = this.reduceMotion;
    for (const e of events) {
      if (e.type === 'hit' && e.shot !== 'serve') {
        const pl = curr.players[e.side];
        this.lastHit[e.side] = { stroke: strokeOf(pl.key, e), quality: e.quality, offset: e.offset, reach: e.reach, age: 0 };
      }
      const kick = kickOf(e, curr, viewer);
      if (kick) this.zoomRig.kick(kick);
    }
    for (const side of [0, 1] as const) {
      const a = prev.players[side];
      const b = curr.players[side];
      const model = this.players[side];
      model.root.visible = b.active;
      const x = lerp(a.x, b.x, t);
      const z = lerp(a.z, b.z, t);
      const last = this.lastHit[side];
      if (last) last.age += step * 60;
      if (curr.phase !== 'rally' && curr.phase !== 'serve') this.lastHit[side] = null;
      const anim = animationOf(curr, side);
      const hand = handOf(anim.facing, b.fore);
      const stroke = strokeOf(b.key, b.swingT >= 0 ? null : last && { volley: last.stroke === 'volley', overhead: last.stroke === 'overhead' });
      const style = model instanceof SpritePlayer ? styleOf(model.character) : 'allround';
      const transform = motionOf({
        player: b,
        prevPlayer: a,
        hand,
        backView: facingFromAngle(anim.facing) === 'back',
        last: this.lastHit[side],
        incoming: incomingOf(curr, side),
        time: this.time,
        style,
      });
      model.pose(x, z, anim, b.swingT, { transform, stroke, hand });
      if (b.anim === 'dive' && a.animT < DIVE_LAND_TICK && b.animT >= DIVE_LAND_TICK && b.anim === a.anim) {
        this.fx.play('landing', this.fxPoint.set(x + hand * 0.4, 0.02, z));
      }
      this.shown.x[side] = x;
      this.shown.z[side] = z;
    }

    const teleport = Math.hypot(curr.ball.p.x - prev.ball.p.x, curr.ball.p.z - prev.ball.p.z) > 1.5;
    const bx = teleport ? curr.ball.p.x : lerp(prev.ball.p.x, curr.ball.p.x, t);
    const by = teleport ? curr.ball.p.y : lerp(prev.ball.p.y, curr.ball.p.y, t);
    const bz = teleport ? curr.ball.p.z : lerp(prev.ball.p.z, curr.ball.p.z, t);
    const ballVisible = curr.phase !== 'feed' && curr.phase !== 'matchover';
    const artReady = this.art.ready;
    this.ball.visible = ballVisible && !artReady;
    this.ball.position.set(bx, Math.max(BALL_VISUAL_R, by + (BALL_VISUAL_R - BALL_RADIUS)), bz);
    this.shadow.visible = ballVisible;
    this.shadow.position.set(bx, 0.01, bz);
    const hScale = 1 + by * 0.25;
    this.shadow.scale.set(hScale, hScale, 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.45 - by * 0.07);
    if (teleport) this.trailPos.forEach((p) => p.set(bx, by, bz));
    if (!frozen) {
      for (let i = TRAIL - 1; i > 0; i--) this.trailPos[i]!.copy(this.trailPos[i - 1]!);
      this.trailPos[0]!.copy(this.ball.position);
    }
    this.trail.forEach((m, i) => {
      m.visible = ballVisible && curr.phase === 'rally' && !artReady;
      m.position.copy(this.trailPos[Math.min(TRAIL - 1, i + 1)]!);
    });

    const me = curr.players[viewer];
    this.ring.visible = me.active;
    this.ring.position.set(this.shown.x[viewer]!, 0.012, this.shown.z[viewer]!);
    const ready = canHit(curr, viewer) && inReach(me, curr.ball);
    this.ringMat.color.setHex(ready ? this.palette.ringActive : this.palette.ring);
    this.ringMat.opacity = ready ? 0.85 : 0.45;

    this.feeder.visible = curr.mode === 'practice';
    if (this.target.visible) this.target.rotation.y += dt * 1.5;
    this.moveMarker.reduceMotion = this.reduceMotion;
    this.moveMarker.update(dt);

    this.guides.reduceMotion = this.reduceMotion;
    this.guides.update(curr, viewer, { x: this.shown.x[viewer]!, z: this.shown.z[viewer]! }, events, dt);

    for (const e of events) {
      if (e.type === 'hit') this.flash(bx, by, bz, 0xffffff);
      else if (e.type === 'wall' && e.wall === 'front') this.flash(bx, by, 0.03, this.palette.line);
      else if (e.type === 'out' || e.type === 'tin') this.mark(e);
      this.playEffect(e, curr, bx, by, bz);
    }
    this.fx.update(step, this.fxPoint.set(bx, by, bz));
    this.weather.update(step);
    this.sweat.update(step, curr.players.map((p, i) => ({ x: this.shown.x[i]!, z: this.shown.z[i]!, stamina: p.stamina, active: p.active })));
    this.tickFlashes(step);
    this.tickMarks(step);
    this.setBackLine(ballVisible ? bz : 0);

    const ballSpeed = Math.hypot(curr.ball.v.x, curr.ball.v.y, curr.ball.v.z);
    this.art.update(
      step,
      {
        ball: this.ballWorld.copy(this.ball.position),
        ballVisible,
        ballSpeed,
        trail: curr.phase === 'rally',
        resetTrail: teleport || curr.phase !== this.lastPhase,
        players: [0, 1].map((i) => ({ x: this.shown.x[i]!, z: this.shown.z[i]! })),
      },
      events,
    );
    this.lastPhase = curr.phase;

    const px = this.shown.x[viewer]!;
    this.camX += (CENTER_X + (px - CENTER_X) * 0.45 - this.camX) * Math.min(1, dt * 4);
    const portrait = this.camera.aspect < 1.2;
    const pose = playPose(portrait, this.camX);
    this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    const tuning = zoomTuning({ enabled: this.autoCamera, reduced: this.reduceMotion, portrait });
    const framing = this.framing(curr, viewer, ballVisible);
    const goal = aimOffset(framing);
    const follow = Math.min(1, dt * AIM_FOLLOW);
    this.aim.dy += (goal.dy * tuning.pan - this.aim.dy) * follow;
    this.aim.dz += (goal.dz * tuning.pan - this.aim.dz) * follow;
    const target = { x: pose.target.x, y: pose.target.y + this.aim.dy, z: pose.target.z + this.aim.dz };
    this.camera.lookAt(target.x, target.y, target.z);
    this.camera.updateMatrixWorld();
    this.autoZoom(framing, tuning, dt);
    this.frameShot(target, dt);
    this.shakeRig.reduceMotion = this.reduceMotion;
    const shake = this.shakeRig.update(dt);
    this.lastShake = shake;
    this.shotCamera.translateX(shake.x).translateY(shake.y);
    this.shotCamera.updateMatrixWorld();
    this.renderer.render(this.scene, this.shotCamera);
    this.shotCamera.translateX(-shake.x).translateY(-shake.y);
    this.shotCamera.updateMatrixWorld();
  }

  /** 這一幀鏡頭震動的位移（m，鏡頭右方與上方），給 e2e 讀 */
  get shakeOffset(): { x: number; y: number } {
    return this.lastShake;
  }

  /** 自動鏡頭目前的縮放與強調拉近（給 e2e 讀） */
  get zoomState(): { zoom: number; kick: ZoomKick | null; on: boolean } {
    return { zoom: this.zoomRig.zoom, kick: this.zoomRig.kicking, on: this.autoCamera };
  }

  private framing(curr: MatchState, viewer: Side, ballVisible: boolean): FrameScene {
    const other = viewer === 0 ? 1 : 0;
    return {
      me: { x: this.shown.x[viewer]!, z: this.shown.z[viewer]! },
      them: curr.players[other].active ? { x: this.shown.x[other]!, z: this.shown.z[other]! } : null,
      ball: ballVisible ? { x: this.ball.position.x, y: this.ball.position.y, z: this.ball.position.z } : null,
      courtW: COURT_W,
      courtL: COURT_L,
      frontOut: FRONT_OUT,
    };
  }

  /** 構圖縮放夾在「所有取景點看得到」之內，平順套到比賽鏡頭的視角；點擊與 screenOf 用同一支鏡頭 */
  private autoZoom(framing: FrameScene, tuning: ZoomTuning, dt: number): void {
    let frame = 1;
    let tight = 1;
    if (this.autoCamera) {
      const points = framePoints(framing);
      const box = { bottom: -1 + (2 * this.bottomInset) / Math.max(1, this.size.h) };
      frame = Math.min(desiredZoom(framing, tuning), fitZoom(this.camera, this.baseFov, points, box, tuning.min, tuning.max));
      tight = fitZoom(this.camera, this.baseFov, points, box, tuning.min, tuning.max * 1.2, 0.25);
    }
    const zoom = this.zoomRig.update(dt, frame, tight, tuning);
    this.camera.fov = fovFor(this.baseFov, zoom);
    this.camera.updateProjectionMatrix();
  }

  /** 開場鏡頭：從後牆後方高處俯看整個球場，再推進到比賽鏡頭；減少動態時不播 */
  establish(): void {
    this.establishT = this.reduceMotion ? null : 0;
  }

  /** 開場鏡頭是否還在播（給 e2e 讀） */
  get establishing(): boolean {
    return this.establishT !== null;
  }

  private frameShot(target: { x: number; y: number; z: number }, dt: number): void {
    this.shotCamera.copy(this.camera);
    if (this.establishT === null) return;
    const k = establishBlend(this.establishT);
    const from = ESTABLISH_POSE;
    const mix = (a: number, b: number): number => a + (b - a) * k;
    this.shotCamera.position.set(
      mix(from.position.x, this.camera.position.x),
      mix(from.position.y, this.camera.position.y),
      mix(from.position.z, this.camera.position.z),
    );
    this.shotCamera.lookAt(mix(from.target.x, target.x), mix(from.target.y, target.y), mix(from.target.z, target.z));
    this.shotCamera.updateMatrixWorld();
    this.establishT += dt;
    if (this.establishT >= ESTABLISH_SECONDS) this.establishT = null;
  }

  /** sim 事件對應的 PixelFX 特效：球拍、前牆、側牆、擦邊（nick）、tin、出界各一種 */
  private playEffect(e: SimEvent, curr: MatchState, bx: number, by: number, bz: number): void {
    const ball = curr.ball;
    this.ballVel.set(ball.v.x, ball.v.y, ball.v.z);
    switch (e.type) {
      case 'hit': {
        if (e.shot === 'serve') return;
        const stroke = STROKES[strokeOf(curr.players[e.side].key, e)];
        const look = this.swing[e.side];
        const perfect = e.quality === 'perfect';
        this.fx.play(perfect ? 'racketPerfect' : 'racket', this.fxPoint.set(bx, by, bz + 0.05), false, perfect ? look?.perfect : look?.flash);
        if (stroke.heavy && e.quality !== 'loose') {
          this.fx.play('kill', this.fxPoint.set(bx, by, bz + 0.05));
          this.fx.speedLines(this.ballVel);
        }
        break;
      }
      case 'wall':
        if (e.wall === 'front') this.fx.play('front', this.fxPoint.set(bx, by, 0.06));
        else if (e.wall === 'left' || e.wall === 'right') {
          const wx = e.wall === 'left' ? 0.06 : COURT_W - 0.06;
          if (isNick(by)) {
            this.fx.play('nick', this.fxPoint.set(wx, 0.02, bz));
            this.fx.speedLines(this.ballVel);
            this.shake(NICK_IMPACT.shake, NICK_IMPACT.shakeMs);
          } else this.fx.play('side', this.fxPoint.set(wx, by, bz), e.wall === 'right');
        }
        break;
      case 'tin':
        this.fx.play('tin', this.fxPoint.set(e.x, e.y, 0.06));
        break;
      case 'out':
        this.fx.play('out', this.fxPoint.set(e.x, Math.max(0.3, e.y), e.z));
        break;
      default:
        break;
    }
  }

  /** 每位球員目前在播的表現層特效數（測試用） */
  /** Test hook: plays one effect at a world point. */
  playTestEffect(name: EffectName, x: number, y: number, z: number): boolean {
    return this.fx.play(name, new THREE.Vector3(x, y, z));
  }

  /** 畫面上的汗珠數（給 e2e 讀） */
  get sweatDrops(): number {
    return this.sweat.count;
  }

  get effects(): { live: number; loaded: number; lite: boolean } {
    return { live: this.fx.liveCount, loaded: this.fx.loaded, lite: this.fx.lite };
  }

  /** Camera shake of `amount` metres fading out over `ms`; ignored while `reduceMotion` is on. */
  shake(amount: number, ms: number): void {
    this.shakeRig.reduceMotion = this.reduceMotion;
    this.shakeRig.kick(amount, ms);
  }

  private flash(x: number, y: number, z: number, color: number): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.12, 20),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    if (z < 0.1) mesh.rotation.set(0, 0, 0);
    else mesh.lookAt(this.camera.position);
    this.scene.add(mesh);
    this.flashes.push({ mesh, life: 0.3 });
  }

  private setBackLine(ballZ: number): void {
    const court = this.art.ready ? this.art.current?.backWall : this.court;
    const line = court?.getObjectByName('line:back-out');
    if (!(line instanceof THREE.Mesh)) return;
    const backMark = this.marks.some((m) => m.obj.userData.wall === 'back');
    (line.material as THREE.MeshBasicMaterial).opacity = backMark ? 1 : backLineOpacity(ballZ);
  }

  private mark(e: LineEvent): void {
    const g = lineMarker(e);
    const ring = g.getObjectByName('mark:spot');
    if (ring && e.type === 'out' && e.wall === 'ceiling') ring.lookAt(this.camera.position);
    this.scene.add(g);
    this.marks.push({ obj: g, life: MARK_LIFE });
  }

  private tickMarks(dt: number): void {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]!;
      m.life -= dt;
      const age = MARK_LIFE - m.life;
      const pulse = 0.65 + 0.35 * Math.cos(age * 14);
      const fade = Math.min(1, m.life / 0.4);
      m.obj.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.MeshBasicMaterial).opacity = Math.max(0, pulse * fade);
      });
      if (m.life <= 0) {
        this.scene.remove(m.obj);
        disposeTree(m.obj);
        this.marks.splice(i, 1);
      }
    }
  }

  private tickFlashes(dt: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!;
      f.life -= dt;
      const k = 1 - f.life / 0.3;
      f.mesh.scale.setScalar(1 + k * 3);
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - k));
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        disposeTree(f.mesh);
        this.flashes.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.guides.dispose();
    this.moveMarker.dispose();
    this.fx.dispose();
    this.sweat.dispose();
    if (this.court) disposeTree(this.court);
    this.renderer.dispose();
  }
}
