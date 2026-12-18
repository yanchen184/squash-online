import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { desiredZoom, fitZoom, fovFor, framePoints, kickEnvelope, KICKS, ZoomRig, zoomTuning } from '../../src/render/autoCamera';
import { playPose } from '../../src/render/camera';
import { CENTER_X, COURT_L, COURT_W, FRONT_OUT } from '../../src/sim/constants';

const PHONE = zoomTuning({ enabled: true, reduced: false, portrait: true });

/** 390×844 直式的比賽鏡頭（與 CourtScene.resize 相同的 FOV） */
function phoneCamera(): { cam: THREE.PerspectiveCamera; fov: number } {
  const aspect = 390 / 844;
  const fov = Math.min(82, 50 * (1.2 / aspect) ** 0.75);
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80);
  const pose = playPose(true, CENTER_X);
  cam.position.set(pose.position.x, pose.position.y, pose.position.z);
  cam.lookAt(pose.target.x, pose.target.y, pose.target.z);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return { cam, fov };
}

const scene = (me: { x: number; z: number }, them: { x: number; z: number }, ball: { x: number; y: number; z: number } | null) =>
  ({ me, them, ball, courtW: COURT_W, courtL: COURT_L, frontOut: FRONT_OUT });

function run(rig: ZoomRig, seconds: number, frame: number, tight = 2): number[] {
  const out: number[] = [];
  for (let i = 0; i < seconds * 60; i++) out.push(rig.update(1 / 60, frame, tight, PHONE));
  return out;
}

describe('auto camera framing', () => {
  const { cam, fov } = phoneCamera();
  const box = { bottom: -1 };
  /** 與 CourtScene.autoZoom 相同：構圖縮放夾在所有點看得到之內 */
  const fit = (s: ReturnType<typeof scene>): number => Math.min(desiredZoom(s, PHONE), fitZoom(cam, fov, framePoints(s), box, PHONE.min, PHONE.max));

  it('zooms in when both players are in the front court and out when one is at the back', () => {
    const front = fit(scene({ x: 3.6, z: 4 }, { x: 2.6, z: 3.6 }, { x: 3, y: 1, z: 3 }));
    const back = fit(scene({ x: 3.6, z: 9.2 }, { x: 2.6, z: 4 }, { x: 3, y: 1, z: 6 }));
    expect(front).toBeGreaterThan(1.2);
    expect(back).toBeLessThan(front - 0.15);
  });

  it('zooms out to follow a high lob', () => {
    const low = fit(scene({ x: 3.2, z: 6 }, { x: 3.2, z: 5 }, { x: 3.2, y: 1.2, z: 5 }));
    const high = fit(scene({ x: 3.2, z: 6 }, { x: 3.2, z: 5 }, { x: 3.2, y: 5.4, z: 8.4 }));
    expect(high).toBeLessThan(1);
    expect(high).toBeLessThan(low - 0.15);
  });

  it('keeps the whole front wall and the floor around the player inside the frame', () => {
    const s = scene({ x: 3.6, z: 4 }, { x: 2.6, z: 3.6 }, { x: 3, y: 1, z: 3 });
    const pts = framePoints(s);
    const z = fit(s);
    const c = cam.clone();
    c.fov = fovFor(fov, z);
    c.updateProjectionMatrix();
    for (const p of pts) {
      const v = new THREE.Vector3(p.x, p.y, p.z).project(c);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(v.y)).toBeLessThanOrEqual(1);
    }
  });
});

describe('zoom rig', () => {
  it('moves smoothly toward the framing zoom without overshoot or jumps', () => {
    const rig = new ZoomRig();
    const zs = run(rig, 3, 1.2);
    for (let i = 1; i < zs.length; i++) {
      expect(zs[i]!).toBeGreaterThanOrEqual(zs[i - 1]! - 1e-9);
      expect(Math.log(zs[i]!) - Math.log(zs[i - 1]!)).toBeLessThanOrEqual(PHONE.rate / 60 + 1e-9);
    }
    expect(zs.at(-1)!).toBeGreaterThan(1.18);
    expect(zs.at(-1)!).toBeLessThanOrEqual(1.2 + 1e-9);
  });

  it('stays within the zoom range', () => {
    const rig = new ZoomRig();
    expect(Math.max(...run(rig, 4, 3))).toBeLessThanOrEqual(PHONE.max + 1e-9);
    expect(Math.min(...run(rig, 6, 0.2))).toBeGreaterThanOrEqual(PHONE.min - 1e-9);
  });

  it('a kill punches in harder than a normal hit, then returns within about half a second', () => {
    const peak = (kind: 'hit' | 'kill'): { max: number; end: number } => {
      const rig = new ZoomRig();
      rig.kick(kind);
      const zs = run(rig, 0.7, 1);
      return { max: Math.max(...zs), end: zs.at(-1)! };
    };
    const hit = peak('hit');
    const kill = peak('kill');
    expect(kill.max).toBeGreaterThan(hit.max);
    expect(kill.max).toBeCloseTo(1 + KICKS.kill.amp, 2);
    expect(kill.end).toBeCloseTo(1, 6);
    expect(KICKS.kill.dur).toBeGreaterThanOrEqual(0.3);
    expect(KICKS.kill.dur).toBeLessThanOrEqual(0.6);
  });

  it('never punches past what keeps every point on screen', () => {
    const rig = new ZoomRig();
    rig.kick('kill');
    expect(Math.max(...run(rig, 0.6, 1, 1.03))).toBeLessThanOrEqual(1.03 + 1e-9);
  });

  it('the envelope is continuous and zero at both ends', () => {
    expect(kickEnvelope(0)).toBe(0);
    expect(kickEnvelope(1)).toBe(0);
    expect(kickEnvelope(0.25)).toBeCloseTo(1, 6);
    for (let u = 0; u < 1; u += 0.01) expect(Math.abs(kickEnvelope(u + 0.01) - kickEnvelope(u))).toBeLessThan(0.07);
  });
});

describe('zoom tuning', () => {
  it('off means a fixed camera', () => {
    const rig = new ZoomRig();
    const off = zoomTuning({ enabled: false, reduced: false, portrait: true });
    rig.kick('kill');
    for (let i = 0; i < 60; i++) expect(rig.update(1 / 60, 1.3, 2, off)).toBe(1);
  });

  it('reduced motion and desktop both swing less than the phone default', () => {
    const reduced = zoomTuning({ enabled: true, reduced: true, portrait: true });
    const desk = zoomTuning({ enabled: true, reduced: false, portrait: false });
    for (const t of [reduced, desk]) {
      expect(t.pan).toBeLessThan(PHONE.pan);
      expect(t.max).toBeLessThan(PHONE.max);
      expect(t.min).toBeGreaterThan(PHONE.min);
      expect(t.punch).toBeLessThan(PHONE.punch);
    }
  });
});
