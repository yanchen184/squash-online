import { expect, type Page } from '@playwright/test';

/** The versus card shows before every AI match; Enter skips its countdown. */
export async function skipVersus(page: Page): Promise<void> {
  const card = page.getByTestId('versus');
  await expect(card).toBeVisible();
  await card.press('Enter');
  await expect(card).toBeHidden();
}
