import * as THREE from 'three';
import { BOX, CENTER_X, COURT_L, COURT_W, FRONT_OUT, BACK_OUT, SERVICE_LINE, SHORT_LINE, TIN } from '../sim/constants';
import type { Palette } from './palettes';

const LINE_W = 0.05;
const WALL_H = 5.6;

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

function frontLine(group: THREE.Group, color: number, y: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, LINE_W * 1.4), new THREE.MeshBasicMaterial({ color }));
  m.position.set(CENTER_X, y, 0.006);
  group.add(m);
}

function sideOutLine(group: THREE.Group, color: number, x: number, facing: 1 | -1): void {
  const len = Math.hypot(COURT_L, FRONT_OUT - BACK_OUT);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, LINE_W * 1.4), new THREE.MeshBasicMaterial({ color }));
  m.position.set(x + facing * 0.006, (FRONT_OUT + BACK_OUT) / 2, COURT_L / 2);
  m.rotation.y = facing * Math.PI / 2;
  m.rotation.z = -facing * Math.atan2(FRONT_OUT - BACK_OUT, COURT_L);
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
  const tinTop = new THREE.Mesh(new THREE.BoxGeometry(COURT_W, LINE_W * 1.4, 0.1), new THREE.MeshBasicMaterial({ color: p.line }));
  tinTop.position.set(CENTER_X, TIN, 0.05);
  g.add(tinTop);
  frontLine(g, p.line, SERVICE_LINE);
  frontLine(g, p.line, FRONT_OUT);

  const sideMat = mat(p.sideWall, { transparent: p.sideOpacity < 1, opacity: p.sideOpacity, side: THREE.DoubleSide, depthWrite: p.sideOpacity >= 1 });
  for (const [x, facing] of [[0, 1], [COURT_W, -1]] as const) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(COURT_L, WALL_H), sideMat);
    wall.rotation.y = facing * Math.PI / 2;
    wall.position.set(x, WALL_H / 2, COURT_L / 2);
    wall.renderOrder = 1;
    g.add(wall);
    sideOutLine(g, p.line, x, facing);
  }

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_W, 2.8),
    new THREE.MeshLambertMaterial({ color: p.backGlass, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
  );
  glass.position.set(CENTER_X, 1.4, COURT_L);
  glass.renderOrder = 2;
  g.add(glass);
  const backOut = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, LINE_W * 1.4), new THREE.MeshBasicMaterial({ color: p.line }));
  backOut.position.set(CENTER_X, BACK_OUT, COURT_L - 0.006);
  backOut.rotation.y = Math.PI;
  g.add(backOut);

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
