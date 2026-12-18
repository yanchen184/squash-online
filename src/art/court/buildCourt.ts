import * as THREE from 'three';
import { COURT_ASSETS, type LoadedImage } from '../assets';
import { Crowd, STAND, standRow } from './crowd';
import { COURT } from './dimensions';
import { BallTrail, CameraShake, type FxAtlas, Particles, WallMarks } from './fx';
import { Photographers } from './photographers';
import { COURT_THEMES, type CourtTheme, type CourtThemeId } from './themes';
import { loadTexture } from './textures';

export interface CourtScene {
  theme: CourtTheme;
  group: THREE.Group;
  crowd: Crowd;
  wallMarks: WallMarks;
  particles: Particles;
  trail: BallTrail;
  shake: CameraShake;
  /** 後牆玻璃、上緣框、兩側立柱與後牆出界線（line:back-out） */
  backWall: THREE.Group;
  /** 本球場載入的圖檔（尺寸、位元組、載入毫秒） */
  images: LoadedImage[];
  update(time: number, dt: number): void;
  /** 依球的位置找最近的牆面，回傳該點與朝內法線；不在牆附近回傳 null */
  wallHit(position: THREE.Vector3): { point: THREE.Vector3; normal: THREE.Vector3 } | null;
}

const W = COURT.WIDTH;
const L = COURT.LENGTH;
const HALF = W / 2;
const WALL_HEIGHT = 5.64;
const BACK_HEIGHT = 2.6;

function flatMaterial(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
}

/** 在 group 內畫一條細長矩形（線條），a→b 兩端點，貼著 normal 方向的面 */
function stripe(group: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, normal: THREE.Vector3, width: number, material: THREE.Material): THREE.Mesh {
  const dir = b.clone().sub(a);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, width), material);
  const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(normal, 0.004);
  mesh.position.copy(mid);
  const xAxis = dir.normalize();
  const zAxis = normal.clone().normalize();
  const yAxis = zAxis.clone().cross(xAxis).normalize();
  mesh.setRotationFromMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
  group.add(mesh);
  return mesh;
}

function addLines(group: THREE.Group, backWall: THREE.Group, theme: CourtTheme): void {
  const line = flatMaterial(theme.lineColor);
  const lw = COURT.LINE_WIDTH;
  const up = new THREE.Vector3(0, 1, 0);
  const fromFront = new THREE.Vector3(0, 0, 1);
  // 地板：短線、中線、兩個發球格
  stripe(group, new THREE.Vector3(-HALF, 0, COURT.SHORT_LINE), new THREE.Vector3(HALF, 0, COURT.SHORT_LINE), up, lw, line);
  stripe(group, new THREE.Vector3(0, 0, COURT.SHORT_LINE), new THREE.Vector3(0, 0, L), up, lw, line);
  for (const side of [-1, 1]) {
    const inner = side * (HALF - COURT.SERVICE_BOX);
    const zBox = COURT.SHORT_LINE + COURT.SERVICE_BOX;
    stripe(group, new THREE.Vector3(inner, 0, COURT.SHORT_LINE), new THREE.Vector3(inner, 0, zBox), up, lw, line);
    stripe(group, new THREE.Vector3(inner, 0, zBox), new THREE.Vector3(side * HALF, 0, zBox), up, lw, line);
  }
  // 前牆：出界線、發球線、tin
  stripe(group, new THREE.Vector3(-HALF, COURT.FRONT_OUT, 0), new THREE.Vector3(HALF, COURT.FRONT_OUT, 0), fromFront, lw, line);
  stripe(group, new THREE.Vector3(-HALF, COURT.SERVICE_LINE, 0), new THREE.Vector3(HALF, COURT.SERVICE_LINE, 0), fromFront, lw, line);
  const tin = new THREE.Mesh(new THREE.PlaneGeometry(W, COURT.TIN), new THREE.MeshStandardMaterial({ color: theme.tinColor, roughness: 0.5 }));
  tin.position.set(0, COURT.TIN / 2, 0.006);
  group.add(tin);
  stripe(group, new THREE.Vector3(-HALF, COURT.TIN, 0), new THREE.Vector3(HALF, COURT.TIN, 0), fromFront, lw, line);
  // 側牆：斜出界線；後牆：出界線
  for (const side of [-1, 1]) {
    const normal = new THREE.Vector3(-side, 0, 0);
    stripe(group, new THREE.Vector3(side * HALF, COURT.FRONT_OUT, 0), new THREE.Vector3(side * HALF, COURT.BACK_OUT, L), normal, lw, line);
  }
  const backLine = new THREE.MeshBasicMaterial({ color: theme.lineColor, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const back = stripe(backWall, new THREE.Vector3(-HALF, COURT.BACK_OUT, L), new THREE.Vector3(HALF, COURT.BACK_OUT, L), new THREE.Vector3(0, 0, -1), lw, backLine);
  back.name = 'line:back-out';
  back.renderOrder = 3;
}

function glassMaterial(theme: CourtTheme): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: theme.glassTint,
    transparent: true,
    opacity: theme.glassOpacity,
    roughness: 0.05,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

function addWalls(group: THREE.Group, backWall: THREE.Group, theme: CourtTheme, wallTexture: THREE.Texture | null): void {
  const solid = new THREE.MeshStandardMaterial({ color: theme.wallTint, map: wallTexture, roughness: 0.85 });
  const glass = glassMaterial(theme);
  const frame = new THREE.MeshStandardMaterial({ color: 0x1b2238, roughness: 0.4, metalness: 0.6 });
  const walls: { key: keyof CourtTheme['glassWalls']; w: number; h: number; pos: THREE.Vector3; rotY: number }[] = [
    { key: 'front', w: W, h: WALL_HEIGHT, pos: new THREE.Vector3(0, WALL_HEIGHT / 2, 0), rotY: 0 },
    { key: 'left', w: L, h: WALL_HEIGHT, pos: new THREE.Vector3(-HALF, WALL_HEIGHT / 2, L / 2), rotY: Math.PI / 2 },
    { key: 'right', w: L, h: WALL_HEIGHT, pos: new THREE.Vector3(HALF, WALL_HEIGHT / 2, L / 2), rotY: -Math.PI / 2 },
    { key: 'back', w: W, h: BACK_HEIGHT, pos: new THREE.Vector3(0, BACK_HEIGHT / 2, L), rotY: Math.PI },
  ];
  for (const wall of walls) {
    const parent = wall.key === 'back' ? backWall : group;
    const isGlass = theme.glassWalls[wall.key];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wall.w, wall.h), isGlass ? glass : solid);
    mesh.position.copy(wall.pos);
    mesh.rotation.y = wall.rotY;
    mesh.renderOrder = isGlass ? 2 : 0;
    parent.add(mesh);
    if (isGlass) {
      // 玻璃上緣金屬框
      const rail = new THREE.Mesh(new THREE.BoxGeometry(wall.w, 0.05, 0.05), frame);
      rail.position.copy(wall.pos).setY(wall.h);
      rail.rotation.y = wall.rotY;
      parent.add(rail);
      addGlints(mesh);
    }
    if (wall.key === 'back') addBackPosts(backWall, wall.h, frame);
  }
}

/** 玻璃面上幾道斜向淡反光，只放在上半部 */
function addGlints(glass: THREE.Mesh): void {
  const params = (glass.geometry as THREE.PlaneGeometry).parameters;
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.04,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  [
    { u: -0.3, width: 0.1 },
    { u: -0.22, width: 0.03 },
    { u: 0.28, width: 0.07 },
  ].forEach(({ u, width }) => {
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(width, params.height * 0.45), material);
    glint.name = 'glass-glint';
    glint.position.set(u * params.width, params.height * 0.22, 0.003);
    glint.rotation.z = 0.5;
    glint.renderOrder = 3;
    glass.add(glint);
  });
}

/** 後牆後方的階梯看台：每排一階，兩側擋板 */
function addStands(group: THREE.Group, theme: CourtTheme): void {
  const step = new THREE.MeshStandardMaterial({ color: theme.standColor, roughness: 0.9 });
  const edge = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.standColor).multiplyScalar(0.6), roughness: 0.9 });
  const width = W + STAND.OVERHANG * 2;
  for (let row = 0; row < theme.standRows; row += 1) {
    const { z, y } = standRow(row);
    const block = new THREE.Mesh(new THREE.BoxGeometry(width, y, STAND.DEPTH), row % 2 ? edge : step);
    block.name = 'stand-step';
    block.position.set(0, y / 2, z);
    group.add(block);
  }
  const depth = theme.standRows * STAND.DEPTH;
  const height = standRow(theme.standRows - 1).y + 0.4;
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.12, height, depth), edge);
    cheek.position.set(side * (width / 2 + 0.06), height / 2, L + STAND.FIRST_GAP - STAND.DEPTH / 2 + depth / 2);
    group.add(cheek);
  }
}

/** 後牆兩側立柱，與上緣框一起標出後牆玻璃的範圍 */
function addBackPosts(backWall: THREE.Group, height: number, frame: THREE.Material): void {
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, height, 0.05), frame);
    post.name = 'back-post';
    post.position.set(side * HALF, height / 2, L);
    backWall.add(post);
  }
}

async function addBackdrop(group: THREE.Group, theme: CourtTheme): Promise<LoadedImage> {
  const { texture, image } = await loadTexture(theme.backdrop);
  const material = new THREE.MeshBasicMaterial({ map: texture, fog: false, side: THREE.DoubleSide });
  const placements: { w: number; pos: THREE.Vector3; rotY: number }[] = [
    { w: 30, pos: new THREE.Vector3(0, 6, -6), rotY: 0 },
    { w: 26, pos: new THREE.Vector3(-HALF - 6.5, 6, L / 2), rotY: Math.PI / 2 },
    { w: 26, pos: new THREE.Vector3(HALF + 6.5, 6, L / 2), rotY: -Math.PI / 2 },
    { w: 30, pos: new THREE.Vector3(0, 6, L + 8), rotY: Math.PI },
  ];
  for (const p of placements) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.w / 1.5), material);
    mesh.name = 'backdrop';
    mesh.position.copy(p.pos);
    mesh.rotation.y = p.rotY;
    group.add(mesh);
  }
  return image;
}

interface Flicker {
  light: THREE.PointLight;
  bulb: THREE.MeshBasicMaterial;
  base: number;
  seed: number;
}

/** 吊燈：偶爾閃爍；回傳每幀更新函式 */
function addPendantLamps(group: THREE.Group): (time: number) => void {
  const lamps: Flicker[] = [];
  const shade = new THREE.MeshStandardMaterial({ color: 0x1b2238, roughness: 0.5, metalness: 0.4 });
  [2.2, 5.2, 8.2].forEach((z, i) => {
    const bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.3, 20, 1, true), shade);
    cone.position.set(0, 6.6, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 8), bulbMaterial);
    bulb.position.set(0, 6.45, z);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.4), shade);
    cord.position.set(0, 7.4, z);
    const light = new THREE.PointLight(0xffd59a, 6, 14, 1.6);
    light.position.set(0, 6.3, z);
    group.add(cone, bulb, cord, light);
    lamps.push({ light, bulb: bulbMaterial, base: 6, seed: i * 17.3 });
  });
  return (time) => {
    for (const lamp of lamps) {
      // 每盞燈約每 7 秒有一段 0.3 秒的不規則閃爍
      const cycle = (time + lamp.seed) % 7;
      const flicker = cycle < 0.3 ? 0.35 + 0.65 * Math.abs(Math.sin(time * 90 + lamp.seed)) : 1;
      const hum = 0.96 + 0.04 * Math.sin(time * 12 + lamp.seed);
      lamp.light.intensity = lamp.base * flicker * hum;
      lamp.bulb.color.setScalar(0.55 + 0.45 * flicker).multiply(new THREE.Color(0xffe2a8));
    }
  };
}

/** 展示場掃光：半透明光束在場地上方來回掃動 */
function addBeams(group: THREE.Group): (time: number) => void {
  const beams: { pivot: THREE.Object3D; material: THREE.MeshBasicMaterial; phase: number; spot: THREE.SpotLight }[] = [];
  const colors = [0x7b4dff, 0x19b5a5, 0xffd400, 0x7b4dff];
  colors.forEach((color, i) => {
    const pivot = new THREE.Object3D();
    const x = (i % 2 ? 1 : -1) * (HALF + 1.5);
    pivot.position.set(x, 8.5, i < 2 ? 1.5 : L - 1);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2, 10, 24, 1, true), material);
    cone.position.y = -5;
    pivot.add(cone);
    const spot = new THREE.SpotLight(color, 18, 18, 0.22, 0.6, 1.2);
    spot.position.copy(pivot.position);
    group.add(pivot, spot, spot.target);
    beams.push({ pivot, material, phase: i * 1.7, spot });
  });
  return (time) => {
    for (const beam of beams) {
      const swing = Math.sin(time * 0.6 + beam.phase);
      beam.pivot.rotation.z = (beam.pivot.position.x > 0 ? 1 : -1) * (0.35 + 0.25 * swing);
      beam.pivot.rotation.x = 0.3 * Math.sin(time * 0.43 + beam.phase);
      const tip = new THREE.Vector3(0, -10, 0).applyEuler(beam.pivot.rotation).add(beam.pivot.position);
      beam.spot.target.position.copy(tip.setY(0));
      beam.material.opacity = 0.08 + 0.05 * (0.5 + 0.5 * Math.sin(time * 2.1 + beam.phase));
    }
  };
}

async function loadFxAtlas(): Promise<{ atlas: FxAtlas; image: LoadedImage }> {
  const { texture, image } = await loadTexture(COURT_ASSETS.fx.file);
  return { atlas: { sheet: COURT_ASSETS.fx, texture }, image };
}

export async function buildCourt(themeId: CourtThemeId): Promise<CourtScene> {
  const theme = COURT_THEMES[themeId];
  const group = new THREE.Group();
  const images: LoadedImage[] = [];

  const [floor, wall, fx, crowdSheets] = await Promise.all([
    loadTexture(theme.floorTexture, [2, 3]),
    theme.wallTexture ? loadTexture(theme.wallTexture, [2, 1]) : Promise.resolve(null),
    loadFxAtlas(),
    Promise.all(COURT_ASSETS.crowd.map(async (sheet) => ({ sheet, ...(await loadTexture(sheet.file)) }))),
  ]);
  images.push(floor.image, fx.image, ...crowdSheets.map((c) => c.image));
  if (wall) images.push(wall.image);
  images.push(await addBackdrop(group, theme));

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ map: floor.texture, roughness: 0.55 }));
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, L / 2);
  group.add(floorMesh);
  // 球場外圍地面
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: theme.background, roughness: 1 }));
  apron.name = 'apron';
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.01, L / 2);
  group.add(apron);

  const backWall = new THREE.Group();
  group.add(backWall);
  addWalls(group, backWall, theme, wall?.texture ?? null);
  addLines(group, backWall, theme);

  group.add(new THREE.AmbientLight(0xffffff, theme.ambient));
  group.add(new THREE.HemisphereLight(0xfff4e0, theme.background, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, theme.keyLight);
  key.position.set(2, 9, L + 4);
  key.target.position.set(0, 0, L / 2);
  group.add(key, key.target);

  const animators: ((time: number) => void)[] = [];
  if (theme.pendantLamps) animators.push(addPendantLamps(group));
  if (theme.beams) animators.push(addBeams(group));

  addStands(group, theme);
  const crowd = new Crowd(
    crowdSheets.map((c) => ({ sheet: c.sheet, texture: c.texture })),
    theme.standRows,
  );
  const photographers = new Photographers();
  const wallMarks = new WallMarks(fx.atlas);
  const particles = new Particles(fx.atlas);
  const trail = new BallTrail(fx.atlas);
  const shake = new CameraShake();
  group.add(crowd.group, photographers.group, wallMarks.group, particles.group, trail.group);

  return {
    theme,
    group,
    crowd,
    wallMarks,
    particles,
    trail,
    shake,
    backWall,
    images,
    update(time, dt) {
      animators.forEach((animate) => animate(time));
      crowd.update(time, dt);
      photographers.update(time, crowd.excitementLevel);
      wallMarks.update(dt);
      particles.update(dt);
    },
    wallHit(position) {
      const margin = 0.12;
      const candidates: { d: number; point: THREE.Vector3; normal: THREE.Vector3 }[] = [
        { d: position.z, point: new THREE.Vector3(position.x, position.y, 0), normal: new THREE.Vector3(0, 0, 1) },
        { d: position.x + HALF, point: new THREE.Vector3(-HALF, position.y, position.z), normal: new THREE.Vector3(1, 0, 0) },
        { d: HALF - position.x, point: new THREE.Vector3(HALF, position.y, position.z), normal: new THREE.Vector3(-1, 0, 0) },
        { d: L - position.z, point: new THREE.Vector3(position.x, position.y, L), normal: new THREE.Vector3(0, 0, -1) },
      ];
      const best = candidates.sort((a, b) => a.d - b.d)[0];
      return best.d <= margin ? { point: best.point, normal: best.normal } : null;
    },
  };
}
