export interface Palette {
  readonly id: 'maple' | 'glass';
  readonly name: string;
  readonly sky: number;
  readonly floor: number;
  readonly floorAlt: number;
  readonly frontWall: number;
  readonly sideWall: number;
  readonly sideOpacity: number;
  readonly backGlass: number;
  readonly glassFrame: number;
  readonly line: number;
  readonly tin: number;
  readonly ball: number;
  readonly ring: number;
  readonly ringActive: number;
  readonly light: number;
  readonly ambient: number;
  readonly opponentShirt: number;
}

export const PALETTES: readonly Palette[] = [
  {
    id: 'maple',
    name: '楓木俱樂部',
    sky: 0x2b2420,
    floor: 0xd9b27c,
    floorAlt: 0xcfa56d,
    frontWall: 0xf3ede2,
    sideWall: 0xeee6d8,
    sideOpacity: 0.92,
    backGlass: 0xbfd8d6,
    glassFrame: 0x8f9499,
    line: 0xb3262d,
    tin: 0x8a8f96,
    ball: 0x1c1c1e,
    ring: 0x3b6e8f,
    ringActive: 0x1f9d55,
    light: 0xfff1dc,
    ambient: 0x8a7766,
    opponentShirt: 0x4b5563,
  },
  {
    id: 'glass',
    name: '玻璃展館',
    sky: 0x0d1420,
    floor: 0x3a4658,
    floorAlt: 0x354152,
    frontWall: 0xdbe7f2,
    sideWall: 0x9fc4e0,
    sideOpacity: 0.32,
    backGlass: 0x9fc4e0,
    glassFrame: 0xc8d6e5,
    line: 0xf2b134,
    tin: 0x5b6b80,
    ball: 0xf8fafc,
    ring: 0x7dd3fc,
    ringActive: 0x4ade80,
    light: 0xe6f0ff,
    ambient: 0x4d5d78,
    opponentShirt: 0xa1a1aa,
  },
];

/** Shirt colours the player can choose from. */
export const SHIRTS: readonly { readonly name: string; readonly color: number }[] = [
  { name: '珊瑚', color: 0xe4572e },
  { name: '海軍', color: 0x2563eb },
  { name: '翡翠', color: 0x0f9d76 },
  { name: '芥末', color: 0xd4a017 },
  { name: '紫羅蘭', color: 0x7c3aed },
];

export function paletteById(id: string | null): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!;
}
