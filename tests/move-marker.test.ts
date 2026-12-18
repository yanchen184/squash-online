import { describe, expect, it } from 'vitest';
import { MARKER_IN, MARKER_OUT, MoveMarker, markerPose } from '../src/render/moveMarker';

describe('move marker pose', () => {
  it('closes in over MARKER_IN without overshoot, then rests', () => {
    const rs = [0, 0.05, 0.1, 0.15, MARKER_IN, 1].map((t) => markerPose(t, null, false).r);
    for (let i = 1; i < rs.length; i++) expect(rs[i]!).toBeLessThanOrEqual(rs[i - 1]!);
    expect(markerPose(MARKER_IN, null, false)).toEqual(markerPose(5, null, false));
    expect(markerPose(0, null, false).opacity).toBe(0);
    expect(markerPose(MARKER_IN, null, false).opacity).toBe(1);
  });

  it('fades to nothing over MARKER_OUT', () => {
    expect(markerPose(1, MARKER_OUT, false).opacity).toBe(0);
    expect(markerPose(1, MARKER_OUT / 2, false).opacity).toBeGreaterThan(0);
  });

  it('reduced motion keeps the arrows still and only changes opacity', () => {
    const r = markerPose(MARKER_IN, null, true).r;
    expect(markerPose(0, null, true).r).toBe(r);
    expect(markerPose(1, MARKER_OUT / 2, true).r).toBe(r);
    expect(markerPose(0.1, null, true).opacity).toBeLessThan(1);
  });
});

describe('MoveMarker', () => {
  it('a new spot replaces the old one at once and restarts the intro', () => {
    const m = new MoveMarker();
    m.set({ x: 1, z: 2 });
    m.update(0.5);
    expect(m.state).toMatchObject({ visible: true, fading: false, x: 1, z: 2, opacity: 1 });
    m.set({ x: 4, z: 6 });
    expect(m.state).toMatchObject({ visible: true, fading: false, x: 4, z: 6, opacity: 0 });
    expect(m.root.children).toHaveLength(4);
    m.dispose();
  });

  it('fades out and hides after arrival', () => {
    const m = new MoveMarker();
    m.set({ x: 1, z: 2 });
    m.update(0.3);
    m.set(null);
    expect(m.state.fading).toBe(true);
    m.update(MARKER_OUT / 2);
    expect(m.state.visible).toBe(true);
    m.update(MARKER_OUT);
    expect(m.state.visible).toBe(false);
    m.dispose();
  });

  it('null while hidden does nothing', () => {
    const m = new MoveMarker();
    m.set(null);
    expect(m.state).toMatchObject({ visible: false, fading: false });
    m.dispose();
  });
});
