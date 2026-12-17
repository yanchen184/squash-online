export type CourtThemeId = 'club' | 'glass';

export interface CourtTheme {
  id: CourtThemeId;
  label: string;
  floorTexture: string;
  wallTexture: string | null;
  backdrop: string;
  lineColor: number;
  tinColor: number;
  wallTint: number;
  glassTint: number;
  glassOpacity: number;
  /** 哪些牆是玻璃（看得到後面的觀眾） */
  glassWalls: { left: boolean; right: boolean; back: boolean; front: boolean };
  background: number;
  fog: number;
  ambient: number;
  keyLight: number;
  /** 觀眾分布：每側排數，0 表示該側沒有觀眾 */
  crowdRows: { left: number; right: number };
  beams: boolean;
  pendantLamps: boolean;
}

export const COURT_THEMES: Record<CourtThemeId, CourtTheme> = {
  club: {
    id: 'club',
    label: '木地板俱樂部',
    floorTexture: 'court/club-floor.webp',
    wallTexture: 'court/club-wall.webp',
    backdrop: 'court/club-backdrop.webp',
    lineColor: 0xd8342c,
    tinColor: 0xd8342c,
    wallTint: 0xfff6e8,
    glassTint: 0xcfe9f2,
    glassOpacity: 0.12,
    glassWalls: { left: true, right: false, back: true, front: false },
    background: 0x2a1d16,
    fog: 0x2a1d16,
    ambient: 0.9,
    keyLight: 2.2,
    crowdRows: { left: 3, right: 0 },
    beams: false,
    pendantLamps: true,
  },
  glass: {
    id: 'glass',
    label: '玻璃展示場',
    floorTexture: 'court/glass-floor.webp',
    wallTexture: null,
    backdrop: 'court/glass-backdrop.webp',
    lineColor: 0xf4f7ff,
    tinColor: 0x7b4dff,
    wallTint: 0xffffff,
    glassTint: 0xb9d8ff,
    glassOpacity: 0.1,
    glassWalls: { left: true, right: true, back: true, front: true },
    background: 0x070b1c,
    fog: 0x070b1c,
    ambient: 0.55,
    keyLight: 2.6,
    crowdRows: { left: 5, right: 5 },
    beams: true,
    pendantLamps: false,
  },
};
