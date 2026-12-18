import * as THREE from 'three';
import { COURT } from './dimensions';

/** 12×16 像素的攝影師：鴨舌帽、外套、舉到臉前的相機 */
const PIXELS = [
  '....KKKK....',
  '...KCCCCK...',
  '..KCCCCCCKK.',
  '...KSSSSK...',
  '..KBBBBBBK..',
  '.KBBLLBBBBK.',
  '.KBLWLBBBBK.',
  '.KBBLLBBBBK.',
  '..KBBBBBBK..',
  '.KJJSSSSJJK.',
  'KJJJSSSSJJJK',
  'KJJJJJJJJJJK',
  'KJJJJJJJJJJK',
  'KJJJJJJJJJJK',
  'KJJJJJJJJJJK',
  'KJJJJJJJJJJK',
];

const COLORS: Record<string, string> = {
  K: '#14161c',
  C: '#2f6fd6',
  S: '#e2a679',
  B: '#2a2d34',
  L: '#5a6170',
  W: '#cfe8ff',
  J: '#3b4252',
};

function photographerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS[0].length;
  canvas.height = PIXELS.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  PIXELS.forEach((row, y) => {
    [...row].forEach((c, x) => {
      const color = COLORS[c];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 攝影師站的平台面高度：身高 1 m，頭與相機露出前牆上緣（5.64 m）約 0.5 m */
const PLATFORM_Y = 5.15;
const HEIGHT = 1.0;

interface Shooter {
  flash: THREE.Sprite;
  next: number;
  until: number;
}

/** 前牆上緣兩側外面的攝影師，偶爾閃光燈一閃；excitement 越高閃得越頻繁 */
export class Photographers {
  readonly group = new THREE.Group();
  private readonly shooters: Shooter[] = [];
  private excitement = 0;

  constructor() {
    const body = new THREE.SpriteMaterial({ map: photographerTexture(), transparent: true, alphaTest: 0.5 });
    const flashMaterial = new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
    for (const side of [-1, 1]) {
      const x = side * (COURT.WIDTH / 2 - 0.55);
      const sprite = new THREE.Sprite(body);
      sprite.name = 'photographer';
      sprite.center.set(0.5, 0);
      sprite.scale.set((HEIGHT * PIXELS[0].length) / PIXELS.length, HEIGHT, 1);
      sprite.position.set(x, PLATFORM_Y, -0.35);
      const flash = new THREE.Sprite(flashMaterial);
      flash.scale.setScalar(0.28);
      flash.position.set(x - side * 0.08, PLATFORM_Y + HEIGHT * 0.62, -0.1);
      flash.visible = false;
      this.group.add(sprite, flash);
      this.shooters.push({ flash, next: 1 + Math.random() * 4, until: 0 });
    }
  }

  /** amount 0..1；之後每秒衰減 0.18 */
  excite(amount: number): void {
    this.excitement = Math.min(1, Math.max(this.excitement, amount));
  }

  update(time: number, dt: number): void {
    this.excitement = Math.max(0, this.excitement - dt * 0.18);
    const excitement = this.excitement;
    for (const s of this.shooters) {
      s.flash.visible = time < s.until;
      if (time < s.next) continue;
      s.until = time + 0.07;
      s.next = time + (excitement > 0.3 ? 0.25 + Math.random() * 0.6 : 3 + Math.random() * 5);
    }
  }
}
