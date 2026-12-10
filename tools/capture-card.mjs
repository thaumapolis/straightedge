/*
 * docs/: the pictures this README and the organisation's front page advertise with.
 *
 * They are captured from the built page through the same `window.straightedge.pose` seam the
 * golden checks drive, with the crank parked and the auto-turn off, so a card cannot show a pose
 * the product does not paint. Re-run after anything that changes the look:
 *
 *   node tools/capture-card.mjs
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { levels } from '../src/levels.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const ANGLES = { 'first-swing': 0.55, 'four-bar': 1.0, 'nearly-straight': 3.77, 'inversor': 0.79 };
const PORTRAIT = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const entry = process.env.PLAYWRIGHT_ENTRY;
const pw = await import(entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright');
const engine = pw.chromium ?? pw.default?.chromium;
mkdirSync(docs, { recursive: true });

async function open (viewport) {
  const browser = await engine.launch();
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href, { waitUntil: 'load' });
  await page.waitForFunction('window.straightedge !== undefined');
  await page.evaluate(() => window.straightedge.dismiss());
  return { browser, page };
}

async function pose (page, id) {
  const level = levels.find((l) => l.id === id);
  await page.evaluate((s) => window.straightedge.pose(s), {
    level: id, knobs: level.solution, theta: ANGLES[id], playing: false,
  });
}

// The card is the sheet alone: what a visitor is there to look at, with no chrome to crop round.
{
  const { browser, page } = await open(DESKTOP);
  await pose(page, 'nearly-straight');
  await page.locator('#paper').screenshot({ path: path.join(docs, 'card.png') });
  await pose(page, 'inversor');
  await page.screenshot({ path: path.join(docs, 'desktop.png') });
  await browser.close();
}
{
  const { browser, page } = await open(PORTRAIT);
  await pose(page, 'inversor');
  await page.screenshot({ path: path.join(docs, 'phone-portrait.png') });
  await browser.close();
}
console.log(`wrote ${path.relative(root, docs)}/card.png, desktop.png, phone-portrait.png`);
