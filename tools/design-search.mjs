/*
 * Where sheet 5's bar lengths come from: a scan, not a guess.
 *
 * Sheet 5 hands the player the four lengths to choose. That is only an honest puzzle if the
 * answer is known to be good and reachable, so this tool searches the length space for the
 * coupler point whose flattest stretch is flattest, with the crank required to revolve. The
 * target printed here is what src/levels.js ships as `solution`, and the numbers are quoted in
 * the README, so a re-run is the check on both.
 *
 * Ground is fixed at 7 cm -- a fourth length would be a fourth slider for no extra lesson -- and
 * the pen is welded at a fraction of the coupler across it, so the search is over
 * (crank, coupler, rocker) and the pen's fraction.
 *
 *   node tools/design-search.mjs [--coarse]
 */
import { Mechanism, anchor, drive, dyad, rigid } from '../src/mechanism.js';
import { flattest } from '../src/measure.js';

const GROUND = 7.0;
const WINDOW = 4.0;

function rigFor (r, l1, l2, f) {
  return new Mechanism([
    anchor(0, 0),
    anchor(GROUND, 0),
    drive('A', 'g0', r),
    dyad('B', 'A', l1, 'g1', l2, 1),
    // The pen is welded at the middle of the coupler, across it by a fraction f of the coupler:
    // the isosceles plate the classic straight-line linkages all use.
    rigid('P', 'A', 'B', l1 / 2, f * l1),
  ], 'P');
}

/** One turn's worth of the pen, and the flattest WINDOW cm of it. */
function flatOf (r, l1, l2, f, samples) {
  const rig = rigFor(r, l1, l2, f);
  const traced = rig.trace(samples);
  const covered = traced.strokes.reduce((a, s) => a + s.length, 0) / (samples + 1);
  if (covered < 0.999) return null;
  const flat = flattest(traced.strokes.flat(), WINDOW);
  return flat === null ? null : { deviation: flat.deviation, length: flat.length, mx: flat.mx, my: flat.my };
}

const range = (lo, hi, step) => {
  const out = [];
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(4)));
  return out;
};

const coarse = process.argv.includes('--coarse');
const crank = range(0.8, 4.0, 0.1);
const coupler = range(3.5, 11.0, 0.1);
const rocker = range(3.5, 11.0, 0.1);
const fracs = [0.4, 0.5, 0.6, 0.7, 0.8];

const TOP = 12;
const byDeviation = (a, b) => a.deviation - b.deviation;

let tried = 0;
let revolved = 0;
const best = [];
const perF = new Map();
for (const f of fracs) {
  for (const r of crank) {
    for (const l1 of coupler) {
      for (const l2 of rocker) {
        tried += 1;
        const got = flatOf(r, l1, l2, f, 120);
        if (got === null || !Number.isFinite(got.deviation)) continue;
        revolved += 1;
        const cand = { r, l1, l2, f, ...got };
        if (best.length < TOP) {
          best.push(cand);
          best.sort(byDeviation);
        } else if (cand.deviation < best[TOP - 1].deviation) {
          best[TOP - 1] = cand;
          best.sort(byDeviation);
        }
        const sofar = perF.get(f);
        if (sofar === undefined || got.deviation < sofar.deviation) perF.set(f, cand);
      }
    }
  }
}

console.log(`${tried} length triples scanned; ${revolved} keep the crank revolving`);
console.log(`flattest ${WINDOW} cm of the coupler point, in millimetres off a rule:`);
for (const b of best) {
  console.log(`  ${(b.deviation * 10).toFixed(4)} mm  crank ${b.r}  coupler ${b.l1}  rocker ${b.l2}  pen f ${b.f}  (at x ${b.mx.toFixed(2)}, y ${b.my.toFixed(2)})`);
}

console.log('\nbest at each pen fraction -- a leader on the edge of the range means the range is wrong:');
for (const f of fracs) {
  const b = perF.get(f);
  if (b === undefined) { console.log(`  f ${f}: nothing revolved`); continue; }
  console.log(`  f ${f}: ${(b.deviation * 10).toFixed(4)} mm  coupler ${b.l1}  rocker ${b.l2}  crank ${b.r}`);
}

// Local refinement of the leader, two steps finer than the grid, so the shipped numbers are not a
// rounding artefact of the scan that found them.
const top = best[0];
let r = top.r;
let l1 = top.l1;
let l2 = top.l2;
let f = top.f;
for (const [span, step] of [[0.12, 0.02], [0.03, 0.005]]) {
  let improved = true;
  while (improved) {
    improved = false;
    for (const dr of [-step, 0, step]) {
      for (const dl1 of [-step, 0, step]) {
        for (const dl2 of [-step, 0, step]) {
          for (const df of [-step, 0, step]) {
            const n = { r: r + dr, l1: l1 + dl1, l2: l2 + dl2, f: f + df };
            if (Math.abs(dr) > span + 1e-9 || Math.abs(dl1) > span || Math.abs(dl2) > span || Math.abs(df) > span) continue;
            const got = flatOf(n.r, n.l1, n.l2, n.f, 420);
            if (got !== null && got.deviation < flatOf(r, l1, l2, f, 420).deviation) {
              ({ r, l1, l2, f } = n);
              improved = true;
            }
          }
        }
      }
    }
  }
}
const refined = flatOf(r, l1, l2, f, 900);
console.log(`\nrefined leader: crank ${r.toFixed(3)}  coupler ${l1.toFixed(3)}  rocker ${l2.toFixed(3)}  pen f ${f.toFixed(3)}`);
console.log(`  flattest ${WINDOW} cm is ${(refined.deviation * 10).toFixed(5)} mm at x ${refined.mx.toFixed(2)}, y ${refined.my.toFixed(2)}`);

console.log('\nwhat the obvious guesses measure:');
for (const [name, c] of [
  ['symmetric 2.5/8/8', [2.5, 8, 8]],
  ['symmetric 2/7/7', [2, 7, 7]],
  ['symmetric 3/9/9', [3, 9, 9]],
  ['sheet 3 as built 3/7.5/7.5', [3, 7.5, 7.5]],
]) {
  const got = flatOf(c[0], c[1], c[2], f, 420);
  console.log(`  ${name}: ${got === null ? 'the crank jams' : `${(got.deviation * 10).toFixed(3)} mm off a rule at x ${got.mx.toFixed(2)}, y ${got.my.toFixed(2)}`}`);
}
