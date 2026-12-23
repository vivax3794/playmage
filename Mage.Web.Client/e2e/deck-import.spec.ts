import { expect, test, type Page } from '@playwright/test';

/**
 * Deck import against a running local server: a pasted list with a typo is fixed and played, and a pasted link
 * is turned away as not a list.
 * Run with MAGE_E2E_REQUIRE_SERVER=1.
 */

const requireServer = process.env.MAGE_E2E_REQUIRE_SERVER === '1';

async function signIn(page: Page, path = '/decks') {
  await page.goto(path);
  await page.getByLabel('Player name').fill(`imp${Date.now() % 100000}`);
  await page.getByRole('button', { name: 'Sit down' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

/** A paste the way the browser delivers it, with the list on the clipboard. */
async function paste(page: Page, text: string, target = 'body') {
  await page.locator(target).first().evaluate((element, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

const sheet = (page: Page) => page.getByRole('dialog', { name: /import a deck/i });

test.describe('deck import', () => {
  test.skip(!requireServer, 'needs the local server (MAGE_E2E_REQUIRE_SERVER=1)');

  test('a pasted list: fix a typo, save and play', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    // ⌘V anywhere on the shelf opens the sheet with the list
    await paste(page, '20 Lightnig Bolt\n40 Mountain\n\nSideboard\n3 Smash to Smithereens');
    await expect(sheet(page)).toBeVisible();
    await expect(page.getByText('1 card needs a look')).toBeVisible({ timeout: 20_000 });

    // focus lands on the card to fix
    await expect(page.getByRole('button', { name: 'Find it' })).toBeFocused();
    await page.getByRole('button', { name: 'Find it' }).click();
    await page.getByRole('button', { name: /^Lightning Bolt/ }).first().click();
    await expect(page.getByText('Every card matched.')).toBeVisible();

    await page.getByLabel('Deck name').fill('Typo Burn');
    await page.getByRole('button', { name: 'Save and play' }).click();
    await page.waitForURL(/\/game\//, { timeout: 60_000 });
    const starter = page.getByRole('dialog', { name: /who starts/i });
    const hand = page.getByRole('dialog', { name: /opening hand/i });
    await starter.or(hand).first().waitFor({ timeout: 60_000 });
    if (await starter.isVisible()) await starter.getByRole('button', { name: 'Play first' }).click();
    await hand.waitFor({ timeout: 60_000 });
    await hand.getByRole('button', { name: /^keep$/i }).click();
    await page.getByRole('button', { name: 'Game menu' }).click();
    await page.getByRole('menuitem', { name: 'Concede' }).click();
    await page.getByRole('button', { name: 'Concede' }).click();
  });

  test('a link is not a list', async ({ page }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByLabel('Deck list').fill('https://moxfield.com/decks/E3zZUHuCBUiC2dExO6wn4A');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });
});
