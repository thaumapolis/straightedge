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
import { levels, viewOf } from '../src/levels.js';
import { encode } from '../src/link.js';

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
const COMPACT = { width: 667, height: 375 };
const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

const launchOptions = {
  headless: true,
  ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {}),
  env: { ...process.env },
  args: ENGINE === 'chromium' ? ['--allow-file-access-from-files'] : [],
};

// Anything whose own box is smaller than its content. A footer clipped at the screen edge reads
// as a clean layout to a bottom-vs-innerHeight assertion: the box is on screen, its lines are not.
async function clippedInFooter (page) {
  return page.evaluate(() => [...document.querySelectorAll('footer, #rack, .controls, #readout')]
    .filter((e) => e.scrollHeight - e.clientHeight > 2 || e.scrollWidth - e.clientWidth > 2)
    .map((e) => `${e.id || e.className} ${e.scrollHeight}x${e.scrollWidth} in ${e.clientHeight}x${e.clientWidth}`));
}

async function openBrowser (pw) {
  const engine = pw[ENGINE] ?? pw.default?.[ENGINE];
  if (engine === undefined) throw new Error(`Playwright exposes no engine named ${ENGINE}`);
  return engine.launch(launchOptions);
}

// `hash` opens the page as an address that already carries something, which is the only way to see
// what a player meets when they follow a link rather than typing a URL.
async function openPage (browser, viewport, mobile, hash = '') {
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
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href + hash, { waitUntil: 'load' });
  await page.waitForFunction('window.straightedge !== undefined');
  return { context, page };
}

/** Ink on the canvas, counted in the browser. A blank page has exactly one colour. */
/**
 * Wait for a painted frame, so a read below sees ink rather than the blank the last resize left.
 *
 * Setting canvas.width clears the bitmap, and a fit() driven by a ResizeObserver can land between
 * the pose an evaluate just took and the getImageData that follows it. The rAF loop redraws a frame
 * later, so the frame to read is the second one.
 */
async function repainted (page) {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function ink (page) {
  await repainted(page);
  return page.evaluate(() => {
    const canvas = document.getElementById('paper');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set();
    let pen = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      seen.add(`${r >> 4},${g >> 4},${b >> 4}`);
      if (r > 120 && r < 215 && g < 90 && b < 100) pen += 1;
    }
    return { colours: seen.size, pen, pixels: data.length / 4 };
  });
}

/**
 * Where the page will draw a world point on the canvas, in CSS pixels.
 *
 * The check needs this to put a fingertip on a pivot and to look for a gate where one belongs.
 * It reads the box out of src/levels.js rather than repeating the numbers, so a level re-cropped
 * for composition moves the check with it instead of silently missing.
 */
async function screenOf (page, box, x, y) {
  return page.evaluate(({ box, x, y }) => {
    const canvas = document.getElementById('paper');
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pad = Math.max(26, Math.min(w, h) * 0.09);
    const scale = Math.min((w - 2 * pad) / (box.x1 - box.x0), (h - 2 * pad) / (box.y1 - box.y0));
    const ox = (w - (box.x1 - box.x0) * scale) / 2;
    const oy = (h - (box.y1 - box.y0) * scale) / 2;
    return { x: ox + (x - box.x0) * scale, y: oy + (box.y1 - y) * scale, scale };
  }, { box, x, y });
}

/**
 * Ink of one colour family inside a small box at each spot, so "the gate is drawn" is checked at
 * the gate and not somewhere the same hue happens to appear.
 */
async function inkIn (page, spots, kind) {
  await repainted(page);
  return page.evaluate(({ spots, kind }) => {
    const canvas = document.getElementById('paper');
    const dpr = canvas.width / canvas.clientWidth;
    const ctx = canvas.getContext('2d');
    const wants = {
      gate: (r, g, b) => (b > 100 && r < 110 && g > 40 && g < 150) || (g > 100 && r < 110 && b > 60 && b < 150),
      pen: (r, g, b) => r > 120 && r < 215 && g < 90 && b < 100,
      // Steel is cool grey and paper is warm, so blue-green above red is the bar and not the sheet.
      steel: (r, g, b) => r > 120 && g > 130 && b > r + 6 && b - r < 60,
    };
    const want = wants[kind];
    return spots.map((spot) => {
      const r = Math.round(22 * dpr);
      const { data } = ctx.getImageData(Math.round(spot.x * dpr) - r, Math.round(spot.y * dpr) - r, 2 * r, 2 * r);
      let hits = 0;
      for (let i = 0; i < data.length; i += 4) if (want(data[i], data[i + 1], data[i + 2])) hits += 1;
      return hits;
    });
  }, { spots, kind });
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
  const baseline = readBaseline(goldens, `${name}.png`);
  if (RECORD) {
    writeBaseline(goldens, `${name}.png`, await page.screenshot());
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

// An absolute path is not a valid ESM specifier on its own, and playwright-core's index hands
// its engines out on `default` because it is CommonJS.
const entry = process.env.PLAYWRIGHT_ENTRY;
const pw = await import(entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright');
ensureDir(shots);
// Without baselines this layer would compare nothing and still print a pass, so the absence is
// itself a failed check and the run stops there.
const baselines = listGoldens(goldens);
let blocked = false;
if (!RECORD && baselines.length === 0) {
  ok('golden baselines exist to compare against', false,
    `nothing in ${path.relative(root, goldens)} -- record with UPDATE_GOLDEN=1 and look at every frame`);
  blocked = true;
} else {
  console.log(`engine ${ENGINE}, page index.html, ${RECORD ? 'recording' : `comparing ${baselines.length}`} baselines`);
}

if (!blocked) {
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
    // The arrival claim is checked as state, and the picture is taken with the crank held: the
    // overlay is translucent, so a welcome frame of a turning crank is a different picture every
    // run, which is the one kind of red that teaches nobody anything.
    ok('a fresh page opens with the crank already turning',
      await page.evaluate(() => window.straightedge.state().playing));
    await page.evaluate(() => window.straightedge.park(0.9));
    await frame(page, 'desktop-welcome');

    await page.click('#start');
    await page.waitForFunction('window.straightedge.state().welcomeHidden === true');

    console.log('\n== the sheet paints a mechanism, not a rectangle ==');
    const painted = await ink(page);
    ok('the canvas is drawn on', painted.colours > 40, `${painted.colours} distinct tones`);
    ok('the pen ribbon is crimson on the paper', painted.pen > 200, `${painted.pen} pen pixels`);
    const gateSpots = await Promise.all(
      levels[0].gates.map((g) => screenOf(page, viewOf(levels[0]), g.x, g.y)),
    );
    const gateInk = await inkIn(page, gateSpots, 'gate');
    ok('a gate is painted at every gate position', gateInk.every((n) => n > 20),
      `ink at the ${gateInk.length} gates: ${gateInk.join(', ')} pixels`);

    console.log('\n== dragging a dashed pivot moves the ground pin ==');
    const before = await page.evaluate(() => window.straightedge.state());
    const knob = before.knobs.O;
    ok('level one starts unsolved, so there is something to do', !before.solved,
      `${before.hits.filter(Boolean).length} of ${before.gates} gates met`);

    const first = levels[0];
    const pivotScreen = await screenOf(page, viewOf(first), knob.x, knob.y);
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
    ok('and the readout still reports the reach that makes it a circle', /pen stays: 3\.50 cm from the pivot/.test(dragged.readout.join(' ')),
      dragged.readout.join(' | '));
    // Park the crank before the frame, keeping the pivot this check just dragged. The auto-turn
    // is driven by the wall clock, so a frame taken mid-turn is a different picture on a loaded
    // runner -- which is how this baseline failed once and passed the next run unchanged.
    await page.evaluate((knobs) => window.straightedge.pose({ level: 'first-swing', knobs, theta: 0.55, playing: false }), dragged.knobs);
    await frame(page, 'desktop-level1-dragged');

    console.log('\n== grabbing the crank turns the machine by hand ==');
    await page.evaluate(() => window.straightedge.pose({ level: 'first-swing', theta: 0, playing: true }));
    // pose() puts the pivot back where the level starts, so the handle is measured from there and
    // not from the pivot the last check dragged to.
    const parked = await page.evaluate(() => window.straightedge.state().knobs.O);
    const crankRadius = first.build(first.start).find((part) => part.kind === 'drive').radius;
    const handle = await screenOf(page, viewOf(first), parked.x + crankRadius, parked.y);
    const pivotSpot = await screenOf(page, viewOf(first), parked.x, parked.y);
    await page.mouse.move(box.x + handle.x, box.y + handle.y);
    await page.mouse.down();
    // Take the handle to directly above the pivot, one crank radius away: that pose is 90 deg by
    // definition, so the angle read back is a measurement and not a tolerance around a guess.
    await page.mouse.move(box.x + pivotSpot.x, box.y + pivotSpot.y - crankRadius * pivotSpot.scale, { steps: 8 });
    await page.mouse.up();
    const scrubbed = await page.evaluate(() => window.straightedge.state());
    ok('the crank stopped auto-turning when grabbed', scrubbed.playing === false, `playing ${scrubbed.playing}`);
    ok('and the handle dragged the crank to the angle under the finger',
      Math.abs(scrubbed.theta - Math.PI / 2) < 0.05,
      `theta ${(scrubbed.theta * 180 / Math.PI).toFixed(1)} deg, expected 90.0`);

    console.log('\n== every level is winnable through the real geometry ==');
    // The solutions come from src/levels.js, the same table the page is built from, so a level
    // cannot pass here by agreeing with a copy of its own answer. The angles are chosen where each
    // ribbon is well into its stroke, so a frame cannot record a pen parked on a single point.
    const angles = { 'first-swing': 0.55, 'four-bar': 1.0, 'nearly-straight': 3.77, 'inversor': 0.79, 'cut-your-own': 2.1 };
    for (const lv of levels) {
      await page.evaluate((s) => window.straightedge.pose(s), { level: lv.id, knobs: lv.solution, theta: angles[lv.id] });
      const won = await page.evaluate(() => window.straightedge.state());
      ok(`${lv.id}: the solved pivots set the line`, won.solved,
        `${won.hits.filter(Boolean).length} of ${won.gates} gates met`);
      ok(`${lv.id}: the ribbon is on the paper`, won.covered > 0.4,
        `${Math.round(100 * won.covered)}% of the turn assembles`);
      if (lv.readout === 'inversor') {
        // The inverse of a circle through the centre of inversion is a line exactly, so a solved
        // sheet has to be able to say so in its own units -- and the number has to be huge.
        const ratio = /off true: 1 part in ([\d,]+)/.exec(won.readout.join(' '));
        ok('inversor: the readout reports the straightness it measured',
          ratio !== null && Number(ratio[1].replace(/,/g, '')) > 1e9, won.readout.join(' | '));
      }
      await frame(page, `desktop-${lv.id}`);
    }

    console.log('\n== the rack cuts bars, and the sheet decides ==');
    {
      const rackLevel = levels.find((l) => l.rack !== undefined);
      ok('a level is defined where the player cuts the bars', rackLevel !== undefined);

      await page.evaluate(() => window.straightedge.pose({ level: 'first-swing' }));
      ok('the rack stays hidden while the kit is fixed',
        await page.evaluate(() => document.getElementById('rack').hidden));
      ok('and so does the share button, because nothing has been cut yet',
        await page.evaluate(() => document.getElementById('share').hidden));

      const posed = { level: rackLevel.id, knobs: rackLevel.start, theta: 0.9 };
      await page.evaluate((s) => window.straightedge.pose(s), posed);
      const shown = await page.evaluate(() => ({
        hidden: document.getElementById('rack').hidden,
        sliders: document.querySelectorAll('#rack input[type=\"range\"]').length,
        labels: [...document.querySelectorAll('#rack .rack-item label')].map((n) => n.textContent),
      }));
      ok('the rack shows one slider per bar', shown.hidden === false && shown.sliders === rackLevel.rack.length,
        `${shown.sliders} sliders: ${shown.labels.join(' | ')}`);
      const targets = await page.evaluate(() => [...document.querySelectorAll('#rack input[type=\"range\"]')]
        .map((i) => Math.min(i.getBoundingClientRect().width, i.getBoundingClientRect().height)));
      // The length is checked inside the assertion: an empty list passes every(), and a rack of no
      // sliders is exactly the failure that would otherwise be reported green.
      ok('every slider is a tap target on the finger-size scale',
        targets.length === rackLevel.rack.length && targets.every((d) => d >= 44),
        `${targets.length} sliders at ${targets.map((d) => d.toFixed(0)).join('/')} px`);

      // The frame a player arrives in, which every other rack frame is a pose away from: the rack
      // at the lengths the sheet hands them, and not yet won.
      const arrival = await page.evaluate(() => window.straightedge.state());
      ok('the sheet hands over the rack at the lengths it starts with',
        rackLevel.rack.every((b) => arrival.knobs[b.key] === rackLevel.start[b.key]),
        `${rackLevel.rack.map((b) => `${b.key} ${arrival.knobs[b.key]}`).join(', ')}`);
      ok('and arrives short of the line, so there is something to do',
        arrival.solved === false && arrival.hits.filter(Boolean).length < arrival.gates,
        `${arrival.hits.filter(Boolean).length} of ${arrival.gates} gates met`);
      await frame(page, 'desktop-rack-start');

      // Keyboard steps, so the control is checked as an input and not as a picture of one: five
      // steps of 0.1 cm on the coupler has to move the machine, the number, and the ribbon.
      const coupler = page.locator('#rack .rack-item').nth(1).locator('input');
      await coupler.focus();
      const before = await page.evaluate(() => window.straightedge.state());
      for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
      const after = await page.evaluate(() => window.straightedge.state());
      ok('the coupler slider is keyboard operable', Math.abs(after.knobs.coupler - before.knobs.coupler - 0.5) < 1e-9,
        `${before.knobs.coupler} to ${after.knobs.coupler} cm`);
      ok('and moving it changes the curve the page measures', before.readout.join(' ') !== after.readout.join(' '),
        `${before.readout.join(' | ')}  ->  ${after.readout.join(' | ')}`);

      // The whole point of the sheet: a rig can cross every gate and still not count, because the
      // drawing does not fit on the paper. 1.6 / 11.0 / 6.5 is one of those, measured over the rack.
      const overflow = await page.evaluate((knobs) => {
        window.straightedge.pose({ level: 'cut-your-own', knobs, theta: 0.9 });
        return window.straightedge.state();
      }, { crank: 1.6, coupler: 11.0, rocker: 6.5 });
      ok('a rig that crosses every gate but hangs off the sheet is not a win',
        overflow.hits.every(Boolean) && overflow.offSheet > 0 && overflow.solved === false,
        `${overflow.hits.filter(Boolean).length} gates, ${overflow.offSheet.toFixed(2)} cm past the edge`);
      await frame(page, 'desktop-rack-off-sheet');

      await page.evaluate((s) => window.straightedge.pose(s), { ...posed, knobs: rackLevel.solution });
      const cut = await page.evaluate(() => window.straightedge.state());
      ok('the answer wins with the whole rig on the paper', cut.solved && cut.offSheet === 0,
        `${cut.hits.filter(Boolean).length} gates, ${cut.offSheet.toFixed(2)} cm off`);
      ok('and it prints the straightness it reached, flatter than sheet 3',
        /flattest 4 cm: 0?\.0\d+ mm/.test(cut.readout.join(' ')), cut.readout.join(' | '));
      await frame(page, 'desktop-rack-solved');
    }

    console.log('\n== a jam is painted, not left blank ==');
    const jammed = await page.evaluate(() => {
      const s = window.straightedge;
      s.pose({ level: 'inversor', knobs: { C: { x: 1.1, y: 1.1 } }, theta: Math.PI });
      return { state: s.state(), drawing: s.drawing() };
    });
    ok('the crank does reach an angle it cannot assemble at', jammed.state.covered < 0.99,
      `${Math.round(100 * jammed.state.covered)}% of the turn assembles`);
    ok('the frame still draws a machine, at the nearest angle that assembles',
      jammed.drawing.posed && jammed.drawing.jammed,
      `posed ${jammed.drawing.posed}, jammed ${jammed.drawing.jammed}`);
    // Steel where each joint stands. A whole-frame tone count passed this frame while nothing of
    // the rig was drawn, because paper, grid and gates have far more than forty tones between them.
    const joints = await Promise.all(Object.values(jammed.drawing.pose)
      .map((q) => screenOf(page, jammed.drawing.box, q.x, q.y)));
    const steel = await inkIn(page, joints, 'steel');
    ok('steel is drawn at every joint on the paper', steel.every((h) => h > 10),
      `worst ${Math.min(...steel)} steel pixels across ${joints.length} joints`);
    // The same frame is where the readout used to print a straightness ratio for a pen that was
    // tracing a circle: the swing is the honest number until the line exists.
    const said = jammed.state.readout.join(' ');
    ok('and the readout claims no line while the pen is still on a circle',
      !said.includes('off true') && said.includes('not a line yet'), said);
    await frame(page, 'desktop-jam');

    await context.close();
  }

  // ---- a rig that arrives by link ----
  // The one part of the page that starts somewhere other than the first sheet, and the only claim
  // here that could be faked by an author: "send someone your rig" is easy to draw and hard to make
  // true, because the flatness has to be measured again where the link lands rather than carried in
  // it. So the checks below open a URL and ask what arrived.
  {
    const sheet = levels.find((l) => l.rack !== undefined);
    const rig = `#${encode(sheet.rack, sheet.solution)}`;
    const { page, context } = await openPage(browser, DESKTOP, false, rig);
    console.log(`\n== a rig that arrived in an address (${rig}) ==`);

    const landed = await page.evaluate(() => window.straightedge.state());
    ok('the address opens on the sheet that can hold the rig', landed.level === sheet.id, landed.level);
    ok('every length arrives as it was sent',
      sheet.rack.every((k) => landed.knobs[k.key] === sheet.solution[k.key]),
      sheet.rack.map((k) => `${k.key} ${landed.knobs[k.key]}`).join(', '));
    ok('and the arrival card stays out of the way of a rig somebody was sent', landed.welcomeHidden);

    const said = landed.readout.join(' | ');
    ok('the page says where the rig came from', said.includes('from a link'), said);
    const mm = Number((said.match(/flattest 4 cm: ([\d.]+) mm/) ?? [])[1] ?? Number.POSITIVE_INFINITY);
    // The rack opens 0.82 mm off a rule and the answer is 0.058: a number under 0.1 mm can only be
    // the solver measuring the flat rig, not a page that loaded a hash and printed the default.
    ok('and measures the line this rig draws, not the one the sheet opens with', mm < 0.1, `${mm} mm off a rule`);
    // Parked before it is looked at: this page starts with the crank turning, and a frame of a turn
    // is a different picture every run.
    await page.evaluate(() => window.straightedge.park(0.9));
    ok('the parked rig is still the one that arrived',
      await page.evaluate(() => {
        const s = window.straightedge.state();
        return !s.playing && s.posed && s.knobs.coupler === 10.7;
      }));
    await frame(page, 'desktop-rig-from-link');

    await page.click('#share');
    const shown = await page.evaluate(() => ({
      value: document.getElementById('shareurl').value,
      href: location.href,
      open: !document.getElementById('sharebox').hidden,
      expanded: document.getElementById('share').getAttribute('aria-expanded'),
    }));
    ok('Share hands over an address ending in the three lengths', shown.open && shown.value.endsWith(rig), shown.value);
    ok('and the address bar says the same thing as the box a player copies', shown.href === shown.value,
      `bar ${shown.href} vs box ${shown.value}`);
    ok('the button knows it is open', shown.expanded === 'true');

    // A link that goes stale is a lie waiting to happen: move a bar and both carriers must follow.
    await page.locator('#rack input[type="range"]').nth(1).press('ArrowLeft');
    const moved = await page.evaluate(() => ({
      value: document.getElementById('shareurl').value,
      href: location.href,
      readout: window.straightedge.state().readout.join(' | '),
    }));
    const wanted = `#${encode(sheet.rack, { ...sheet.solution, coupler: sheet.solution.coupler - sheet.rack[1].step })}`;
    ok('a thumb on a slider moves the shared address with it', moved.value.endsWith(wanted), `${wanted} vs ${moved.value}`);
    ok('and the address bar with it', moved.href === moved.value, `${moved.href} vs ${moved.value}`);
    ok('while the rig no longer claims to be the one that arrived', !moved.readout.includes('from a link'),
      moved.readout);

    await page.click('#sharedone');
    ok('and Back to the drawing closes it', await page.evaluate(() => document.getElementById('sharebox').hidden));
    await context.close();
  }

  // An address that asks for a bar the rack cannot cut must not arrive with a *different* rig and
  // the same confident numbers: the reason goes in the card, and the rack stays where it started.
  {
    const sheet = levels.find((l) => l.rack !== undefined);
    const bad = '#cut=2.0,14.0,6.8';
    const { page, context } = await openPage(browser, DESKTOP, false, bad);
    console.log(`\n== an address the rack cannot cut (${bad}) ==`);
    const refused = await page.evaluate(() => window.straightedge.state());
    ok('the player still lands on the sheet they were sent to', refused.level === sheet.id, refused.level);
    ok('but the coupler is the one the sheet starts with, not the one asked for',
      refused.knobs.coupler === sheet.start.coupler, `${refused.knobs.coupler} cm`);
    const note = await page.evaluate(() => ({
      shown: !document.getElementById('linknote').hidden,
      text: document.getElementById('linknote').textContent,
      welcome: !document.getElementById('welcome').hidden,
    }));
    ok('and the card explains the refusal in plain words', note.shown && note.welcome
      && note.text.includes('14.0') && note.text.includes('13.0'), note.text);
    await page.click('#start');
    ok('Start gets on with it', await page.evaluate(() => document.getElementById('welcome').hidden));
    await context.close();
  }

  // ---- phone: touch reaches the app, and the layout keeps its promises ----
  // 667x375 is a real phone held sideways and the tightest budget the rail ever gets. Asserted,
  // not baselined: four more pictures to review would buy nothing the numbers do not already hold.
  for (const [name, viewport, shot] of [['portrait', PORTRAIT, true], ['landscape', LANDSCAPE, true],
    ['compact landscape', COMPACT, false]]) {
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
    ok('a fresh phone page opens with the crank already turning',
      await page.evaluate(() => window.straightedge.state().playing));
    await page.evaluate(() => window.straightedge.park(0.9));
    if (shot) await frame(page, `phone-${name}-welcome`);

    // A tap is the only way in on a phone: this proves touch reaches the app at all.
    await page.touchscreen.tap(viewport.width / 2, Math.min(viewport.height - 30, card.y + card.h - 24));
    const tapped = await page.evaluate(() => window.straightedge.state());
    ok('a tap on the button starts the game', tapped.welcomeHidden, `welcomeHidden ${tapped.welcomeHidden}`);

    const footer = await rectOf(page, 'footer');
    ok('the footer sits inside the screen', footer !== null && footer.bottom <= viewport.height + 1,
      `bottom ${Math.round(footer?.bottom ?? 0)} of ${viewport.height}`);
    // Only the controls that are on screen: a button the page hides between sheets has no box, and
    // a 0x0 tap target is not a failure of the controls a player can actually reach.
    const buttons = await page.evaluate(() => [...document.querySelectorAll('footer button, header button')]
      .filter((n) => n.getClientRects().length > 0)
      .map((n) => ({ label: n.textContent.trim(),
        h: Math.round(n.getBoundingClientRect().height),
        w: Math.round(n.getBoundingClientRect().width) })));
    const small = buttons.filter((b) => b.h < 44 || b.w < 40);
    ok('every control is a tap target', small.length === 0, small.map((b) => `${b.label} ${b.w}x${b.h}`).join(', ') || `${buttons.length} controls`);

    const canvas = await rectOf(page, '#paper');
    // Share of the screen the sheet gets, not share of the width: sideways the controls move to a
    // rail beside the drawing, which is what stops the paper being height-starved. Whether the
    // rig is legible is the px-per-centimetre check further down, next to the rack.
    ok('the drawing keeps its share of the screen', canvas !== null
      && canvas.w * canvas.h >= viewport.width * viewport.height * 0.4,
      `${Math.round(canvas?.w ?? 0)}x${Math.round(canvas?.h ?? 0)} of ${viewport.width}x${viewport.height}`);
    const clipped = await clippedInFooter(page);
    ok('nothing in the footer is cut off', clipped.length === 0, clipped.join(' | '));
    // Same parking as the desktop frame: the ink and the golden are then both of one pose, and a
    // re-run on a busy machine compares against the same picture.
    await page.evaluate(() => window.straightedge.pose({ level: 'first-swing', theta: 0.55, playing: false }));
    const painted = await ink(page);
    ok('the phone paints the mechanism too', painted.colours > 40 && painted.pen > 100,
      `${painted.colours} tones, ${painted.pen} pen pixels`);
    if (shot) await frame(page, `phone-${name}-play`);

    // The winning sheet on a phone, which the play frame above cannot show: the stamp only appears
    // once every gate is met, and a stamp is the widest thing the page paints. This is where a
    // 390 px sheet used to cut "LINE SET" in half, and a golden set only pins what it covers.
    const won = levels.find((l) => l.readout === 'inversor');
    await page.evaluate((s) => window.straightedge.pose(s), {
      level: won.id, knobs: won.solution, theta: 0.79, playing: false,
    });
    const stamped = await page.evaluate(() => window.straightedge.state());
    ok(`the phone shows a won sheet too`, stamped.solved,
      `${stamped.hits.filter(Boolean).length} of ${stamped.gates} gates met`);
    if (shot) await frame(page, `phone-${name}-won`);

    // The rack under a thumb: the sliders have to be big enough to hit, and a tap on the track has
    // to set a bar, because on a phone a tap is the only gesture a player has.
    await page.evaluate(() => window.straightedge.pose({ level: 'cut-your-own' }));
    const rackShown = await page.evaluate(() => {
      const sliders = [...document.querySelectorAll('#rack input[type="range"]')];
      const bar = document.getElementById('rack').getBoundingClientRect();
      return {
        hidden: document.getElementById('rack').hidden,
        boxes: sliders.map((i) => { const r = i.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }),
        footer: document.querySelector('footer').getBoundingClientRect().bottom,
        inner: window.innerHeight,
      };
    });
    ok(`the rack shows on the phone in ${name}`, rackShown.hidden === false && rackShown.boxes.length === 3,
      `${rackShown.boxes.length} sliders`);
    ok('every slider is a finger on the phone', rackShown.boxes.every((b) => b.h >= 44 && b.w >= 60),
      rackShown.boxes.map((b) => `${Math.round(b.w)}x${Math.round(b.h)}`).join(' / '));
    ok('and the rack does not push the footer off the screen', rackShown.footer <= rackShown.inner + 1,
      `footer bottom ${Math.round(rackShown.footer)} of ${rackShown.inner}`);

    const rackBefore = await page.evaluate(() => window.straightedge.state());
    const track = rackShown.boxes[1];
    await page.touchscreen.tap(track.x + track.w * 0.25, track.y + track.h / 2);
    const rackSet = await page.evaluate(() => window.straightedge.state());
    ok('a thumb on the track sets the coupler', rackSet.knobs.coupler !== rackBefore.knobs.coupler,
      `${rackBefore.knobs.coupler} to ${rackSet.knobs.coupler} cm, readout ${rackSet.readout.join(' | ')}`);
    // The scale the player actually gets, measured where the page is tightest: the rack open, the
    // sheet at its full 14 x 12 cm. The canvas-room check above runs before the rack exists, so it
    // could never see this -- the state that costs the most height was the one never measured.
    // The state that costs the most height is the one the checks above could not see: the rail with
    // the rack open. It used to clip the readout and still report a tidy footer.
    const railCut = await clippedInFooter(page);
    ok('nothing in the rail is cut off with the rack open', railCut.length === 0, railCut.join(' | '));
    const fitted = await page.evaluate(() => {
      const d = window.straightedge.drawing();
      const c = document.querySelector('#paper').getBoundingClientRect();
      return { px: Math.min(c.width / (d.box.x1 - d.box.x0), c.height / (d.box.y1 - d.box.y0)) };
    });
    ok(`the drawing is big enough to read in ${name} with the rack open`, fitted.px >= 20,
      `${fitted.px.toFixed(1)} px per cm`);
    if (shot) await frame(page, `phone-${name}-rack`);
    await context.close();
  }

  await browser.close();
}

console.log(`\n${checks - failures}/${checks} browser checks passed`);
// process.exitCode and not process.exit: a hard exit has been measured truncating piped stdout.
process.exitCode = failures === 0 ? 0 : 1;
