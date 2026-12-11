/**
 * The page: what to grab, what to print, and when a level is won.
 *
 * There is no world clock in here. The crank advances on requestAnimationFrame for the feel of
 * the thing, but the drawing is a pure function of (level, pivots, crank angle), and the ribbon
 * is the whole sweep of the path rather than whatever the frame rate happened to sample. That is
 * what lets a headless check pose the machine and get a picture it can compare against.
 */
import { levels, rigFor, viewOf, offSheetOf, GATE_REACH } from './levels.js';
import { draw, viewport } from './draw.js';
import { flattest, summary } from './measure.js';
import { encode, decode } from './link.js';

const SAMPLES = 420;
const TURN_SECONDS = 7;
// Hit targets are in pixels, because a fingertip is a pixel fact and the paper is a centimetre one.
const HIT_PIVOT = 26;
const HIT_CRANK = 30;

const els = {
  canvas: document.getElementById('paper'),
  stage: document.getElementById('stage'),
  levelName: document.getElementById('level-name'),
  brief: document.getElementById('brief'),
  readout: document.getElementById('readout'),
  levels: document.getElementById('levels'),
  rack: document.getElementById('rack'),
  turn: document.getElementById('turn'),
  reset: document.getElementById('reset'),
  next: document.getElementById('next'),
  help: document.getElementById('help'),
  principle: document.getElementById('principle'),
  helper: document.getElementById('helper'),
  welcome: document.getElementById('welcome'),
  start: document.getElementById('start'),
  share: document.getElementById('share'),
  shareBox: document.getElementById('sharebox'),
  shareUrlField: document.getElementById('shareurl'),
  shareDone: document.getElementById('sharedone'),
  linkNote: document.getElementById('linknote'),
};
const ctx = els.canvas.getContext('2d');

const state = {
  index: 0,
  knobs: {},
  theta: 0,
  playing: true,
  solved: new Set(),
  pointer: null,
  lastPose: null,
  drawn: { pose: null, jammed: false },
  hits: [],
  off: { cm: 0, side: null },
  won: false,
  // The flattest curve drawn since the page opened. There is no storage to write a record to, so
  // this is said out loud rather than kept: it resets with the tab like everything else.
  best: null,
  // The three lengths that arrived in the address, for as long as the rack still matches them.
  link: null,
};

let rig = null;
let trace = null;
let view = null;
let size = { w: 0, h: 0 };

const level = () => levels[state.index];
const dragIds = () => Object.values(level().drag ?? {});
const atSample = () => (state.theta / (2 * Math.PI)) * SAMPLES;

function rebuild () {
  rig = rigFor(level(), state.knobs);
  trace = rig.trace(SAMPLES);
  const pts = trace.strokes.flat();
  state.hits = level().gates.map((g) => pts.some((p) => Math.hypot(p.x - g.x, p.y - g.y) <= GATE_REACH));
  state.off = offSheetOf(level(), rig);
  // Gates alone would let a player win with a rig too big to draw, which is the one thing the
  // sheet exists to forbid.
  state.won = state.hits.length > 0 && state.hits.every(Boolean) && state.off.cm === 0;
  if (state.won) state.solved.add(level().id);
  if (level().rack !== undefined && state.off.cm === 0) {
    const flat = flattest(pts, 4);
    if (flat !== null && (state.best === null || flat.deviation < state.best)) state.best = flat.deviation;
  }
  paintRack();
  paintReadout();
  paintChrome();
  paintShare();
}

function paintChrome () {
  els.levelName.textContent = `— ${level().title}`;
  els.brief.textContent = level().brief;
  els.principle.textContent = level().principle;
  els.helper.textContent = level().helper;
  for (const button of els.levels.children) {
    const on = button.dataset.level === level().id;
    button.setAttribute('aria-current', String(on));
    button.dataset.solved = String(state.solved.has(button.dataset.level));
  }
  els.next.disabled = !state.solved.has(level().id) || state.index === levels.length - 1;
  els.turn.textContent = `Turn: ${state.playing ? 'on' : 'off'}`;
  els.turn.setAttribute('aria-pressed', String(state.playing));
  els.reset.textContent = level().rack === undefined ? 'Reset pivots' : 'Reset the rack';
  // Sharing only means something about a rack: on the other sheets there is nothing the player cut.
  els.share.hidden = level().rack === undefined;
}

/**
 * The rack: one slider per bar the player is allowed to cut.
 *
 * DOM sliders rather than handles painted on the paper, because a range input is a 44 px tap target,
 * a keyboard target and a labelled control on every platform for free, and the paper is where the
 * drawing has to breathe. Built when the level changes and only synced after that, so a thumb the
 * player is holding does not get rebuilt out from under the drag.
 */
let rackInputs = [];
let rackLevel = null;

/**
 * Make the rack match the level, then the thumbs match the knobs.
 *
 * Called from every rebuild rather than from loadLevel alone: the check seam, the level buttons and
 * the Next button all change levels by different routes, and a rack left standing on the previous
 * level's bars would be a control wired to the wrong machine.
 */
function paintRack () {
  if (rackLevel !== level()) {
    rackLevel = level();
    buildRack();
  }
  for (const { knob, input, value } of rackInputs) {
    const cm = Number(state.knobs[knob.key]);
    if (document.activeElement !== input) input.value = String(cm);
    value.textContent = `${cm.toFixed(1)} cm`;
  }
}

function buildRack () {
  const rack = level().rack;
  rackInputs = [];
  els.rack.replaceChildren();
  const wasHidden = els.rack.hidden;
  els.rack.hidden = rack === undefined;
  // Showing or hiding the rack changes the footer's height, and the footer's height is the stage's
  // height: without a re-measure here the canvas box and its backing store disagree, and the whole
  // drawing is stretched inside a box the pointer maths still believes. The ResizeObserver would
  // catch up a frame later, which is exactly the kind of wrong that only shows on a level change.
  if (els.rack.hidden !== wasHidden) fit();
  if (rack === undefined) return;
  for (const knob of rack) {
    const item = document.createElement('div');
    item.className = 'rack-item';
    const name = document.createElement('label');
    const title = document.createElement('span');
    title.textContent = knob.label;
    const value = document.createElement('b');
    name.append(title, value);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(knob.min);
    input.max = String(knob.max);
    input.step = String(knob.step);
    input.setAttribute('aria-label', `${knob.label} length in centimetres`);
    input.addEventListener('input', () => {
      state.link = null;
      state.knobs[knob.key] = Number(input.value);
      state.lastPose = null;
      rebuild();
    });
    item.append(name, input);
    els.rack.append(item);
    rackInputs.push({ knob, input, value });
  }
}

function paintReadout () {
  const lines = summary(level(), rig, trace, SAMPLES);
  // The chase needs somewhere to go after the gates are met, so the best curve the sheet has held
  // this session sits beside the number the player is trying to beat.
  // A rig that arrived by link says where it came from, until a thumb changes one of its lengths.
  if (level().rack !== undefined && state.link !== null) {
    lines.push({
      label: 'from a link',
      value: `${level().rack.map((k) => state.link[k.key].toFixed(1)).join(' / ')} cm`,
    });
  }
  if (level().rack !== undefined && state.best !== null) {
    const mm = state.best * 10;
    lines.push({ label: 'best on this sheet', value: `${mm.toFixed(mm < 1 ? 2 : 1)} mm` });
  }
  els.readout.replaceChildren(...lines.map((l) => {
    const span = document.createElement('span');
    const key = document.createElement('b');
    key.textContent = `${l.label}:`;
    span.append(key, ` ${l.value}`);
    return span;
  }));
}

/**
 * The address that carries the rig: this page, with the three lengths on the end.
 *
 * Written while the box is open, so the address bar and the text a player copies can never disagree
 * about which rig is on the paper. `replaceState` comes first because dragging a thumb should not
 * push a history entry per millimetre. A document in an opaque-origin frame -- and, on some
 * browsers, a `file:` page -- refuses that write, which is precisely why the box exists rather than
 * a note to "copy the address".
 */
function paintShare () {
  if (els.shareBox.hidden) return;
  const frag = `#${encode(level().rack, state.knobs)}`;
  els.shareUrlField.value = `${location.href.split('#')[0]}${frag}`;
  try {
    history.replaceState(null, '', frag);
  } catch {
    try {
      location.hash = frag;
    } catch {
      // No address this page may write. The box still carries the link, which is the part that gets
      // copied, so a refused write costs the address bar and nothing else.
    }
  }
}

let canvasDpr = 0;

function fit () {
  const rect = els.stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const next = { w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) };
  // Writing canvas.width clears the bitmap even when the number is the same, and the ResizeObserver
  // fires for reasons that do not change the size at all -- so a level change would blank the sheet
  // for a frame. Only a size that really moved is worth a wipe.
  if (next.w !== size.w || next.h !== size.h || dpr !== canvasDpr) {
    size = next;
    canvasDpr = dpr;
    els.canvas.width = Math.round(size.w * dpr);
    els.canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  view = viewport(viewOf(level()), size.w, size.h, Math.max(26, Math.min(size.w, size.h) * 0.09));
}

function render () {
  const pose = rig.solve(state.theta, state.lastPose);
  const jammed = pose === null;
  if (pose !== null) state.lastPose = pose;
  // A jam keeps the rig where it was last legal and paints it red, rather than emptying the
  // canvas at exactly the moment the bars have something to say. A level that has never assembled
  // has no last legal pose to fall back on, so it takes the nearest angle that does.
  else if (state.lastPose === null) state.lastPose = rig.nearestPose(state.theta);
  state.drawn = { pose: state.lastPose, jammed };
  draw(ctx, {
    view,
    width: size.w,
    height: size.h,
    level: { ...level(), gates: level().gates.map((g, i) => ({ ...g, hit: state.hits[i] ?? false })) },
    rig,
    pose: jammed ? state.lastPose : pose,
    trace,
    at: atSample(),
    samples: SAMPLES,
    jammed,
    crankId: rig.driveId,
    dragIds: dragIds(),
    sheet: level().sheet ?? null,
    off: state.off,
    won: state.won,
    reach: GATE_REACH,
    levelNumber: state.index + 1,
    levelsTotal: levels.length,
  });
}

let last = 0;
function frame (now) {
  const dt = last === 0 ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.playing && state.pointer?.mode !== 'crank') {
    state.theta = (state.theta + (dt * 2 * Math.PI) / TURN_SECONDS) % (2 * Math.PI);
  }
  render();
  requestAnimationFrame(frame);
}

function loadLevel (index) {
  state.index = Math.max(0, Math.min(levels.length - 1, index));
  state.link = null;
  state.knobs = structuredClone(level().start);
  state.theta = 0;
  state.lastPose = null;
  rebuild();
  fit();
}

/** Screen point -> the crank angle that would put the handle there. */
function scrubTo (q) {
  const crank = rig.points.find((p) => p.kind === 'drive');
  const centre = state.lastPose?.[crank.about];
  if (centre === undefined) return;
  const w = view.from(q);
  state.theta = Math.atan2(w.y - centre.y, w.x - centre.x);
  if (state.theta < 0) state.theta += 2 * Math.PI;
}

function pointerPoint (e) {
  const rect = els.canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

els.canvas.addEventListener('pointerdown', (e) => {
  const q = pointerPoint(e);
  const handle = state.lastPose?.[rig.driveId];
  if (handle !== undefined) {
    const s = view.to(handle);
    if (Math.hypot(q.x - s.x, q.y - s.y) <= HIT_CRANK) {
      state.pointer = { mode: 'crank' };
      state.playing = false;
      paintChrome();
      scrubTo(q);
      els.canvas.setPointerCapture(e.pointerId);
      return;
    }
  }
  for (const [knob, id] of Object.entries(level().drag ?? {})) {
    const spot = view.to(state.knobs[knob]);
    if (Math.hypot(q.x - spot.x, q.y - spot.y) <= HIT_PIVOT) {
      state.pointer = { mode: 'drag', knob, id };
      els.canvas.setPointerCapture(e.pointerId);
      return;
    }
  }
  state.pointer = null;
});

els.canvas.addEventListener('pointermove', (e) => {
  if (state.pointer === null) return;
  const q = pointerPoint(e);
  if (state.pointer.mode === 'crank') {
    scrubTo(q);
    return;
  }
  const w = view.from(q);
  const box = viewOf(level());
  const inset = 0.5;
  state.knobs[state.pointer.knob] = {
    x: Math.max(box.x0 + inset, Math.min(box.x1 - inset, w.x)),
    y: Math.max(box.y0 + inset, Math.min(box.y1 - inset, w.y)),
  };
  state.lastPose = null;
  rebuild();
});

for (const type of ['pointerup', 'pointercancel']) {
  els.canvas.addEventListener(type, () => {
    state.pointer = null;
  });
}

els.turn.addEventListener('click', () => {
  state.playing = !state.playing;
  paintChrome();
});

els.reset.addEventListener('click', () => {
  state.link = null;
  state.knobs = structuredClone(level().start);
  state.theta = 0;
  state.lastPose = null;
  rebuild();
});

els.next.addEventListener('click', () => {
  const after = levels.findIndex((l, i) => i > state.index && !state.solved.has(l.id));
  loadLevel(after === -1 ? state.index + 1 : after);
});

els.help.addEventListener('click', () => {
  els.welcome.hidden = false;
});

els.start.addEventListener('click', () => {
  els.linkNote.hidden = true;
  els.welcome.hidden = true;
});

els.share.addEventListener('click', () => {
  els.shareBox.hidden = false;
  els.share.setAttribute('aria-expanded', 'true');
  paintShare();
  els.shareUrlField.select();
  // The rig lives at the end of the address, and an address that shows only where the file is reads
  // as a broken link. select() picks the whole thing up so a copy takes everything; this just makes
  // the part a player is choosing between rigs actually visible.
  els.shareUrlField.scrollLeft = els.shareUrlField.scrollWidth;
});

function closeShare () {
  els.shareBox.hidden = true;
  els.share.setAttribute('aria-expanded', 'false');
  els.share.focus();
}

els.shareDone.addEventListener('click', closeShare);
els.shareBox.addEventListener('click', (e) => {
  // The card is the box's only child, so a click that is not on it is the desk behind.
  if (e.target === els.shareBox) closeShare();
});

els.levels.replaceChildren(...levels.map((l, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.level = l.id;
  button.textContent = `${i + 1}`;
  button.title = l.title;
  button.setAttribute('aria-label', `Level ${i + 1}: ${l.title}`);
  button.addEventListener('click', () => loadLevel(i));
  return button;
}));

new ResizeObserver(fit).observe(els.stage);

/**
 * The rig in the address, if there is one.
 *
 * Read once, before the first frame: a fragment is a request about how to start rather than a value
 * to track. A rig that can be cut lands on the rack sheet with its welcome already dismissed,
 * because whoever follows a link has been told what it is. A rig that cannot be cut lands there too,
 * with the reason in the card -- the player who was promised a machine still has to be told why the
 * paper is empty of it.
 */
function arriveFromAddress () {
  const at = levels.findIndex((l) => l.rack !== undefined);
  if (at === -1) return;
  const read = decode(levels[at].rack, location.hash);
  if (read.kind === 'absent') return;
  loadLevel(at);
  if (read.kind === 'rig') {
    state.link = read.knobs;
    state.knobs = structuredClone(read.knobs);
    state.lastPose = null;
    rebuild();
    els.welcome.hidden = true;
    return;
  }
  els.linkNote.textContent = `The address asked for a rig on this sheet, and the rack cannot cut it: ${read.reason}.`;
  els.linkNote.hidden = false;
}

loadLevel(0);
arriveFromAddress();
requestAnimationFrame(frame);

/**
 * The seam the browser check drives.
 *
 * Everything a frame needs is a parameter here, so a headless run can pose the machine exactly --
 * level, pivots, crank angle -- and compare the result without racing an animation.
 */
window.straightedge = {
  levels: levels.map((l) => l.id),
  dismiss () {
    els.welcome.hidden = true;
  },
  pose ({ level: id, knobs, theta = 0, playing = false } = {}) {
    const at = id === undefined ? state.index : levels.findIndex((l) => l.id === id);
    state.index = at === -1 ? state.index : at;
    state.knobs = knobs === undefined ? structuredClone(level().start) : structuredClone(knobs);
    state.theta = theta;
    state.playing = playing;
    state.lastPose = null;
    rebuild();
    fit();
    render();
  },
  /**
   * Stop the crank, at this angle if one is given.
   *
   * `pose` resets the knobs when it is not handed any, which is right for a check that names a whole
   * machine and wrong for one that only wants the crank to hold still. A frame taken from a rig the
   * page arrived with has to be parked, not re-posed, or it is a picture of a moment rather than of
   * a pose and no two runs agree.
   */
  park (theta) {
    if (theta !== undefined) state.theta = theta;
    state.playing = false;
    state.lastPose = null;
    paintChrome();
    render();
  },

  /** What the last frame drew, in centimetres: the pose it used and the paper it mapped it onto. */
  drawing () {
    return { posed: state.drawn.pose !== null, jammed: state.drawn.jammed, box: viewOf(level()), pose: state.drawn.pose };
  },
  /** The flattest curve drawn on this sheet since the page opened, or null. */
  bestFlat () {
    return state.best;
  },
  state () {
    return {
      level: level().id,
      offSheet: state.off.cm,
      sheet: level().sheet ?? null,
      knobs: structuredClone(state.knobs),
      theta: state.theta,
      playing: state.playing,
      solved: state.won,
      hits: state.hits.slice(),
      gates: level().gates.length,
      strokes: trace.strokes.length,
      posed: state.drawn.pose !== null,
      jammed: state.drawn.jammed,
      covered: trace.strokes.reduce((a, s) => a + s.length, 0) / (SAMPLES + 1),
      readout: [...els.readout.children].map((n) => n.textContent),
      brief: els.brief.textContent,
      welcomeHidden: els.welcome.hidden,
    };
  },
};
