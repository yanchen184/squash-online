import { POINTS_TO_WIN } from './constants';
import { other } from './court';
import type { Score, Side } from './types';

export function newScore(bestOf: 1 | 3, firstServer: Side): Score {
  return { points: [0, 0], games: [0, 0], server: firstServer, box: 'R', bestOf, winner: -1 };
}

export function gamesToWin(bestOf: 1 | 3): number {
  return bestOf === 3 ? 2 : 1;
}

/** True once a side has at least 11 and leads by 2 (PAR, so 10:10 continues until a two-point lead). */
export function isGameWon(points: readonly [number, number], side: Side): boolean {
  const mine = points[side];
  const theirs = points[other(side)];
  return mine >= POINTS_TO_WIN && mine - theirs >= 2;
}

export interface PointOutcome {
  score: Score;
  gameWinner: Side | null;
  matchWinner: Side | null;
}

/**
 * Point-a-rally scoring: the rally winner scores. A server who wins keeps serving and changes box;
 * a receiver who wins becomes server and picks the right box. The winner of a game serves first in the next.
 */
export function awardPoint(score: Score, winner: Side): PointOutcome {
  if (score.winner !== -1) return { score, gameWinner: null, matchWinner: null };
  const points: [number, number] = [score.points[0], score.points[1]];
  points[winner] += 1;
  const keepsServe = score.server === winner;
  const box = keepsServe ? (score.box === 'R' ? 'L' : 'R') : 'R';

  if (!isGameWon(points, winner)) {
    return { score: { ...score, points, server: winner, box }, gameWinner: null, matchWinner: null };
  }
  const games: [number, number] = [score.games[0], score.games[1]];
  games[winner] += 1;
  const matchOver = games[winner] >= gamesToWin(score.bestOf);
  return {
    score: {
      ...score,
      points: matchOver ? points : [0, 0],
      games,
      server: winner,
      box: 'R',
      winner: matchOver ? winner : -1,
    },
    gameWinner: winner,
    matchWinner: matchOver ? winner : null,
  };
}

/** Ends the match immediately, e.g. when an online player does not return in time. */
export function forfeit(score: Score, winner: Side): Score {
  if (score.winner !== -1) return score;
  const games: [number, number] = [score.games[0], score.games[1]];
  games[winner] = Math.max(games[winner], gamesToWin(score.bestOf));
  return { ...score, games, winner };
}
