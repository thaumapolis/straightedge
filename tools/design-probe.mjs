/*
 * Choosing sheet 5's geometry: a decision table, not a guess.
 *
 * Sheet 5 hands the player the three bar lengths. Two things have to be true at once and they
 * fight: the rack should be able to reach a curve flat enough to beat sheet 3's 0.38 mm by a
 * wide margin, and every length the rack allows must fit on the paper -- because the crop cannot
 * move while the puzzle is being solved (gates that slide when a bar changes tell the player
 * nothing about what improved), so a wide rack buys flatness with a small drawing.
 *
 * For each pen rivet the scan offers, this reports the flattest reachable curve, the box every
 * legal rig needs, and the centimetres-per-canvas-pixel a 1280x800 desktop and a 390x844 phone
 * would draw it at. Re-run after changing the rack.
 *
 *   node tools/design-probe.mjs
 */
import { Mechanism, anchor, drive, dyad, rigid } from '../src/mechanism.js';
import { flattest } from '../src/measure.js';

const GROUND = 7.0;
const WINDOW = 4.0;
const PAD = 52;
const RACK_BAND = 80;

function build (r, l1, l2, penF) {
  return new Mechanism([
    anchor(0, 0),
    anchor(GROUND, 0),
    drive('A', 'g0', r),
    dyad('B', 'A', l1, 'g1', l2, 1),
    rigid('P', 'A', 'B', l1 / 2, penF * l1),
  ], 'P');
}

function flatOf (r, l1, l2, penF, samples = 240) {
  const rig = build(r, l1, l2, penF);
  const traced = rig.trace(samples);
  if (traced.strokes.reduce((a, s) => a + s.length, 0) / (samples + 1) < 0.999) return null;
  const flat = flattest(traced.strokes.flat(), WINDOW);
  return flat === null || !Number.isFinite(flat.deviation) ? null : flat;
}

const axis = (lo, hi, step) => {
  const out = [];
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(4)));
  return out;
};

/** The box every rig the rack allows needs, sampled across the whole rack. */
function rackBox (rack, penF) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const r of axis(rack.r[0], rack.r[1], 0.2)) {
    for (const l1 of axis(rack.l1[0], rack.l1[1], 0.2)) {
      for (const l2 of axis(rack.l2[0], rack.l2[1], 0.2)) {
        const rig = build(r, l1, l2, penF);
        let pose = null;
        for (let i = 0; i <= 180; i += 1) {
          pose = rig.solve((2 * Math.PI * i) / 180, pose);
          if (pose === null) continue;
          for (const q of Object.values(pose)) {
            x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
            y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
          }
        }
      }
    }
  }
  return { x0, x1, y0, y1 };
}

function scaleFor (box, w, h) {
  const pad = Math.max(26, Math.min(w, h) * 0.09);
  return Math.min((w - 2 * pad) / (box.x1 - box.x0), (h - 2 * pad - RACK_BAND) / (box.y1 - box.y0));
}

console.log('ground 7 cm; the flattest 4 cm of the pen; a 1280x800 desktop stage is 1025x575 CSS px');
console.log('rivet  best (crank/coupler/rocker)         flat mm   rack span cm        desktop px/cm  phone px/cm');
for (const penF of [0.4, 0.5, 0.6, 0.7]) {
  let best = null;
  for (const r of axis(1.0, 3.5, 0.1)) {
    for (const l1 of axis(7.0, 12.0, 0.1)) {
      for (const l2 of axis(5.5, 9.0, 0.1)) {
        const flat = flatOf(r, l1, l2, penF);
        if (flat !== null && (best === null || flat.deviation < best.flat.deviation)) best = { r, l1, l2, flat };
      }
    }
  }
  if (best === null) continue;
  const rack = {
    r: [Math.max(0.8, best.r - 1.0), best.r + 1.0],
    l1: [best.l1 - 1.2, best.l1 + 1.2],
    l2: [best.l2 - 1.2, best.l2 + 1.2],
  };
  const box = rackBox(rack, penF);
  const desk = scaleFor(box, 1025, 575);
  const phone = scaleFor(box, 390, 545);
  console.log(`  ${penF}    ${best.r.toFixed(1)} / ${best.l1.toFixed(1)} / ${best.l2.toFixed(1)}`
    + `   ${(best.flat.deviation * 10).toFixed(4).padStart(8)}   `
    + `${(box.x1 - box.x0).toFixed(1)} x ${(box.y1 - box.y0).toFixed(1)}   `
    + `   ${desk.toFixed(1).padStart(5)} (5cm=${(5 * desk).toFixed(0)}px)  ${phone.toFixed(1).padStart(5)}`);
}
