/**
 * The levels, checked as puzzles rather than as pictures.
 *
 * A level here claims three things in its own data: that the geometry named in `solution` wins it,
 * that `start` does not, and that both of them are on the paper. None of that is enforced by the
 * solver, so a bar length edited for a screenshot can silently make a sheet unwinnable, or open one
 * already solved. The rack level adds a claim worth more than the other three: that the sheet, and
 * not the mechanism, is what caps the flatness -- which is measured over the whole rack rather than
 * asserted about one lucky rig.
 */
import { levels, rigFor, viewOf, offSheetOf, GATE_REACH, nearestMiss } from '../src/levels.js';

let checks = 0;
let failures = 0;
function ok (claim, pass, detail) {
  checks += 1;
  if (!pass) failures += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${claim}${detail === undefined ? '' : ': ' + detail}`);
}

/** The whole turn, or nothing: a ribbon with a hole in it is a jam, not a path. */
function ribbonOf (level, knobs) {
  const rig = rigFor(level, knobs);
  const trace = rig.trace(240);
  return { rig, trace, pts: trace.strokes.flat(), covered: trace.strokes.reduce((a, s) => a + s.length, 0) / 241 };
}

const hitsOf = (level, pts) => level.gates.map((g) => pts.some((p) => Math.hypot(p.x - g.x, p.y - g.y) <= GATE_REACH));
const nearestOf = (g, pts) => Math.min(...pts.map((p) => Math.hypot(p.x - g.x, p.y - g.y)));

for (const level of levels) {
  console.log(`\n== ${level.id} ==`);
  const solved = ribbonOf(level, level.solution);
  const start = ribbonOf(level, level.start);
  const box = viewOf(level);
  const inside = (q) => q.x >= box.x0 && q.x <= box.x1 && q.y >= box.y0 && q.y <= box.y1;

  // Not "the whole way": the inversor's cell has a dead centre it physically cannot pass, and its
  // own readout says so (62% at the shipped proportions). What every level does promise is that the
  // answer draws a ribbon long enough for the gates it sets, which is the next assertion.
  ok('the answer assembles for most of the turn', solved.covered > 0.4 && solved.pts.length > 3,
    `${(100 * solved.covered).toFixed(1)}% of the turn assembles, ${solved.pts.length} ribbon points`);
  ok('every gate sits on the solved ribbon, so the level is winnable by construction',
    level.gates.every((g) => nearestOf(g, solved.pts) <= GATE_REACH),
    level.gates.map((g) => `${nearestOf(g, solved.pts).toFixed(3)} cm`).join(' / '));
  ok('the opening rig does not win it', !hitsOf(level, start.pts).every(Boolean),
    `${hitsOf(level, start.pts).filter(Boolean).length} of ${level.gates.length} gates met at the start`);
  ok('and the opening rig is drawn inside the paper too',
    [...start.pts, ...level.gates].every(inside), `${start.pts.length} ribbon points and ${level.gates.length} gates checked`);
  ok('every gate is on the paper', level.gates.every(inside));
}

console.log('\n== the rack level ==');
const rack = levels.find((l) => l.rack !== undefined);
ok('there is a level where the player cuts the bars', rack !== undefined);
{
  const axis = (spec) => {
    const out = [];
    for (let v = spec.min; v <= spec.max + 1e-9; v += 0.1) out.push(Number(v.toFixed(4)));
    return out;
  };
  const flatOf = require_flat();
  let bestFit = null;
  let bestAny = null;
  let scanned = 0;
  let crossers = 0;
  let refused = 0;
  for (const crank of axis(rack.rack[0])) {
    for (const coupler of axis(rack.rack[1])) {
      for (const rocker of axis(rack.rack[2])) {
        const knobs = { crank, coupler, rocker };
        const { rig, pts, covered } = ribbonOf(rack, knobs);
        scanned += 1;
        if (covered < 0.999) continue;
        const mm = flatOf(pts) * 10;
        if (!Number.isFinite(mm)) continue;
        const off = offSheetOf(rack, rig);
        if (hitsOf(rack, pts).every(Boolean)) {
          crossers += 1;
          if (off.cm > 0) refused += 1;
        }
        if (bestAny === null || mm < bestAny.mm) bestAny = { knobs, mm, off };
        if (off.cm === 0 && (bestFit === null || mm < bestFit.mm)) bestFit = { knobs, mm, off };
      }
    }
  }
  const solution = ribbonOf(rack, rack.solution);
  const solutionMm = flatOf(solution.pts) * 10;

  ok('the rack opens with every slider inside its stops, so there is room in both directions',
    rack.rack.every((s) => rack.start[s.key] > s.min && rack.start[s.key] < s.max),
    rack.rack.map((s) => `${s.label} ${rack.start[s.key]} in [${s.min}, ${s.max}]`).join(', '));
  ok('the answer is 0 cm off the sheet', offSheetOf(rack, rigFor(rack, rack.solution)).cm === 0);
  ok('the answer is flatter than the opening rig by a wide margin',
    solutionMm * 5 < flatOf(ribbonOf(rack, rack.start).pts) * 10,
    `${solutionMm.toFixed(3)} mm against ${(flatOf(ribbonOf(rack, rack.start).pts) * 10).toFixed(2)} mm`);
  ok(`the answer is within reach of the best the sheet allows, of the ${scanned} lengths the rack can be set to`,
    bestFit !== null && solutionMm <= bestFit.mm * 1.5,
    `answer ${solutionMm.toFixed(4)} mm, flattest that fits ${bestFit === null ? 'none' : `${bestFit.mm.toFixed(4)} mm at ${Object.values(bestFit.knobs).join('/')}`}`);
  // The floor is deliberately left above the shipped answer: a sheet whose advertised rig is also
  // its optimum has nothing left in it, and the readout would print a number nobody can beat.
  ok('and the sheet keeps room above its own answer, so the printed number can be beaten',
    bestFit !== null && bestFit.mm < solutionMm,
    `${bestFit === null ? 'nothing' : `${bestFit.mm.toFixed(4)} mm`} fits against the answer's ${solutionMm.toFixed(4)} mm`);
  ok('and the paper, not the gates, is what a player is really fighting: most all-gate rigs are refused',
    crossers > 0 && refused / crossers > 0.5,
    `${refused} of ${crossers} rigs that cross every gate hang off the sheet`);
  ok('and the sheet, not the geometry, is what stops it: something flatter exists off the paper',
    bestAny !== null && bestAny.off.cm > 0,
    `${bestAny.mm.toFixed(4)} mm at ${Object.values(bestAny.knobs).join('/')} needs ${bestAny.off.cm.toFixed(2)} cm more sheet, ${bestAny.off.side}`);
}

/** The flattest 4 cm of a ribbon, in cm, or NaN when the ribbon is too short to have one. */
function require_flat () {
  return (pts) => {
    const target = 4;
    if (pts.length < 3) return NaN;
    let best = NaN;
    for (let i = 0; i < pts.length; i += 1) {
      let j = i;
      let len = 0;
      while (j + 1 < pts.length && len < target) {
        j += 1;
        len += Math.hypot(pts[j].x - pts[j - 1].x, pts[j].y - pts[j - 1].y);
      }
      if (len < target * 0.98) break;
      const window = pts.slice(i, j + 1);
      const n = window.length;
      const mx = window.reduce((a, p) => a + p.x, 0) / n;
      const my = window.reduce((a, p) => a + p.y, 0) / n;
      let cxx = 0;
      let cxy = 0;
      let cyy = 0;
      for (const p of window) {
        cxx += (p.x - mx) ** 2;
        cxy += (p.x - mx) * (p.y - my);
        cyy += (p.y - my) ** 2;
      }
      const ax = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      let dev = 0;
      for (const p of window) dev = Math.max(dev, Math.abs((p.x - mx) * Math.sin(ax) - (p.y - my) * Math.cos(ax)));
      if (!Number.isFinite(best) || dev < best) best = dev;
    }
    return best;
  };
}

console.log('\n== a miss says how far it was ==');
{
  // Placed by hand so the arithmetic is checkable without the solver: gate 0 is missed by 1.55 cm
  // and gate 1 by 0.45 cm, so the *later* gate is the nearer miss and is the one to name.
  const gates = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
  const pts = [{ x: 2, y: 0 }, { x: 10.9, y: 0 }];
  const miss = nearestMiss(gates, pts, 0.45);
  ok('the nearer miss wins, not the earlier gate', miss !== null && miss.index === 1, miss === null ? 'null' : `index ${miss.index}`);
  ok('the shortfall is distance minus reach', miss !== null && Math.abs(miss.cm - 0.45) < 1e-12, miss === null ? 'null' : miss.cm.toFixed(4));
  ok('the point named is the one that came closest', miss !== null && miss.at.x === 10.9);
  ok('a ribbon through every ring misses nothing', nearestMiss([{ x: 0, y: 0 }], [{ x: 0.4, y: 0 }], 0.45) === null);
  ok('exactly at reach is met, because the hit test is <= reach too', nearestMiss([{ x: 0, y: 0 }], [{ x: 0.45, y: 0 }], 0.45) === null);
  ok('nothing traced is not a miss', nearestMiss([{ x: 0, y: 0 }], [], 0.45) === null);
  ok('no gates is not a miss', nearestMiss([], [{ x: 0, y: 0 }], 0.45) === null);
}
for (const level of levels) {
  const start = ribbonOf(level, level.start);
  const miss = nearestMiss(level.gates, start.pts, GATE_REACH);
  const gaps = level.gates.map((g) => nearestOf(g, start.pts));
  const unmet = gaps.map((d, i) => ({ d, i })).filter(({ d }) => d > GATE_REACH);
  if (unmet.length === 0) {
    ok(`${level.id}: its start leaves nothing to miss`, miss === null);
  } else {
    const closest = Math.min(...unmet.map(({ d }) => d));
    ok(`${level.id}: the start names the closest unmet gate`, miss !== null && miss.index === unmet.find(({ d }) => d === closest).i,
      miss === null ? 'null' : `gate ${miss.index} of ${level.gates.length}`);
    ok(`${level.id}: and prints the shortfall it measured`, miss !== null && Math.abs(miss.cm - (closest - GATE_REACH)) < 1e-12,
      miss === null ? 'null' : `${miss.cm.toFixed(3)} vs ${(closest - GATE_REACH).toFixed(3)} cm`);
    const gate = level.gates[miss === null ? 0 : miss.index];
    ok(`${level.id}: the named point is exactly that far from the ring`,
      miss !== null && Math.abs(Math.hypot(miss.at.x - gate.x, miss.at.y - gate.y) - closest) < 1e-12);
  }
  const won = nearestMiss(level.gates, ribbonOf(level, level.solution).pts, GATE_REACH);
  ok(`${level.id}: the advertised answer misses nothing`, won === null, won === null ? '' : `gate ${won.index} still ${won.cm.toFixed(3)} cm out`);
}

console.log(`\n${checks - failures}/${checks} level checks passed`);
if (failures > 0) process.exitCode = 1;
