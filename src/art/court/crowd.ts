import * as THREE from 'three';
import type { GridSheet } from '../assets';
import { COURT } from './dimensions';
import { showCell } from './textures';

interface Spectator {
  sprite: THREE.Sprite;
  sheet: GridSheet;
  person: number;
  frame: number;
  nextChange: number;
  tempo: number;
  baseY: number;
  phase: number;
}

/** 觀眾動作：0 平靜、1/2 拍手兩拍（或緊張／抱頭）、3 歡呼（或揮手） */
const CALM_PATTERN = [0, 0, 0, 1, 2, 0];
const EXCITED_PATTERN = [1, 2, 1, 2, 3, 3];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export class Crowd {
  readonly group = new THREE.Group();
  private readonly spectators: Spectator[] = [];
  private excitement = 0;

  constructor(sheets: { sheet: GridSheet; texture: THREE.Texture }[], rows: { left: number; right: number }, seed = 7) {
    const random = rng(seed);
    const sides: [number, number][] = [
      [-1, rows.left],
      [1, rows.right],
    ];
    for (const [side, count] of sides) {
      for (let row = 0; row < count; row += 1) {
        const x = side * (COURT.WIDTH / 2 + 1.1 + row * 0.85);
        const y = 0.55 + row * 0.6;
        for (let z = 0.6; z < COURT.LENGTH + 1.5; z += 0.72 + random() * 0.25) {
          if (random() < 0.12) continue;
          const pick = sheets[Math.floor(random() * sheets.length)];
          const texture = pick.texture.clone();
          const material = new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.2, fog: true });
          const sprite = new THREE.Sprite(material);
          const width = 1.05;
          sprite.scale.set(width, (width * pick.sheet.cellHeight) / pick.sheet.cellWidth, 1);
          sprite.center.set(0.5, 0);
          sprite.position.set(x + (random() - 0.5) * 0.15, y, z);
          const spectator: Spectator = {
            sprite,
            sheet: pick.sheet,
            person: Math.floor(random() * pick.sheet.rows),
            frame: 0,
            nextChange: random() * 1.5,
            tempo: 0.16 + random() * 0.14,
            baseY: y,
            phase: random() * Math.PI * 2,
          };
          this.setFrame(spectator, 0);
          this.spectators.push(spectator);
          this.group.add(sprite);
        }
      }
    }
  }

  get count(): number {
    return this.spectators.length;
  }

  /** 0 = 平靜，1 = 全場沸騰；得分、精彩球時調高，會自然衰減 */
  cheer(amount: number): void {
    this.excitement = Math.min(1, Math.max(this.excitement, amount));
  }

  update(time: number, dt: number): void {
    this.excitement = Math.max(0, this.excitement - dt * 0.18);
    for (const s of this.spectators) {
      s.sprite.position.y = s.baseY + Math.sin(time * 2.2 + s.phase) * 0.012 * (1 + this.excitement * 4);
      if (time < s.nextChange) continue;
      const excited = Math.random() < 0.15 + this.excitement * 0.85;
      const pattern = excited ? EXCITED_PATTERN : CALM_PATTERN;
      this.setFrame(s, pattern[Math.floor(Math.random() * pattern.length)]);
      s.nextChange = time + s.tempo * (excited ? 1 : 2.5 + Math.random() * 3);
    }
  }

  private setFrame(s: Spectator, frame: number): void {
    s.frame = frame;
    const map = (s.sprite.material as THREE.SpriteMaterial).map;
    if (map) showCell(map, frame, s.person, s.sheet.cols, s.sheet.rows);
  }

  dispose(): void {
    for (const s of this.spectators) {
      const material = s.sprite.material as THREE.SpriteMaterial;
      material.map?.dispose();
      material.dispose();
    }
  }
}
