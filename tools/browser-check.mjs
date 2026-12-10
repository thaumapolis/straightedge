/*
 * Drive the built page and look at it.
 *
 * Everything here is observable from outside: does the onboarding fit and read, does a pointer
 * grab a pivot and change the drawing, is every level actually winnable through the controls a
 * player has, and do the frames still match their baselines. The solver has its own suite; this
 * file is about the page that wraps it, and it fails rather than skips when a browser or a
 * baseline is missing.
 *
 * Frames land in .tmp/shots; baselines in tests/golden. UPDATE_GOLDEN=1 records new ones -- and
 * every recorded frame has to be looked at before it is committed.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureDir, comparePng, goldenDir, listGoldens, readBaseline, shouldUpdate, writeBaseline } from './golden.mjs';
import { levels } from '../src/levels.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(process.argv[2] ?? path.join(root, '.tmp/shots'));
const goldens = goldenDir(root);
const ENGINE = process.env.BROWSER ?? 'chromium';
const RECORD = shouldUpdate();

let checks = 0;
let failures = 0;
function ok (claim, pass, detail) {
  checks += 1;
  if (!pass) failures += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${claim}${detail === undefined ? '' : `: ${detail}`}`);
}
function note (text) {
  console.log(`  -- ${text}`);
}

const DESKTOP = { width: 1280, height: 800 };
const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

const launchOptions = {
  headless: true,
  ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {}),
  env: { ...process.env },
  args: ENGINE === 'chromium' ? ['--allow-file-access-from-files'] : [],
};

async function openBrowser (pw) {
  const engine = pw[ENGINE];
  if (engine === undefined) throw new Error(`Playwright has no engine named ${ENGINE}`);
  return engine.launch(launchOptions);
}

async function openPage (browser, viewport, mobile) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    ...(mobile ? { isMobile: true, hasTouch: true } : {}),
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => note(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') note(`console error: ${m.text()}`);
  });
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href, { waitUntil: 'load' });
  await page.waitForFunction('window.straightedge !== undefined');
  return { context, page };
}

/** Ink on the canvas, counted in the browser. A blank page has exactly one colour. */
async function ink (page) {
  return page.evaluate(() => {
    const canvas = document.getElementById('paper');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set();
    let pen = 0;
    let gate = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      seen.add(`${r >> 4},${g >> 4},${b >> 4}`);
      if (r > 120 && r < 215 && g < 90 && b < 100) pen += 1;
      if (b > 110 && b < 200 && r < 90 && g > 55 && g < 140) gate += 1;
    }
    return { colours: seen.size, pen, gate, pixels: data.length / 4 };
  });
}

async function rectOf (page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (el === null) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
  }, selector);
}

async function frame (page, name) {
  const current = path.join(shots, `${name}.png`);
  await page.screenshot({ path: current });
  const baseline = readBaseline(goldens, name);
  if (RECORD) {
    writeBaseline(goldens, name, await page.screenshot());
    note(`recorded ${name}.png`);
    return;
  }
  if (baseline === null) {
    ok(`${name}: baseline exists`, false, `no tests/golden/${name}.png -- record it with UPDATE_GOLDEN=1 and look at it`);
    return;
  }
  const bad = await comparePng(page, current, path.join(goldens, `${name}.png`));
  ok(`${name}: matches its baseline`, bad === null, bad ?? undefined);
}

const pw = await import(process.env.PLAYWRIGHT_ENTRY ?? 'playwright');
ensureDir(shots);
if (!RECORD && listGoldens(goldens).length === 0) {
  console.log('FAIL no golden baselines committed; the picture is the point of this layer');
  process.exitCode = 1;
} else {
  console.log(`engine ${ENGINE}, page index.html, ${RECORD ? 'recording' : 'comparing'} ${listGoldens(goldens).length || 'new'} baselines`);
}

if (process.exitCode !== 1) {
  const browser = await openBrowser(pw);

  // ---- desktop: onboarding, then the machine ----
  {
    const { page, context } = await openPage(browser, DESKTOP, false);

    console.log('\n== onboarding says what the thing is ==');
    const card = await rectOf(page, '.card');
    const start = await rectOf(page, '#start');
    ok('the welcome card is on screen', card !== null && card.w > 300 && card.h > 120,
      card === null ? 'no .card' : `${Math.round(card.w)}x${Math.round(card.h)}`);
    ok('the welcome card fits the viewport', card !== null && card.x >= 0 && card.y >= 0
      && card.right <= DESKTOP.width + 1 && card.bottom <= DESKTOP.height + 1,
      card === null ? 'no .card' : `right ${Math.round(card.right)} bottom ${Math.round(card.bottom)}`);
    ok('its button is a tap target', start !== null && start.h >= 44, `height ${Math.round(start?.h ?? 0)} px`);
    const words = await page.textContent('.card');
    ok('it says what to do in plain words', /drag/i.test(words) && /crank/i.test(words) && /gate/i.test(words),
      words.replace(/\s+/g, ' ').slice(0, 68));
    await frame(page, 'desktop-welcome');

    await page.click('#start');
    await page.waitForFunction('window.straightedge.state().welcomeHidden === true');

    console.log('\n== the sheet paints a mechanism, not a rectangle ==');
    const painted = await ink(page);
    ok('the canvas is drawn on', painted.colours > 40, `${painted.colours} distinct tones`);
    ok('the pen ribbon is crimson on the paper', painted.pen > 200, `${painted.pen} pen pixels`);
    ok('the gates are drawn', painted.gate > 60, `${painted.gate} gate pixels`);

    console.log('\n== dragging a dashed pivot moves the ground pin ==');
    const before = await page.evaluate(() => window.straightedge.state());
    const knob = before.knobs.O;
    ok('level one starts unsolved, so there is something to do', !before.solved,
      `${before.hits.filter(Boolean).length} of ${before.gates} gates met`);

    const pivotScreen = await page.evaluate(() => {
      const box = { x0: -11, x1: 8, y0: -6.5, y1: 6.5 };
      const canvas = document.getElementById('paper');
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const pad = Math.max(26, Math.min(w, h) * 0.09);
      const scale = Math.min((w - 2 * pad) / (box.x1 - box.x0), (h - 2 * pad) / (box.y1 - box.y0));
      const ox = (w - (box.x1 - box.x0) * scale) / 2;
      const oy = (h - (box.y1 - box.y0) * scale) / 2;
      const k = window.straightedge.state().knobs.O;
      return { x: ox + (k.x - box.x0) * scale, y: oy + (box.y1 - k.y) * scale };
    });
    const box = await page.evaluate(() => {
      const r = document.getElementById('paper').getBoundingClientRect();
      return { x: r.x, y: r.y };
    });
    await page.mouse.move(box.x + pivotScreen.x, box.y + pivotScreen.y);
    await page.mouse.down();
    await page.mouse.move(box.x + pivotScreen.x + 110, box.y + pivotScreen.y - 60, { steps: 8 });
    await page.mouse.up();
    const dragged = await page.evaluate(() => window.straightedge.state());
    ok('the knob followed the pointer', Math.hypot(dragged.knobs.O.x - knob.x, dragged.knobs.O.y - knob.y) > 1.5,
      `pivot moved ${(10 * Math.hypot(dragged.knobs.O.x - knob.x, dragged.knobs.O.y - knob.y)).toFixed(0)} mm`);
    ok('and the readout is still honest about the reach', /pen stays 3\.50 cm/.test(dragged.readout.join(' ')),
      dragged.readout.join(' | '));
    await frame(page, 'desktop-level1-dragged');

    console.log('\n== grabbing the crank turns the machine by hand ==');
    await page.evaluate(() => window.straightedge.pose({ level: 'first-swing', theta: 0, playing: true }));
    const handle = await page.evaluate(() => {
      const canvas = document.getElementById('paper');
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const box = { x0: -11, x1: 8, y0: -6.5, y1: 6.5 };
      const pad = Math.max(26, Math.min(w, h) * 0.09);
      const scale = Math.min((w - 2 * pad) / (box.x1 - box.x0), (h - 2 * pad) / (box.y1 - box.y0));
      const ox = (w - (box.x1 - box.x0) * scale) / 2;
      const oy = (h - (box.y1 - box.y0) * scale) / 2;
      const pivot = window.straightedge.state().knobs.O;
      // theta 0 puts the crank handle one radius along +x from the pivot, and the radius is 2.2.
      return { x: ox + (pivot.x + 2.2 - box.x0) * scale, y: oy + (box.y1 - pivot.y) * scale };
    });
    await page.mouse.move(box.x + handle.x, box.y + handle.y);
    await page.mouse.down();
    await page.mouse.move(box.x + handle.x, box.y + handle.y - 90, { steps: 6 });
    await page.mouse.up();
    const scrubbed = await page.evaluate(() => window.straightedge.state());
    ok('the crank stopped auto-turning when grabbed', scrubbed.playing === false, `playing ${scrubbed.playing}`);
    ok('and the handle dragged the crank round', Math.abs(scrubbed.theta - Math.PI / 2) < 0.35,
      `theta ${(scrubbed.theta * 180 / Math.PI).toFixed(0)} deg, expected about 90`);

    console.log('\n== every level is winnable through the real geometry ==');
    // The solutions come from src/levels.js, the same table the page is built from, so a level
    // cannot pass here by agreeing with a copy of its own answer. The angles are chosen where each
    // ribbon is well into its stroke, so a frame cannot record a pen parked on a single point.
    const angles = { 'first-swing': 0.55, 'four-bar': 1.0, 'nearly-straight': 3.77, 'inversor': 0.79 };
    for (const lv of levels) {
      await page.evaluate((s) => window.straightedge.pose(s), { level: lv.id, knobs: lv.solution, theta: angles[lv.id] });
      const won = await page.evaluate(() => window.straightedge.state());
      ok(`${lv.id}: the solved pivots set the line`, won.solved,
        `${won.hits.filter(Boolean).length} of ${won.gates} gates met`);
      ok(`${lv.id}: the ribbon is on the paper`, won.covered > 0.4,
        `${Math.round(100 * won.covered)}% of the turn assembles`);
      await frame(page, `desktop-${lv.id}`);
    }

    console.log('\n== a jam is painted, not left blank ==');
    const jammed = await page.evaluate(() => {
      const s = window.straightedge;
      s.pose({ level: 'inversor', knobs: { C: { x: 1.1, y: 1.1 } }, theta: Math.PI });
      return s.state();
    });
    ok('the crank does reach an angle it cannot assemble at', jammed.covered < 0.99,
      `${Math.round(100 * jammed.covered)}% of the turn assembles`);
    const jamInk = await ink(page);
    ok('the frame is not blank while jammed', jamInk.colours > 40, `${jamInk.colours} distinct tones`);
    await frame(page, 'desktop-jam');

    await context.close();
  }

  // ---- phone: touch reaches the app, and the layout keeps its promises ----
  for (const [name, viewport] of [['portrait', PORTRAIT], ['landscape', LANDSCAPE]]) {
    const { page, context } = await openPage(browser, viewport, true);
    console.log(`\n== phone ${name} ${viewport.width}x${viewport.height} ==`);
    ok('the device reports a coarse pointer', await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollHeight,
      inner: window.innerHeight,
      width: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    ok('nothing scrolls off the phone', overflow.scroll <= overflow.inner + 1 && overflow.width <= overflow.innerWidth + 1,
      `scroll ${overflow.scroll}/${overflow.inner}, width ${overflow.width}/${overflow.innerWidth}`);

    const card = await rectOf(page, '.card');
    ok('the card fits the phone screen', card !== null && card.x >= -0.5 && card.y >= -0.5
      && card.right <= viewport.width + 1 && card.bottom <= viewport.height + 1,
      card === null ? 'no .card' : `${Math.round(card.w)}x${Math.round(card.h)} in ${viewport.width}x${viewport.height}`);
    await frame(page, `phone-${name}-welcome`);

    // A tap is the only way in on a phone: this proves touch reaches the app at all.
    await page.touchscreen.tap(viewport.width / 2, Math.min(viewport.height - 30, card.y + card.h - 24));
    const tapped = await page.evaluate(() => window.straightedge.state());
    ok('a tap on the button starts the game', tapped.welcomeHidden, `welcomeHidden ${tapped.welcomeHidden}`);

    const footer = await rectOf(page, 'footer');
    ok('the footer sits inside the screen', footer !== null && footer.bottom <= viewport.height + 1,
      `bottom ${Math.round(footer?.bottom ?? 0)} of ${viewport.height}`);
    const buttons = await page.evaluate(() => [...document.querySelectorAll('footer button')].map((b) => ({
      label: b.textContent.trim(),
      h: Math.round(b.getBoundingClientRect().height),
      w: Math.round(b.getBoundingClientRect().width),
    })));
    const small = buttons.filter((b) => b.h < 44 || b.w < 40);
    ok('every control is a tap target', small.length === 0, small.map((b) => `${b.label} ${b.w}x${b.h}`).join(', ') || `${buttons.length} controls`);

    const canvas = await rectOf(page, '#paper');
    ok('the drawing still has room to be seen', canvas !== null && canvas.w > viewport.width * 0.8
      && canvas.h > Math.min(viewport.height * 0.45, 300), `${Math.round(canvas?.w ?? 0)}x${Math.round(canvas?.h ?? 0)}`);
    const painted = await ink(page);
    ok('the phone paints the mechanism too', painted.colours > 40 && painted.pen > 100,
      `${painted.colours} tones, ${painted.pen} pen pixels`);
    await frame(page, `phone-${name}-play`);
    await context.close();
  }

  await browser.close();
}

console.log(`\n${checks - failures}/${checks} browser checks passed`);
// process.exitCode and not process.exit: a hard exit has been measured truncating piped stdout.
process.exitCode = failures === 0 ? 0 : 1;
