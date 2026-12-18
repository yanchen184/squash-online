import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { snapToPixel } from '../../src/render/pixelSnap';

function screenOf(p: THREE.Vector3, camera: THREE.Camera, w: number, h: number): [number, number] {
  const v = p.clone().project(camera);
  return [(v.x * 0.5 + 0.5) * w, (v.y * 0.5 + 0.5) * h];
}

describe('像素對齊', () => {
  const camera = new THREE.PerspectiveCamera(50, 390 / 844, 0.1, 80);
  camera.position.set(0.3, 2.2, 6);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();

  it('投影後落在整數像素，且只移動不到一個像素', () => {
    for (const x of [0, 0.0137, 0.41, -1.23]) {
      const obj = new THREE.Object3D();
      obj.position.set(x, 0.2, 1.7 + x);
      obj.updateMatrixWorld();
      const before = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
      snapToPixel(obj, camera, 1170, 2532);
      const after = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
      const [sx, sy] = screenOf(after, camera, 1170, 2532);
      const [bx, by] = screenOf(before, camera, 1170, 2532);
      expect(Math.abs(sx - Math.round(sx))).toBeLessThan(1e-3);
      expect(Math.abs(sy - Math.round(sy))).toBeLessThan(1e-3);
      expect(Math.hypot(sx - bx, sy - by)).toBeLessThanOrEqual(Math.SQRT1_2 + 1e-6);
    }
  });

  it('重複呼叫結果不變', () => {
    const obj = new THREE.Object3D();
    obj.position.set(0.123, 0.4, 2.3);
    obj.updateMatrixWorld();
    snapToPixel(obj, camera, 1170, 2532);
    const once = obj.matrixWorld.clone();
    snapToPixel(obj, camera, 1170, 2532);
    once.elements.forEach((v, i) => expect(obj.matrixWorld.elements[i]).toBeCloseTo(v, 9));
  });

  it('不改 position，下次 updateMatrixWorld 回到原位', () => {
    const obj = new THREE.Object3D();
    obj.position.set(0.123, 0.4, 2.3);
    obj.updateMatrixWorld();
    snapToPixel(obj, camera, 1170, 2532);
    expect(obj.position.x).toBe(0.123);
    obj.updateMatrixWorld(true);
    expect(obj.matrixWorld.elements[12]).toBe(0.123);
  });
});
