import * as THREE from 'three';
import { BACK_OUT, BOX, CENTER_X, COURT_L, COURT_W, FRONT_OUT, LINE_W, SERVICE_LINE, SHORT_LINE, TIN } from '../sim/constants';
import type { Palette } from './palettes';

const WALL_H = 5.6;
/** Height of the back glass wall. */
export const GLASS_H = 2.8;
const FRAME_W = 0.035;
/** Opacity of the back-wall out line while the ball is far from the back wall. */
export const BACK_LINE_DIM = 0.3;

/** Back-wall out line opacity for a ball at depth `z`: dim mid-court, full within 1 m of the back wall. */
export function backLineOpacity(z: number): number {
  const t = Math.min(1, Math.max(0, (z - (COURT_L - 3)) / 2));
  return BACK_LINE_DIM + (1 - BACK_LINE_DIM) * t;
}

function mat(color: number, opts: Partial<THREE.MeshLambertMaterialParameters> = {}): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, ...opts });
}

function floorLine(group: THREE.Group, color: number, x0: number, z0: number, x1: number, z1: number): void {
  const w = Math.max(LINE_W, Math.abs(x1 - x0));
  const d = Math.max(LINE_W, Math.abs(z1 - z0));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
  group.add(m);
}

/** A horizontal line across the front (z = 0) or back (z = COURT_L) wall whose lower edge is at `bottom`. */
function wallLine(group: THREE.Group, name: string, color: number, bottom: number, z: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, LINE_W), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  m.name = name;
  m.renderOrder = 3;
  m.position.set(CENTER_X, bottom + LINE_W / 2, z === 0 ? 0.006 : z - 0.006);
  group.add(m);
}

/** Side wall out line at x: its lower edge runs from FRONT_OUT at the front wall to BACK_OUT at the back wall. */
function sideOutLine(group: THREE.Group, name: string, color: number, x: number): void {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    x, FRONT_OUT, 0,
    x, BACK_OUT, COURT_L,
    x, BACK_OUT + LINE_W, COURT_L,
    x, FRONT_OUT + LINE_W, 0,
  ], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  m.name = name;
  m.renderOrder = 3;
  m.position.x = x === 0 ? 0.006 : -0.006;
  group.add(m);
}

/** Static court geometry for one palette. */
export function buildCourt(p: Palette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'court';

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat(p.sky));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(CENTER_X, -0.02, COURT_L / 2);
  g.add(ground);

  const planks = 10;
  for (let i = 0; i < planks; i++) {
    const w = COURT_W / planks;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, COURT_L), mat(i % 2 ? p.floorAlt : p.floor));
    m.rotation.x = -Math.PI / 2;
    m.position.set(w * (i + 0.5), 0, COURT_L / 2);
    g.add(m);
  }

  floorLine(g, p.line, 0, SHORT_LINE, COURT_W, SHORT_LINE);
  floorLine(g, p.line, CENTER_X, SHORT_LINE, CENTER_X, COURT_L);
  floorLine(g, p.line, BOX, SHORT_LINE, BOX, SHORT_LINE + BOX);
  floorLine(g, p.line, COURT_W - BOX, SHORT_LINE, COURT_W - BOX, SHORT_LINE + BOX);
  floorLine(g, p.line, 0, SHORT_LINE + BOX, BOX, SHORT_LINE + BOX);
  floorLine(g, p.line, COURT_W - BOX, SHORT_LINE + BOX, COURT_W, SHORT_LINE + BOX);

  const front = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, WALL_H), mat(p.frontWall));
  front.position.set(CENTER_X, WALL_H / 2, 0);
  g.add(front);
  const tin = new THREE.Mesh(new THREE.BoxGeometry(COURT_W, TIN, 0.08), mat(p.tin));
  tin.position.set(CENTER_X, TIN / 2, 0.04);
  g.add(tin);
  const tinTop = new THREE.Mesh(new THREE.BoxGeometry(COURT_W, LINE_W, 0.1), new THREE.MeshBasicMaterial({ color: p.line }));
  tinTop.name = 'line:tin';
  tinTop.position.set(CENTER_X, TIN - LINE_W / 2, 0.05);
  g.add(tinTop);
  wallLine(g, 'line:service', p.line, SERVICE_LINE - LINE_W, 0);
  wallLine(g, 'line:front-out', p.line, FRONT_OUT, 0);

  const sideMat = mat(p.sideWall, { transparent: p.sideOpacity < 1, opacity: p.sideOpacity, side: THREE.DoubleSide, depthWrite: p.sideOpacity >= 1 });
  for (const [x, facing] of [[0, 1], [COURT_W, -1]] as const) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(COURT_L, WALL_H), sideMat);
    wall.rotation.y = facing * Math.PI / 2;
    wall.position.set(x, WALL_H / 2, COURT_L / 2);
    wall.renderOrder = 1;
    g.add(wall);
    sideOutLine(g, facing === 1 ? 'line:left-out' : 'line:right-out', p.line, x);
  }

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_W, GLASS_H),
    new THREE.MeshLambertMaterial({ color: p.backGlass, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
  );
  glass.name = 'back-glass';
  glass.position.set(CENTER_X, GLASS_H / 2, COURT_L);
  glass.renderOrder = 2;
  g.add(glass);
  const frameMat = new THREE.MeshBasicMaterial({ color: p.glassFrame });
  for (const x of [FRAME_W / 2, COURT_W - FRAME_W / 2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(FRAME_W, GLASS_H, FRAME_W), frameMat);
    post.name = 'glass-frame';
    post.position.set(x, GLASS_H / 2, COURT_L);
    g.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(COURT_W, FRAME_W, FRAME_W), frameMat);
  rail.name = 'glass-frame';
  rail.position.set(CENTER_X, GLASS_H - FRAME_W / 2, COURT_L);
  g.add(rail);
  wallLine(g, 'line:back-out', p.line, BACK_OUT, COURT_L);
  const backLine = g.getObjectByName('line:back-out') as THREE.Mesh;
  const backMat = backLine.material as THREE.MeshBasicMaterial;
  backMat.transparent = true;
  backMat.opacity = BACK_LINE_DIM;
  backMat.depthWrite = false;

  return g;
}

export function disposeTree(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const m = o.material as THREE.Material | THREE.Material[];
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m.dispose();
    }
  });
}
