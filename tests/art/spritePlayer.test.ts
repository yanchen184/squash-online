import { describe, expect, it } from 'vitest';
import { CONTACT_FRAME, continuePhase, facingFromAngle, oneShotProgress } from '../../src/render/spritePlayer';
import { DIVE_RECOVER_TICKS, SWING_SWEET, SWING_TICKS } from '../../src/sim/constants';

describe('sim 朝向 → 圖檔朝向', () => {
  it('面向前牆是背面，轉向 +x 是右', () => {
    expect(facingFromAngle(0)).toBe('back');
    expect(facingFromAngle(Math.PI / 2)).toBe('right');
    expect(facingFromAngle(-Math.PI / 2)).toBe('left');
    expect(facingFromAngle(Math.PI)).toBe('front');
    expect(facingFromAngle(-Math.PI)).toBe('front');
  });

  it('45° 邊界附近保留原朝向，超過遲滯角才換', () => {
    expect(facingFromAngle(Math.PI / 4 + 0.05, 'back')).toBe('back');
    expect(facingFromAngle(Math.PI / 4 + 0.3, 'back')).toBe('right');
  });
});

describe('單次動作進度', () => {
  it('揮拍在 SWING_SWEET 剛好播到接觸幀，SWING_TICKS 播完', () => {
    expect(oneShotProgress('swing_fore', 0, 8)).toBe(0);
    expect(oneShotProgress('swing_fore', SWING_SWEET, 8)! * 8).toBeCloseTo(CONTACT_FRAME);
    expect(oneShotProgress('serve', SWING_TICKS, 8)! * 8).toBeGreaterThan(7.99);
    expect(oneShotProgress('swing_back', SWING_TICKS * 3, 8)!).toBeLessThan(1);
  });

  it('撲救拉到恢復時間，循環動作回傳 null', () => {
    expect(oneShotProgress('dive', DIVE_RECOVER_TICKS / 2, 8)).toBeCloseTo(0.5);
    expect(oneShotProgress('run', 30, 8)).toBeNull();
    expect(oneShotProgress('celebrate', 30, 8)).toBeNull();
  });
});

describe('循環動作切換', () => {
  it('idle、run、shuffle 之間沿用相位，不從第一張重播', () => {
    expect(continuePhase('run', 'shuffle', 3.375)).toBeCloseTo(0.375);
    expect(continuePhase('shuffle', 'run', 0.6)).toBeCloseTo(0.6);
    expect(continuePhase('idle', 'run', 2.25)).toBeCloseTo(0.25);
  });

  it('從單次動作或慶祝回到步態、或第一次播放，從頭開始', () => {
    expect(continuePhase('swing_fore', 'idle', 0.9)).toBe(0);
    expect(continuePhase('run', 'celebrate', 1.5)).toBe(0);
    expect(continuePhase(null, 'run', 1.5)).toBe(0);
  });
});
