import { describe, expect, it } from 'vitest';
import { LocalSession } from '../src/game/local';
import { CATCHUP, Presenter, type Shown } from '../src/game/present';
import { TICK_MS } from '../src/game/session';
import { strokeOf } from '../src/render/motion';
import { hitImpact, IMPACTS, MAX_STOP_FRAMES, ShakeRig, wallImpact } from '../src/render/impact';
import type { MatchState, SimEvent } from '../src/sim/types';

type HitEvent = Extract<SimEvent, { type: 'hit' }>;
const FRAME = 1000 / 60;

function session(seed: number): LocalSession {
  return new LocalSession({ mode: 'match', bestOf: 1, difficulty: 'normal', seed, speed: 1, autopilot: true });
}

/** 牆鐘 dt 序列：大多 60fps，夾雜卡頓，兩邊跑同一串 */
function dts(n: number): number[] {
  let x = 7;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % 23 === 0 ? 50 : FRAME;
  });
}

function ballAt(s: Shown): { x: number; y: number; z: number } {
  const l = (a: number, b: number): number => a + (b - a) * s.alpha;
  return { x: l(s.prev.ball.p.x, s.curr.ball.p.x), y: l(s.prev.ball.p.y, s.curr.ball.p.y), z: l(s.prev.ball.p.z, s.curr.ball.p.z) };
}

interface Run {
  final: MatchState;
  delivered: SimEvent[];
  simEvents: SimEvent[];
  holds: number;
}

/** 跑一場自動對戰；impacts 開啟時照 main.ts 的方式對每次擊球、前牆撞擊停格 */
function play(seed: number, frames: number, impacts: boolean, reduced = false): Run {
  const s = session(seed);
  const p = new Presenter();
  const delivered: SimEvent[] = [];
  const simEvents: SimEvent[] = [];
  let holds = 0;
  for (const dt of dts(frames)) {
    const f = s.frame(dt, () => 0);
    simEvents.push(...f.events);
    if (!impacts) continue;
    const shown = p.advance(f, dt);
    delivered.push(...shown.events);
    for (const e of shown.events) {
      const i = e.type === 'hit'
        ? hitImpact(e, strokeOf(shown.curr.players[e.side].key, e), 0, reduced)
        : e.type === 'wall' && e.wall === 'front' ? wallImpact(e.speed, reduced) : null;
      if (i && i.stopFrames > 0) {
        p.hold(i.stopFrames * FRAME);
        holds += 1;
      }
    }
  }
  return { final: s.state, delivered, simEvents, holds };
}

describe('打擊停頓：只停畫面，不動模擬', () => {
  it('同一 seed 開啟／關閉停頓與震動，模擬結果完全相同', () => {
    for (const seed of [1, 42, 2024]) {
      const off = play(seed, 3600, false);
      const on = play(seed, 3600, true);
      const reduced = play(seed, 3600, true, true);
      expect(on.holds).toBeGreaterThan(0);
      expect(JSON.stringify(on.final)).toBe(JSON.stringify(off.final));
      expect(JSON.stringify(reduced.final)).toBe(JSON.stringify(off.final));
    }
  });

  it('每個事件照順序交出且只交一次', () => {
    const run = play(42, 3600, true);
    const key = (e: SimEvent): string => JSON.stringify(e);
    // 最後幾幀可能還在追趕，交出的事件是模擬事件的前綴
    expect(run.delivered.map(key)).toEqual(run.simEvents.slice(0, run.delivered.length).map(key));
    expect(run.simEvents.length - run.delivered.length).toBeLessThan(10);
  });

  it('殺球停格後球不跳格：追趕時每幀位移不超過該時刻球速的 1 + CATCHUP 倍', () => {
    const s = session(42);
    const p = new Presenter();
    const rows: { frame: number; phase: string; d: number; speed: number }[] = [];
    let last: { x: number; y: number; z: number } | null = null;
    let holdAt = -1;
    const before: typeof rows = [];
    for (let n = 0; n < 4000; n++) {
      const f = s.frame(FRAME, () => 0);
      const shown = p.advance(f, FRAME);
      const b = ballAt(shown);
      const d = last ? Math.hypot(b.x - last.x, b.y - last.y, b.z - last.z) : 0;
      last = b;
      const v = shown.curr.ball.v;
      const speed = Math.hypot(v.x, v.y, v.z) * (TICK_MS / 1000);
      const phase = shown.frozen ? 'stop' : p.lag > 0 ? 'catchup' : 'live';
      const row = { frame: holdAt < 0 ? 0 : n - holdAt, phase, d, speed };
      if (holdAt < 0) {
        before.push(row);
        if (before.length > 3) before.shift();
      } else if (n - holdAt <= 22) rows.push(row);
      else break;
      const hit = shown.events.find((e): e is HitEvent => e.type === 'hit' && e.shot !== 'serve');
      if (hit && holdAt < 0 && strokeOf(shown.curr.players[hit.side].key, hit) !== 'drop') {
        p.hold(IMPACTS.kill.stopFrames * FRAME);
        holdAt = n;
      }
    }
    expect(holdAt).toBeGreaterThan(0);
    const all = [...before.map((r, i) => ({ ...r, frame: i - before.length + 1 })), ...rows];
    console.table(all.map((r) => ({ 幀: r.frame, 狀態: r.phase, 畫面球位移_cm: +(r.d * 100).toFixed(2), 模擬每tick位移_cm: +(r.speed * 100).toFixed(2), 倍率: r.speed > 0 ? +(r.d / r.speed).toFixed(2) : 0 })));
    expect(rows.filter((r) => r.phase === 'stop').length).toBe(IMPACTS.kill.stopFrames);
    expect(rows.filter((r) => r.phase === 'stop').every((r) => r.d === 0)).toBe(true);
    expect(rows.some((r) => r.phase === 'catchup')).toBe(true);
    expect(rows.at(-1)!.phase).toBe('live');
    // 球在一個 tick 內會撞牆轉向、受重力，比值留 0.1 餘量
    for (const r of rows.filter((x) => x.phase !== 'stop' && x.speed > 0.01)) expect(r.d / r.speed).toBeLessThanOrEqual(1 + CATCHUP + 0.1);
  });
});

describe('鏡頭震動', () => {
  it('減少動態：任何擊球都不震，停格減半', () => {
    const e = { type: 'hit', side: 0, shot: 'drive', offset: 0, reach: 'normal', quality: 'perfect', volley: false, overhead: false } as unknown as HitEvent;
    for (const stroke of Object.keys(IMPACTS) as (keyof typeof IMPACTS)[]) {
      const full = hitImpact(e, stroke, 0, false);
      const reduced = hitImpact(e, stroke, 0, true);
      expect(reduced.shake).toBe(0);
      expect(reduced.stopFrames).toBe(Math.floor(full.stopFrames / 2));
    }
    expect(wallImpact(30, true).shake).toBe(0);
    const rig = new ShakeRig();
    rig.reduceMotion = true;
    rig.kick(0.08, 180);
    for (let i = 0; i < 20; i++) expect(rig.update(1 / 60)).toEqual({ x: 0, y: 0 });
  });

  it('震動在時長內歸零、幅度不超過設定值，較弱的震動蓋不掉較強的', () => {
    const rig = new ShakeRig();
    rig.kick(IMPACTS.kill.shake, IMPACTS.kill.shakeMs);
    rig.kick(0.02, 110);
    let peak = 0;
    let lastNonZero = 0;
    for (let i = 1; i <= 30; i++) {
      const o = rig.update(1 / 60);
      const m = Math.max(Math.abs(o.x), Math.abs(o.y));
      peak = Math.max(peak, m);
      if (m > 0) lastNonZero = i;
    }
    expect(peak).toBeLessThanOrEqual(IMPACTS.kill.shake);
    expect(peak).toBeGreaterThan(IMPACTS.kill.shake * 0.3);
    expect(lastNonZero * FRAME).toBeLessThanOrEqual(IMPACTS.kill.shakeMs);
    expect(rig.active).toBe(false);
  });

  it('量測表：每種揮拍的停格與震動', () => {
    const e = (quality: string) => ({ type: 'hit', side: 0, shot: 'drive', offset: 0, reach: 'normal', quality, volley: false, overhead: false }) as unknown as HitEvent;
    const table = (Object.keys(IMPACTS) as (keyof typeof IMPACTS)[]).map((k) => {
      const good = hitImpact(e('good'), k, 0, false);
      const perfect = hitImpact(e('perfect'), k, 0, false);
      const reduced = hitImpact(e('good'), k, 0, true);
      return { 揮拍: k, 停格_ms: Math.round(good.stopFrames * FRAME), 完美_ms: Math.round(perfect.stopFrames * FRAME), 震幅_cm: +(good.shake * 100).toFixed(1), 震動_ms: good.shakeMs, 減少動態_停格_ms: Math.round(reduced.stopFrames * FRAME), 減少動態_震幅: reduced.shake };
    });
    console.table(table);
    const kill = table.find((r) => r.揮拍 === 'kill')!;
    expect(kill.停格_ms).toBeGreaterThanOrEqual(80);
    expect(kill.完美_ms).toBeLessThanOrEqual(MAX_STOP_FRAMES * FRAME + 1);
    expect(table.every((r) => r.停格_ms <= kill.停格_ms && r.震幅_cm <= kill.震幅_cm)).toBe(true);
    expect(table.find((r) => r.揮拍 === 'drop')!.停格_ms).toBe(0);
    expect(table.every((r) => r.震動_ms === 0 || (r.震動_ms >= 100 && r.震動_ms <= 200))).toBe(true);
    expect(TICK_MS).toBeCloseTo(FRAME);
  });
});
