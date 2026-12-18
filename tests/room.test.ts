import { describe, expect, it } from 'vitest';
import { RoomCore } from '../src/net/room';
import { parseClientMessage, RECONNECT_GRACE_MS } from '../src/net/protocol';
import { IN_SWING } from '../src/sim/input';

function readyRoom(bestOf: 1 | 3 = 1): RoomCore {
  const r = new RoomCore('ABCD');
  r.join('a', 'Ann');
  r.join('b', 'Bo');
  r.configure('a', bestOf);
  r.setReady('a', true, 7);
  r.setReady('b', true, 7);
  return r;
}

describe('online room', () => {
  it('seats two players, refuses a third, and starts when both are ready', () => {
    const r = new RoomCore('ABCD');
    expect(r.join('a', 'Ann')).toMatchObject({ seat: 0 });
    expect(r.join('b', 'Bo')).toMatchObject({ seat: 1 });
    expect(r.join('c', 'Cy')).toEqual({ error: 'full' });
    expect(r.host).toBe(0);
    expect(r.configure('b', 1)).toEqual([]);
    r.configure('a', 1);
    expect(r.bestOf).toBe(1);
    r.setReady('a', true, 3);
    expect(r.phase).toBe('lobby');
    const out = r.setReady('b', true, 3);
    expect(r.phase).toBe('playing');
    expect(out.some((o) => o.msg.t === 'start')).toBe(true);
    expect(r.join('c', 'Cy')).toEqual({ error: 'started' });
  });

  it('each seat picks its own character, locked once ready, and both reach the start message', () => {
    const r = new RoomCore('ABCD');
    r.join('a', 'Ann');
    r.join('b', 'Bo');
    const out = r.pick('a', 'xiaobai');
    const lobby = out.find((o) => o.msg.t === 'lobby')?.msg;
    expect(lobby).toMatchObject({ seats: [{ character: 'xiaobai' }, { character: 'dada' }] });
    expect(r.pick('a', 'xiaobai')).toEqual([]);
    r.pick('b', 'jimmy');
    r.setReady('a', true, 3);
    expect(r.pick('a', 'baobo')).toEqual([]);
    const start = r.setReady('b', true, 3).find((o) => o.msg.t === 'start')?.msg;
    expect(start).toMatchObject({ characters: ['xiaobai', 'jimmy'] });
    expect(r.stateMsg().msg).toMatchObject({ state: { players: [{ style: 'power' }, { style: 'control' }] } });
    expect(r.pick('b', 'baobo')).toEqual([]);
  });

  it('rejects unknown characters at the protocol boundary', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'pick', character: 'jimmy' }))).toEqual({ t: 'pick', character: 'jimmy' });
    expect(parseClientMessage(JSON.stringify({ t: 'pick', character: 'kai' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'pick' }))).toBeNull();
  });

  it('leaving the lobby frees the seat and hands over host', () => {
    const r = new RoomCore('ABCD');
    r.join('a', 'Ann');
    r.join('b', 'Bo');
    r.leave('a', 0);
    expect(r.seats[0]).toBeNull();
    expect(r.host).toBe(1);
    expect(r.join('c', 'Cy')).toMatchObject({ seat: 0 });
  });

  it('pauses while a player is away and resumes when they reconnect within the grace period', () => {
    const r = readyRoom();
    for (let i = 0; i < 10; i++) r.tick(0);
    const tick = r.match!.tick;
    r.leave('b', 1000);
    expect(r.paused).toBe(true);
    for (let i = 0; i < 30; i++) r.tick(1000 + i * 100);
    expect(r.match!.tick).toBe(tick);
    const back = r.join('b', 'Bo');
    expect(back).toMatchObject({ seat: 1 });
    if ('out' in back) expect(back.out.map((o) => o.msg.t)).toEqual(expect.arrayContaining(['welcome', 'start', 'state', 'peer']));
    r.tick(1000 + RECONNECT_GRACE_MS + 1);
    expect(r.phase).toBe('playing');
    expect(r.match!.tick).toBe(tick + 1);
  });

  it('tells both clients the match is paused when a player drops, and resumed when they return', () => {
    const r = readyRoom();
    for (let i = 0; i < 10; i++) r.tick(0);
    const pausedState = r.leave('b', 1000).find((o) => o.msg.t === 'state');
    expect(pausedState).toMatchObject({ to: 'all', msg: { paused: true } });
    const back = r.join('b', 'Bo');
    const resumed = 'out' in back ? back.out.find((o) => o.msg.t === 'state' && o.to === 0) : undefined;
    expect(resumed).toMatchObject({ msg: { paused: false } });
  });

  it('a player away longer than the grace period forfeits', () => {
    const r = readyRoom(3);
    r.leave('a', 1000);
    expect(r.tick(1000 + RECONNECT_GRACE_MS - 1)).toEqual([]);
    const out = r.tick(1000 + RECONNECT_GRACE_MS);
    expect(r.phase).toBe('result');
    expect(r.result).toEqual({ winner: 1, reason: 'forfeit' });
    expect(out.find((o) => o.msg.t === 'result')?.msg).toEqual({ t: 'result', winner: 1, reason: 'forfeit' });
  });

  it('inputs reach the match and a full game ends with a result, then both can rematch', () => {
    const r = readyRoom(1);
    let seq = 0;
    let guard = 0;
    // Player a swings every few ticks; b never moves, so a wins every rally it serves or returns.
    while (r.phase === 'playing' && guard++ < 200000) {
      r.input('a', seq++, [guard % 30 === 0 ? IN_SWING : 0]);
      r.tick(0);
    }
    expect(r.phase).toBe('result');
    expect(r.result?.reason).toBe('score');
    const pts = r.match!.score;
    expect(pts.games[r.result!.winner]).toBe(1);
    expect(r.rematch('a')).toEqual([]);
    r.rematch('b');
    expect(r.phase).toBe('lobby');
    expect(r.seats.every((s) => s && !s.ready)).toBe(true);
  });

  it('holds a new match for the versus intro, then steps from the same state on both seats', () => {
    const r = new RoomCore('ABCD', 1, 'clear', 3);
    r.join('a', 'Ann');
    r.join('b', 'Bo');
    r.setReady('a', true, 7);
    const out = r.setReady('b', true, 7);
    expect(out.find((o) => o.msg.t === 'start')?.msg).toMatchObject({ intro: 3 });
    expect(r.paused).toBe(true);
    const tick0 = r.match!.tick;
    expect(r.tick(0)).toEqual([]);
    expect(r.tick(0)).toEqual([]);
    const released = r.tick(0);
    expect(released.map((o) => o.msg.t)).toEqual(['state']);
    expect(r.match!.tick).toBe(tick0);
    expect(r.paused).toBe(false);
    r.tick(0);
    expect(r.match!.tick).toBe(tick0 + 1);
  });
});
