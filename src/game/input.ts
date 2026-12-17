/** A local input device. `read` returns the sim input bits (`src/sim/input.ts`) for one simulation tick. */
export interface InputSource {
  attach(): void;
  detach(): void;
  read(): number;
}

/** Keyboard and touch together: the bits of every source are OR-ed, so any session reads one value per tick. */
export class CombinedInput implements InputSource {
  constructor(private readonly sources: readonly InputSource[]) {}

  attach(): void {
    for (const s of this.sources) s.attach();
  }

  detach(): void {
    for (const s of this.sources) s.detach();
  }

  read(): number {
    let bits = 0;
    for (const s of this.sources) bits |= s.read();
    return bits;
  }
}
