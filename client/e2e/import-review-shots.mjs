// Captures the deck import surfaces for design review: node e2e/import-review-shots.mjs
// (dev server and game server running)
import { chromium } from '@playwright/test';

const base = process.env.BASE ?? 'http://localhost:5173';
const out = new URL('../.impeccable/review/', import.meta.url).pathname;
const tablet = process.env.TABLET === '1';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: tablet ? { width: 1024, height: 768 } : { width: 1440, height: 900 }, colorScheme: 'dark' });
const shot = async (name) => {
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const decoded = Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
    await Promise.race([decoded, new Promise((resolve) => setTimeout(resolve, 4000))]);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}${tablet ? 'mobile-' : ''}import-${name}.png` });
  console.log('shot', name);
};
await page.goto(`${base}/login`);
await page.getByLabel('Player name').fill(`imp${Date.now() % 10000}`);
await page.getByRole('button', { name: 'Sit down' }).click();
await page.waitForURL((url) => !url.pathname.startsWith('/login'));
await page.goto(`${base}/decks`);
await shot('01-empty-shelf');

await page.getByRole('button', { name: 'Import', exact: true }).click();
await shot('02-input');
await page.getByLabel('Deck list').fill("Commander\n1 Atraxa, Praetors' Voice (2X2) 190\n\nDeck\n1 Sol Ring (CMR) 472\n1 Arcane Signet (ELD) 331\n1 Lightnig Bolt\n1 Cultivate\n95 Forest\n\nMaybeboard\n1 Doubling Season");
await shot('03-input-recognized');
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByText('1 card needs a look').waitFor({ timeout: 20_000 });
await shot('04-preview-fix');
await page.getByRole('button', { name: 'Find it' }).click();
await page.getByRole('button', { name: /^Lightning Bolt/ }).first().waitFor({ timeout: 20_000 });
await shot('05-preview-alternates');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');

await page.goto(`${base}/decks`);
// something importable dragged over the shelf
await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Your decks' }) }).first().evaluate((element) => {
  const data = new DataTransfer();
  data.setData('text/plain', '4 Lightning Bolt');
  element.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true, cancelable: true }));
  element.dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }));
});
await shot('06-drop-target');

await browser.close();
