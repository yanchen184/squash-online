import { describe, expect, it } from 'vitest';
import { COURT_ASSETS } from '../../src/art/assets';
import { standRow } from '../../src/art/court/crowd';
import { COURT_THEMES } from '../../src/art/court/themes';
import { ESTABLISH_SECONDS, establishBlend, playPose } from '../../src/render/camera';
import { CENTER_X, COURT_L, COURT_W } from '../../src/sim/constants';

const SPECTATOR_WIDTH = 1.05;
const spectatorHeight = Math.max(...COURT_ASSETS.crowd.map((s) => (SPECTATOR_WIDTH * s.cellHeight) / s.cellWidth));

describe('court layout', () => {
  it('side walls and the front wall are solid; only the back wall is glass', () => {
    for (const theme of Object.values(COURT_THEMES)) {
      expect(theme.glassWalls).toEqual({ left: false, right: false, back: true, front: false });
      expect(theme.standRows).toBeGreaterThan(0);
    }
  });

  for (const portrait of [true, false]) {
    for (const camX of [CENTER_X - COURT_W * 0.3, CENTER_X, CENTER_X + COURT_W * 0.3]) {
      it(`every stand row stays under the play camera's sightline to the back wall base (${portrait ? 'portrait' : 'landscape'}, camX ${camX.toFixed(1)})`, () => {
        const eye = playPose(portrait, camX).position;
        for (let row = 0; row < Math.max(...Object.values(COURT_THEMES).map((t) => t.standRows)); row++) {
          const { z, y } = standRow(row);
          expect(z).toBeLessThan(eye.z);
          const sightline = eye.y * (1 - (eye.z - z) / (eye.z - COURT_L));
          expect(y + spectatorHeight).toBeLessThan(sightline);
        }
      });
    }
  }

  it('the establishing shot ends on the play camera', () => {
    expect(establishBlend(0)).toBe(0);
    expect(establishBlend(ESTABLISH_SECONDS)).toBe(1);
  });
});
