import { describe, expect, it } from 'vitest';
import { timingOf } from '../src/game/feel';
import { callCard } from '../src/game/referee';
import { defaultSettings, parseSettings } from '../src/game/settings';
import { addEvents, emptyStats, rallyShots } from '../src/game/stats';
import { advance, LESSONS, lessonDone, NO_PROGRESS, shotItem, stagedLet, TARGET, TutorialRun } from '../src/game/tutorial';
import { IN_SWING } from '../src/sim/input';
import { createMatch, step } from '../src/sim/match';
import type { ShotType, SimEvent } from '../src/sim/types';

const hit = (side: 0 | 1, shot: ShotType): SimEvent => ({
  type: 'hit', side, shot, offset: 0, reach: 'normal', quality: 'good', window: 0.3, variant: null, denied: false,
  volley: false, overhead: false,
});
const end = (winner: 0 | 1): SimEvent => ({ type: 'rallyEnd', winner, reason: 'tin' });

describe('match statistics', () => {
  it('counts rallies, the longest rally and shot types per side', () => {
    const s = addEvents(emptyStats(), [
      hit(0, 'serve'), hit(1, 'drive'), hit(0, 'lob'), end(1),
      hit(1, 'serve'), hit(0, 'cross'), hit(1, 'drop'), hit(0, 'boast'), hit(1, 'drive'), end(0),
    ]);
    expect(s.rallies).toBe(2);
    expect(s.longest).toBe(5);
    expect(s.shots[0]).toEqual({ serve: 1, drive: 0, cross: 1, drop: 0, lob: 1, kill: 0, boast: 1, rboast: 0, bwboast: 0, retrieve: 0 });
    expect(s.shots[1]).toEqual({ serve: 1, drive: 2, cross: 0, drop: 1, lob: 0, kill: 0, boast: 0, rboast: 0, bwboast: 0, retrieve: 0 });
    expect(rallyShots(s, 0)).toBe(3);
  });

  it('does not count a let as a rally and restarts the rally length', () => {
    const s = addEvents(emptyStats(), [
      hit(0, 'serve'), hit(1, 'drive'), hit(0, 'drive'), hit(1, 'drive'),
      { type: 'decision', call: 'let', striker: 0, reason: 'blockedPath' },
      hit(0, 'serve'), hit(1, 'drive'), end(0),
    ]);
    expect(s).toMatchObject({ rallies: 1, longest: 2, lets: 1, strokes: 0 });
  });

  it('counts strokes and no lets and leaves the input object unchanged', () => {
    const start = emptyStats();
    const s = addEvents(start, [
      { type: 'decision', call: 'stroke', striker: 1, reason: 'onShotLine' }, end(1),
      { type: 'decision', call: 'noLet', striker: 0, reason: 'cleared' },
    ]);
    expect(s).toMatchObject({ rallies: 1, strokes: 1, noLets: 1 });
    expect(start).toEqual(emptyStats());
  });
});

describe('referee card', () => {
  it('words each call from the viewer side', () => {
    expect(callCard({ call: 'let', striker: 0, reason: 'blockedPath' }, 0)).toEqual({ tone: 'let', title: 'Let 重打', detail: '對手擋住你到球的路線，這分重打' });
    expect(callCard({ call: 'stroke', striker: 1, reason: 'onShotLine' }, 0).detail).toBe('你站在對手的擊球路線上，對手得分');
    expect(callCard({ call: 'noLet', striker: 0, reason: 'unreachable' }, 0).tone).toBe('noLet');
  });
});

describe('settings', () => {
  const fb = defaultSettings(false);
  it('falls back on missing, broken or out-of-range values', () => {
    expect(parseSettings(null, fb)).toEqual(fb);
    expect(parseSettings('{oops', fb)).toEqual(fb);
    expect(parseSettings('{"volume":7,"sfx":"yes","music":false,"reduceMotion":true}', fb)).toEqual({ ...fb, volume: 1, sfx: true, music: false, reduceMotion: true });
  });

  it('turns both sound switches off for settings saved with the old mute flag', () => {
    expect(parseSettings('{"volume":0.4,"muted":true,"reduceMotion":false}', fb)).toEqual({ ...fb, volume: 0.4, sfx: false, music: false, reduceMotion: false });
    expect(parseSettings('{"volume":0.4,"muted":false}', fb)).toMatchObject({ sfx: true, music: true });
  });

  it('keeps a valid court and character and rejects unknown ones', () => {
    expect(parseSettings('{"court":"glass","character":"jimmy"}', fb)).toMatchObject({ court: 'glass', character: 'jimmy' });
    expect(parseSettings('{"court":"moon","character":"kai"}', fb)).toMatchObject({ court: fb.court, character: fb.character });
  });

  it('auto-chase is on by default, and a stored choice is kept', () => {
    expect(fb.autoChase).toBe(true);
    expect(parseSettings('{"autoChase":false}', fb).autoChase).toBe(false);
    expect(parseSettings('{"autoChase":"no"}', fb).autoChase).toBe(true);
  });
});

describe('timing label', () => {
  it('splits early, perfect and late around the sweet spot', () => {
    expect([timingOf(-0.8), timingOf(-0.2), timingOf(0), timingOf(0.25), timingOf(0.6)]).toEqual(['early', 'perfect', 'perfect', 'perfect', 'late']);
  });
});

describe('tutorial', () => {
  const practice = createMatch({ mode: 'practice', bestOf: 1, seed: 1 });
  const lessonOf = (kind: string) => LESSONS.findIndex((l) => l.kind === kind);
  const tagged = (shot: ShotType, tags: Partial<Extract<SimEvent, { type: 'hit' }>>): SimEvent => ({ ...hit(0, shot), ...tags } as SimEvent);

  it('has a lesson for every shot, the variants, both reach moves, the serves, clearing and the let', () => {
    expect(LESSONS.map((l) => l.kind)).toEqual(['move', 'shots', 'variant', 'footwork', 'serves', 'clear', 'let']);
    expect(LESSONS[lessonOf('shots')]!.items).toEqual(['drive', 'drop', 'lob', 'kill', 'boast', 'rboast']);
    expect(LESSONS[lessonOf('serves')]!.items).toHaveLength(5);
  });

  it('lesson 1 needs the target first, then three returns', () => {
    let p = advance(0, NO_PROGRESS, practice, [hit(0, 'drive')]);
    expect(p.hits).toBe(0);
    const there = { ...practice, players: [{ ...practice.players[0], ...TARGET }, practice.players[1]] as typeof practice.players };
    p = advance(0, p, there, [hit(0, 'drive'), hit(0, 'drive'), hit(0, 'lob')]);
    expect(lessonDone(0, p)).toBe(true);
  });

  it('the shot lesson needs all six shot keys; a cross counts as a drive and a retrieve counts for nothing', () => {
    const i = lessonOf('shots');
    const p = advance(i, NO_PROGRESS, practice, ['cross', 'drop', 'lob', 'kill', 'boast', 'retrieve'].map((k) => hit(0, k as ShotType)));
    expect(lessonDone(i, p)).toBe(false);
    expect(p.done).toContain('drive');
    expect(lessonDone(i, advance(i, p, practice, [hit(0, 'rboast')]))).toBe(true);
    expect(shotItem('retrieve')).toBeNull();
  });

  it('the variant and footwork lessons count only the matching hits of the player', () => {
    const v = lessonOf('variant');
    expect(lessonDone(v, advance(v, NO_PROGRESS, practice, [hit(0, 'drive'), { ...tagged('drive', { variant: 'slice' }), side: 1 } as SimEvent]))).toBe(false);
    expect(lessonDone(v, advance(v, NO_PROGRESS, practice, [tagged('drop', { variant: 'disguise' })]))).toBe(true);
    const f = lessonOf('footwork');
    const lunged = advance(f, NO_PROGRESS, practice, [tagged('drive', { reach: 'lunge' })]);
    expect(lessonDone(f, lunged)).toBe(false);
    expect(lessonDone(f, advance(f, lunged, practice, [tagged('lob', { reach: 'dive' })]))).toBe(true);
  });

  it('the serve lesson needs five serve kinds and the clear lesson one clear by the player', () => {
    const sv = lessonOf('serves');
    const kinds = ['lob', 'hard', 'slice', 'body', 'angle'] as const;
    const p = advance(sv, NO_PROGRESS, practice, kinds.map((k) => tagged('serve', { serveKind: k })));
    expect(lessonDone(sv, p)).toBe(true);
    const c = lessonOf('clear');
    expect(lessonDone(c, advance(c, NO_PROGRESS, practice, [{ type: 'clear', side: 1 }]))).toBe(false);
    expect(lessonDone(c, advance(c, NO_PROGRESS, practice, [{ type: 'clear', side: 0 }]))).toBe(true);
  });

  it('the let scene gives a let when the player swings', () => {
    const after = step(stagedLet(createMatch({ mode: 'match', bestOf: 1, seed: 3 })), [IN_SWING, 0]);
    expect(after.events).toContainEqual({ type: 'decision', call: 'let', striker: 0, reason: 'swingSpace' });
  });

  it('the autopilot completes every lesson', () => {
    const run = new TutorialRun(1, true, 11);
    const reached: number[] = [];
    let ms = 0;
    while (!run.finished && ms < 900_000) {
      run.frame(16, () => 0);
      const l = run.view().lesson;
      if (!reached.includes(l)) reached.push(l);
      ms += 16;
    }
    expect(reached).toEqual(LESSONS.map((_, i) => i));
    expect(run.finished).toBe(true);
  }, 120_000);
});
