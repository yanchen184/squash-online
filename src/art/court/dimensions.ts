/** 國際單打壁球場尺寸（公尺）。座標：前牆在 z=0，後牆在 z=LENGTH，x 置中，y 向上。 */
export const COURT = {
  LENGTH: 9.75,
  WIDTH: 6.4,
  FRONT_OUT: 4.57,
  BACK_OUT: 2.13,
  SERVICE_LINE: 1.78,
  TIN: 0.48,
  SHORT_LINE: 5.44,
  SERVICE_BOX: 1.6,
  LINE_WIDTH: 0.05,
} as const;

/** 球員 sprite 每公尺對應的像素數（原圖站姿約 410 px × 0.55 ≈ 225 px ≈ 1.78 m） */
export const SPRITE_PIXELS_PER_METER = 126;

/** 像素角色的每公尺像素數：站姿約 296 px，對齊舊幀表站姿約 245 px 在 126 px/m 下的身高 */
export const PIXEL_SPRITE_PIXELS_PER_METER = 152;
