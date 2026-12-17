import { describe, expect, it } from 'vitest';
import { PauseGate } from '../src/game/pausegate';

const BOX = { left: 315, top: 43, right: 374, bottom: 91 };

describe('PauseGate', () => {
  it('pauses on a press inside the button followed by its click', () => {
    const g = new PauseGate(() => false);
    g.press(340, 60, BOX);
    expect(g.click(false)).toBe(true);
  });

  it('ignores a press beside the button that the browser sent to the button', () => {
    const g = new PauseGate(() => false);
    g.press(300, 67, BOX);
    expect(g.click(false)).toBe(false);
  });

  it('ignores a click with no press on the button before it', () => {
    const g = new PauseGate(() => false);
    g.press(200, 400, null);
    expect(g.click(false)).toBe(false);
  });

  it('ignores the button while a finger is down on the court', () => {
    let busy = true;
    const g = new PauseGate(() => busy);
    g.press(340, 60, BOX);
    expect(g.click(false)).toBe(false);
    busy = false;
    expect(g.click(false)).toBe(false);
  });

  it('a press elsewhere disarms an earlier press on the button', () => {
    const g = new PauseGate(() => false);
    g.press(340, 60, BOX);
    g.press(200, 400, null);
    expect(g.click(false)).toBe(false);
  });

  it('pauses from the keyboard unless the court is busy', () => {
    expect(new PauseGate(() => false).click(true)).toBe(true);
    expect(new PauseGate(() => true).click(true)).toBe(false);
  });

  it('one press pauses once', () => {
    const g = new PauseGate(() => false);
    g.press(340, 60, BOX);
    expect(g.click(false)).toBe(true);
    expect(g.click(false)).toBe(false);
  });
});
