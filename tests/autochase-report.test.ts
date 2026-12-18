import { describe, expect, it } from 'vitest';
import { chaseReport, type ChaseMode } from '../scripts/autochase-report';

const BALLS = 400;
const share = (mode: ChaseMode): number => {
  const r = chaseReport(mode, BALLS, 'easy', true);
  return r.returned / r.incoming;
};
const pct = (v: number): string => `${(v * 100).toFixed(0)}%`;

describe(`auto-chase vs easy AI (${BALLS} incoming balls, timing-only swing bot that never moves)`, { timeout: 600_000 }, () => {
  it('returns more than standing still and clearly fewer than running the same target at manual speed', () => {
    const auto = share('auto');
    const manual = share('manual');
    const still = share('still');
    process.stderr.write(`auto-chase returns: auto ${pct(auto)}, manual speed ${pct(manual)}, still ${pct(still)}, human proxy ${pct(share('proxy'))}\n`);
    expect(auto).toBeGreaterThan(still + 0.05);
    expect(auto).toBeLessThan(manual - 0.05);
  });
});
