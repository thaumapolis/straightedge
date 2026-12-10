/**
 * The page: what to grab, what to print, and when a level is won.
 *
 * There is no world clock in here. The crank advances on requestAnimationFrame for the feel of
 * the thing, but the drawing is a pure function of (level, pivots, crank angle), and the ribbon
 * is the whole sweep of the path rather than whatever the frame rate happened to sample. That is
 * what lets a headless check pose the machine and get a picture it can compare against.
 */
import { levels, rigFor, viewOf, GATE_REACH } from './levels.js';
import { draw, viewport } from './draw.js';
import { summary } from './measure.js';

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
  turn: document.getElementById('turn'),
  reset: document.getElementById('reset'),
  next: document.getElementById('next'),
  help: document.getElementById('help'),
  principle: document.getElementById('principle'),
  helper: document.getElementById('helper'),
  welcome: document.getElementById('welcome'),
  start: document.getElementById('start'),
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
};

let rig = null;
let trace = null;
let view = null;
let size = { w: 0, h: 0 };

const level = () => levels[state.index];
const dragIds = () => Object.values(level().drag);
const atSample = () => (state.theta / (2 * Math.PI)) * SAMPLES;

function rebuild () {
  rig = rigFor(level(), state.knobs);
  trace = rig.trace(SAMPLES);
  const pts = trace.strokes.flat();
  state.hits = level().gates.map((g) => pts.some((p) => Math.hypot(p.x - g.x, p.y - g.y) <= GATE_REACH));
  if (state.hits.length > 0 && state.hits.every(Boolean)) state.solved.add(level().id);
  paintReadout();
  paintChrome();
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
}

function paintReadout () {
  const lines = summary(level(), rig, trace, SAMPLES);
  els.readout.replaceChildren(...lines.map((l) => {
    const span = document.createElement('span');
    const key = document.createElement('b');
    key.textContent = `${l.label}:`;
    span.append(key, ` ${l.value}`);
    return span;
  }));
}

function fit () {
  const rect = els.stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  size = { w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) };
  els.canvas.width = Math.round(size.w * dpr);
  els.canvas.height = Math.round(size.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
  for (const [knob, id] of Object.entries(level().drag)) {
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
  els.welcome.hidden = true;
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

loadLevel(0);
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
  /** What the last frame drew, in centimetres: the pose it used and the paper it mapped it onto. */
  drawing () {
    return { posed: state.drawn.pose !== null, jammed: state.drawn.jammed, box: viewOf(level()), pose: state.drawn.pose };
  },
  state () {
    return {
      level: level().id,
      knobs: structuredClone(state.knobs),
      theta: state.theta,
      playing: state.playing,
      solved: state.hits.length > 0 && state.hits.every(Boolean),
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
