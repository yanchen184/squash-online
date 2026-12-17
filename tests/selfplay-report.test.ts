import { describe, expect, it } from 'vitest';
import { selfPlay } from '../scripts/selfplay';

describe('AI self-play (200 rallies)', () => {
  it('normal vs normal produces exchanges of a fun length with a mix of shots', () => {
    const r = selfPlay(200, 'normal', 'normal');
    console.info('selfplay normal/normal', JSON.stringify(r));
    expect(r.rallies).toBe(200);
    expect(r.avgShots).toBeGreaterThan(4);
    expect(r.avgShots).toBeLessThan(12);
    expect(r.errorRate).toBeGreaterThan(0.1);
    expect(r.errorRate).toBeLessThan(0.45);
    for (const shot of ['drive', 'cross', 'drop', 'lob', 'boast'] as const) expect(r.shotMix[shot]).toBeGreaterThan(20);
  });

  it('harder AI keeps the ball in play longer than easier AI', () => {
    const easy = selfPlay(200, 'easy', 'easy');
    const hard = selfPlay(200, 'hard', 'hard');
    console.info('selfplay easy/easy', JSON.stringify(easy));
    console.info('selfplay hard/hard', JSON.stringify(hard));
    expect(hard.avgShots).toBeGreaterThan(easy.avgShots);
  });
});
