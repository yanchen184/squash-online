export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Decides whether a click on the pause button pauses. Only a deliberate press counts: it must start inside the
 * button's own box while no finger is down on the court, and the click must follow that press.
 * Chromium's touch adjustment sends a fingertip press that lands beside a button to the button, with the finger's
 * real coordinates; checking the coordinates against the box drops those presses.
 */
export class PauseGate {
  private armed = false;

  /** `busy` is true while a finger is down on the court (a tap or a pull in progress). */
  constructor(private readonly busy: () => boolean) {}

  /** Every press on the page; `box` is the pause button's box when the press went to the button, else null. */
  press(x: number, y: number, box: Box | null): void {
    this.armed = box !== null && !this.busy() && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  }

  /** The button's click; `keyboard` is true for Enter or Space, which come without a press. Returns true to pause. */
  click(keyboard: boolean): boolean {
    const ok = (keyboard || this.armed) && !this.busy();
    this.armed = false;
    return ok;
  }
}
