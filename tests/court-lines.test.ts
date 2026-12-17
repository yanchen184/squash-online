import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BACK_OUT, BALL_RADIUS, COURT_L, COURT_W, FRONT_OUT, LINE_W, SERVICE_LINE, SHORT_LINE, TIN } from '../src/sim/constants';
import { aboveServiceLine, outHeight, sideOutHeight, wallCall } from '../src/sim/court';
import { createMatch, step } from '../src/sim/match';
import { LINE_TARGETS, stageLineTest } from '../src/game/linetest';
import { BACK_LINE_DIM, GLASS_H, backLineOpacity, buildCourt } from '../src/render/court';
import { lineMarker } from '../src/render/scene';
import { PALETTES } from '../src/render/palettes';
import type { MatchState, SimEvent } from '../src/sim/types';

const EPS = 1e-6;
const SLOPE = (FRONT_OUT - BACK_OUT) / COURT_L;
/** Ball-centre height at which a ball on a side wall touches the sloping line. */
const sideTouch = (z: number): number => sideOutHeight(z) - BALL_RADIUS * Math.hypot(1, SLOPE);

describe('court dimensions', () => {
  it('match the international singles court', () => {
    expect([COURT_W, COURT_L, FRONT_OUT, BACK_OUT, SERVICE_LINE, TIN, SHORT_LINE]).toEqual([6.4, 9.75, 4.57, 2.13, 1.78, 0.48, 5.44]);
  });

  it('side out line runs straight from 4.57 m at the front wall to 2.13 m at the back wall', () => {
    expect(sideOutHeight(0)).toBeCloseTo(4.57, 9);
    expect(sideOutHeight(COURT_L)).toBeCloseTo(2.13, 9);
    expect(sideOutHeight(COURT_L / 2)).toBeCloseTo(3.35, 9);
    expect(sideOutHeight(COURT_L / 4)).toBeCloseTo(3.96, 9);
  });
});

describe('wall line calls (touching a line counts)', () => {
  it('front wall: out when the top of the ball reaches 4.57 m', () => {
    expect(wallCall('front', FRONT_OUT - BALL_RADIUS)).toBe('out');
    expect(wallCall('front', FRONT_OUT - BALL_RADIUS - 0.001)).toBeNull();
  });

  it('tin: down when the bottom of the ball reaches 0.48 m', () => {
    expect(wallCall('front', TIN + BALL_RADIUS)).toBe('tin');
    expect(wallCall('front', TIN + BALL_RADIUS + 0.001)).toBeNull();
    expect(wallCall('front', 0.2)).toBe('tin');
  });

  it('back wall: out when the top of the ball reaches 2.13 m', () => {
    expect(wallCall('back', BACK_OUT - BALL_RADIUS)).toBe('out');
    expect(wallCall('back', BACK_OUT - BALL_RADIUS - 0.001)).toBeNull();
  });

  it('side walls: boundary follows the slope at the front end, middle and back end', () => {
    for (const wall of ['left', 'right'] as const) {
      for (const z of [0, COURT_L / 4, COURT_L / 2, (3 * COURT_L) / 4, COURT_L]) {
        expect(wallCall(wall, sideTouch(z) + EPS, z)).toBe('out');
        expect(wallCall(wall, sideTouch(z) - 0.001, z)).toBeNull();
      }
    }
  });

  it('side walls: a ball at 3.5 m is in near the front wall and out near the back wall', () => {
    expect(wallCall('left', 3.5, 1)).toBeNull();
    expect(wallCall('left', 3.5, 8)).toBe('out');
    expect(wallCall('right', 3.5, 1)).toBeNull();
    expect(wallCall('right', 3.5, 8)).toBe('out');
  });

  it('a serve touching the service line is a fault', () => {
    expect(aboveServiceLine(SERVICE_LINE + BALL_RADIUS)).toBe(false);
    expect(aboveServiceLine(SERVICE_LINE + BALL_RADIUS + 0.001)).toBe(true);
  });
});

function worldBox(court: THREE.Group, name: string): THREE.Box3 {
  const m = court.getObjectByName(name);
  expect(m, name).toBeDefined();
  court.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(m!);
}

/** Lowest world y of the mesh's vertices near distance z from the front wall. */
function lowerEdgeAt(court: THREE.Group, name: string, z: number): number {
  const m = court.getObjectByName(name) as THREE.Mesh;
  court.updateMatrixWorld(true);
  const pos = m.geometry.getAttribute('position');
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const at = pts.filter((p) => Math.abs(p.z - z) < 1e-4);
  return Math.min(...at.map((p) => p.y));
}

describe('drawn lines match the line calls', () => {
  const court = buildCourt(PALETTES[0]!);

  it('front and back out lines have their lower edge on the out height', () => {
    const front = worldBox(court, 'line:front-out');
    expect(front.min.y).toBeCloseTo(FRONT_OUT, 6);
    expect(front.max.y).toBeCloseTo(FRONT_OUT + LINE_W, 6);
    const back = worldBox(court, 'line:back-out');
    expect(back.min.y).toBeCloseTo(BACK_OUT, 6);
    expect(back.min.z).toBeGreaterThan(COURT_L - 0.05);
  });

  it('back glass is framed at both corners up to the glass top, above the back out line', () => {
    const glass = worldBox(court, 'back-glass');
    expect(glass.min.y).toBeCloseTo(0, 6);
    expect(glass.max.y).toBeCloseTo(GLASS_H, 6);
    expect(GLASS_H).toBeGreaterThan(BACK_OUT + LINE_W);
    const frame = new THREE.Box3();
    court.traverse((o) => { if (o.name === 'glass-frame') frame.union(new THREE.Box3().setFromObject(o)); });
    expect(frame.min.x).toBeLessThan(0.01);
    expect(frame.max.x).toBeGreaterThan(COURT_W - 0.01);
    expect(frame.min.y).toBeCloseTo(0, 6);
    expect(frame.max.y).toBeCloseTo(GLASS_H, 6);
  });

  it('back out line is dim mid-court and full within 1 m of the back wall', () => {
    const mat = (court.getObjectByName('line:back-out') as THREE.Mesh).material as THREE.MeshBasicMaterial;
    expect(mat.opacity).toBeCloseTo(BACK_LINE_DIM, 6);
    expect(backLineOpacity(SHORT_LINE)).toBeCloseTo(BACK_LINE_DIM, 6);
    expect(backLineOpacity(COURT_L - 1)).toBeCloseTo(1, 6);
    expect(backLineOpacity(COURT_L - 2)).toBeGreaterThan(BACK_LINE_DIM);
    expect(backLineOpacity(COURT_L - 2)).toBeLessThan(1);
  });

  it('tin line top edge is the top of the tin, service line top edge is 1.78 m', () => {
    expect(worldBox(court, 'line:tin').max.y).toBeCloseTo(TIN, 6);
    expect(worldBox(court, 'line:service').max.y).toBeCloseTo(SERVICE_LINE, 6);
  });

  it('side out lines are high at the front wall and low at the back wall, on their own wall', () => {
    for (const [name, x] of [['line:left-out', 0], ['line:right-out', COURT_W]] as const) {
      expect(lowerEdgeAt(court, name, 0)).toBeCloseTo(FRONT_OUT, 6);
      expect(lowerEdgeAt(court, name, COURT_L)).toBeCloseTo(BACK_OUT, 6);
      const box = worldBox(court, name);
      expect(Math.abs(box.min.x - x)).toBeLessThan(0.01);
      expect(Math.abs(box.max.x - x)).toBeLessThan(0.01);
    }
  });

  it('the out marker highlights the touched line where the ball touched it', () => {
    const z = 6;
    const e: SimEvent = { type: 'out', wall: 'left', side: 0, x: 0, y: sideTouch(z), z };
    const g = lineMarker(e);
    g.updateMatrixWorld(true);
    const bar = g.getObjectByName('mark:line')!;
    const box = new THREE.Box3().setFromObject(bar);
    expect(box.max.x).toBeLessThan(0.05);
    // The bar follows the slope: higher toward the front wall.
    const front = new THREE.Vector3(0.55, 0, 0).applyMatrix4(bar.matrixWorld);
    const back = new THREE.Vector3(-0.55, 0, 0).applyMatrix4(bar.matrixWorld);
    expect(front.z).toBeLessThan(back.z);
    expect(front.y).toBeGreaterThan(back.y);
    expect(bar.position.y).toBeCloseTo(outHeight('left', z) + LINE_W / 2, 6);
  });
});

function runUntil(s: MatchState, max = 300): { state: MatchState; events: SimEvent[] } {
  const events: SimEvent[] = [];
  let state = s;
  for (let i = 0; i < max; i++) {
    state = step(state, [0, 0]);
    events.push(...state.events);
    if (state.phase !== 'rally') break;
  }
  return { state, events };
}

describe('staged balls at the out lines', () => {
  const base = createMatch({ mode: 'match', bestOf: 3, seed: 7 });

  for (const target of LINE_TARGETS) {
    it(`${target}: the simulation calls what the line geometry says`, () => {
      const t = stageLineTest(base, target);
      const { events } = runUntil(t.state);
      const out = events.find((e) => e.type === 'out');
      if (target.endsWith('-miss')) {
        expect(t.expected).toBeNull();
        expect(out).toBeUndefined();
      } else {
        expect(t.expected).toBe('out');
        expect(out).toMatchObject({ type: 'out', wall: t.wall, side: 0 });
        expect(events.find((e) => e.type === 'rallyEnd')).toMatchObject({ reason: 'out', winner: 1 });
      }
    });
  }
});
