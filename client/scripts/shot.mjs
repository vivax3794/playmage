#!/usr/bin/env node
/**
 * Screenshots of our own scenes: starts the dev server, opens a page, optionally clicks and hovers, saves a PNG and
 * stops the server.
 *
 *   node scripts/shot.mjs <path> <out.png> [options]
 *
 *   --size WxH        viewport, default 1600x900
 *   --wait MS         wait after loading, default 3000
 *   --click SELECTOR  click, then wait 700 ms; repeatable, in order
 *   --hover SELECTOR  hover last, then wait 800 ms
 *   --force           hover even where something covers the target
 *
 * Selectors are Playwright's: CSS, `text=See the board`, `role=tab[name="Looks"]`. Example:
 *
 *   node scripts/shot.mjs '/dev/capture?id=board-busy' out.png --click 'role=button[name="Game menu"]'
 *
 * Chromium comes from $CHROMIUM, else `chromium` on the PATH.
 */
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    size: { type: 'string', default: '1600x900' },
    wait: { type: 'string', default: '3000' },
    click: { type: 'string', multiple: true, default: [] },
    hover: { type: 'string' },
    force: { type: 'boolean', default: false },
  },
});
const [path, out] = positionals;
if (!path || !out) {
  console.error('usage: node scripts/shot.mjs <path> <out.png> [--size WxH] [--wait ms] [--click sel]… [--hover sel] [--force]');
  process.exit(2);
}
const [width, height] = values.size.split('x').map(Number);
const executablePath = process.env.CHROMIUM ?? execFileSync('which', ['chromium'], { encoding: 'utf8' }).trim();

const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => console.log('pageerror', error.message));
  page.on('console', (message) => message.type() === 'error' && console.log('console', message.text().slice(0, 200)));
  await page.goto(new URL(path, server.resolvedUrls.local[0]).href);
  await page.waitForTimeout(Number(values.wait));
  for (const selector of values.click) {
    await page.locator(selector).first().click();
    await page.waitForTimeout(700);
  }
  if (values.hover) {
    await page.locator(values.hover).first().hover({ force: values.force });
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
  await server.close();
}
