import * as THREE from 'three';

const ndc = new THREE.Vector3();
const snapped = new THREE.Vector3();
const buffer = new THREE.Vector2();

/**
 * 把物件的世界位置（matrixWorld 的平移）微調到投影後落在整數像素上，
 * 讓 NearestFilter 貼圖移動時每個貼圖像素的寬度不會逐幀跳動。
 * 只改這次繪製用的 matrixWorld；下一次 updateMatrixWorld 會由 position 重算。
 */
export function snapToPixel(object: THREE.Object3D, camera: THREE.Camera, width: number, height: number): void {
  if (width <= 0 || height <= 0) return;
  const e = object.matrixWorld.elements;
  ndc.set(e[12], e[13], e[14]).project(camera);
  if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || Math.abs(ndc.z) > 1) return;
  const px = (ndc.x * 0.5 + 0.5) * width;
  const py = (ndc.y * 0.5 + 0.5) * height;
  snapped.set((Math.round(px) / width) * 2 - 1, (Math.round(py) / height) * 2 - 1, ndc.z).unproject(camera);
  e[12] = snapped.x;
  e[13] = snapped.y;
  e[14] = snapped.z;
}

/** 掛在 onBeforeRender：以繪圖緩衝區（實體像素）為格 */
export function snapOnRender(renderer: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera): void {
  renderer.getDrawingBufferSize(buffer);
  snapToPixel(object, camera, buffer.x, buffer.y);
}
