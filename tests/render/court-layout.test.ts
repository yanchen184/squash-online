import { describe, expect, it } from 'vitest';
import { COURT_ASSETS } from '../../src/art/assets';
import { COURT_THEMES } from '../../src/art/court/themes';
import { ESTABLISH_POSE, ESTABLISH_SECONDS, establishBlend, playPose } from '../../src/render/camera';
import { COURT_L, COURT_W } from '../../src/sim/constants';

describe('court layout', () => {
  it('side walls and the front wall are solid; only the back wall is glass', () => {
    for (const theme of Object.values(COURT_THEMES)) {
      expect(theme.glassWalls).toEqual({ left: false, right: false, back: true, front: false });
    }
  });

  it('no court theme or asset table has stands or spectators', () => {
    for (const theme of Object.values(COURT_THEMES)) {
      expect(Object.keys(theme).filter((k) => /stand|crowd/i.test(k))).toEqual([]);
    }
    expect(Object.keys(COURT_ASSETS).filter((k) => /crowd/i.test(k))).toEqual([]);
  });

  for (const portrait of [true, false]) {
    it(`the establishing shot overlooks the whole court from behind and above the play camera (${portrait ? 'portrait' : 'landscape'})`, () => {
      const play = playPose(portrait, COURT_W / 2).position;
      const { position, target } = ESTABLISH_POSE;
      expect(position.z).toBeGreaterThan(play.z);
      expect(position.y).toBeGreaterThan(play.y);
      expect(target.z).toBeGreaterThan(0);
      expect(target.z).toBeLessThan(COURT_L);
    });
  }

  it('the establishing shot ends on the play camera', () => {
    expect(establishBlend(0)).toBe(0);
    expect(establishBlend(ESTABLISH_SECONDS)).toBe(1);
  });
});
