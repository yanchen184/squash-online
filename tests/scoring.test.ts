import { describe, expect, it } from 'vitest';
import { awardPoint, forfeit, isGameWon, newScore } from '../src/sim/scoring';
import type { Score, Side } from '../src/sim/types';

function play(score: Score, winners: Side[]): Score {
  return winners.reduce((s, w) => awardPoint(s, w).score, score);
}

describe('PAR scoring to 11', () => {
  it('every rally scores a point for its winner, server or not', () => {
    const s = play(newScore(3, 0), [1, 1, 0]);
    expect(s.points).toEqual([1, 2]);
  });

  it('11-9 wins the game, 11-10 does not', () => {
    expect(isGameWon([11, 9], 0)).toBe(true);
    expect(isGameWon([11, 10], 0)).toBe(false);
    expect(isGameWon([12, 10], 0)).toBe(true);
    expect(isGameWon([10, 8], 0)).toBe(false);
  });

  it('from 10-10 play continues until a two-point lead', () => {
    let s = newScore(3, 0);
    s = play(s, [...Array(10).fill(0), ...Array(10).fill(1)] as Side[]);
    expect(s.points).toEqual([10, 10]);
    const a = awardPoint(s, 0);
    expect(a.gameWinner).toBeNull();
    const b = awardPoint(a.score, 1);
    expect(b.gameWinner).toBeNull();
    expect(b.score.points).toEqual([11, 11]);
    const c = awardPoint(awardPoint(b.score, 1).score, 1);
    expect(c.gameWinner).toBe(1);
    expect(c.score.games).toEqual([0, 1]);
    expect(c.score.points).toEqual([0, 0]);
  });

  it('server keeps serving and changes box; receiver who wins serves from the right box', () => {
    const s0 = newScore(3, 0);
    const s1 = awardPoint(s0, 0).score;
    expect([s1.server, s1.box]).toEqual([0, 'L']);
    const s2 = awardPoint(s1, 0).score;
    expect([s2.server, s2.box]).toEqual([0, 'R']);
    const s3 = awardPoint({ ...s2, box: 'L' }, 1).score;
    expect([s3.server, s3.box]).toEqual([1, 'R']);
  });

  it('best of 3 ends after two games; best of 1 after one', () => {
    const game = Array(11).fill(1) as Side[];
    const bo3 = play(play(newScore(3, 0), game), game);
    expect(bo3.winner).toBe(1);
    expect(bo3.games).toEqual([0, 2]);
    const once = play(newScore(3, 0), game);
    expect(once.winner).toBe(-1);
    const bo1 = play(newScore(1, 0), game);
    expect(bo1.winner).toBe(1);
  });

  it('no more points count after the match is decided', () => {
    const done = play(newScore(1, 0), Array(11).fill(0) as Side[]);
    expect(awardPoint(done, 1).score).toBe(done);
  });

  it('forfeit gives the match to the player who stayed', () => {
    const f = forfeit(newScore(3, 0), 1);
    expect(f.winner).toBe(1);
    expect(f.games[1]).toBe(2);
  });
});
