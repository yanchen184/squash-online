import { expect, type Page } from '@playwright/test';

/** The versus card shows before every AI match. Enter skips its countdown; `tap` skips it by touch, which keeps the touch control scheme (a key press switches play to keyboard). */
export async function skipVersus(page: Page, how: 'key' | 'tap' = 'key'): Promise<void> {
  const card = page.getByTestId('versus');
  await expect(card).toBeVisible();
  if (how === 'tap') await card.tap();
  else await card.press('Enter');
  await expect(card).toBeHidden();
}
