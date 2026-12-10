/**
 * The arithmetic the toy is made of, checked against the cases where the answer is known.
 *
 * The peaucellier test is the one this project exists for: an inversor of the right
 * proportions traces a line that is *exactly* straight, to round-off and not to a tolerance,
 * so the assertion is written as round-off -- and a mechanism built out of nothing but
 * rotations can be proved to draw with a ruler. Everything else here holds the solver to the
 * two-circle geometry it is supposed to be, so a branch bug cannot pass by tracing something
 * pretty.
 */
import { Mechanism, anchor, drive, dyad, rigid, circleCross, grashof } from '../src/mechanism.js';

let checks = 0;
let failures = 0;
function ok (claim, pass, detail) {
  checks += 1;
  if (!pass) failures += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${claim}${detail === undefined ? '' : ': ' + detail}`);
}

console.log('== two circles ==');
{
  const c = circleCross({ x: 0, y: 0 }, 5, { x: 6, y: 0 }, 5);
  const mirror = c === null ? null : Math.abs(c[0].y + c[1].y) < 1e-12 && Math.abs(c[0].x - 3) < 1e-12;
  ok('two 5s six apart cross at x=3, mirrored in y', mirror,
    c === null ? 'no crossing' : c.map((p) => `(${p.x.toFixed(3)}, ${p.y.toFixed(3)})`).join(' and '));
  ok('and the residuals are zero to round-off', c !== null && c.every(
    (p) => Math.abs(Math.hypot(p.x, p.y) - 5) < 1e-12 && Math.abs(Math.hypot(p.x - 6, p.y) - 5) < 1e-12),
    c === null ? 'no crossing' : c.map((p) => Math.abs(Math.hypot(p.x, p.y) - 5).toExponential(1)).join(' / '));
  ok('circles too far apart to meet are refused, not invented',
    circleCross({ x: 0, y: 0 }, 1, { x: 9, y: 0 }, 2) === null);
  ok('concentric circles are refused rather than divided by zero',
    circleCross({ x: 1, y: 1 }, 3, { x: 1, y: 1 }, 3) === null);
}

console.log('\n== a four-bar against the hand-calculated pose ==');
// Ground pivots 4 apart; crank 1.5, coupler 3.5, rocker 3.0. With the crank along +x the coupler
// node sits where two circles say it must, and that is arithmetic rather than a solver's opinion.
const fourBar = new Mechanism([
  anchor(0, 0), anchor(4, 0),
  drive('A', 'g0', 1.5),
  dyad('B', 'A', 3.5, 'g1', 3.0, 1),
], 'B');
{
  const at = fourBar.solve(0);
  const B = at.B;
  const want = circleCross({ x: 1.5, y: 0 }, 3.5, { x: 4, y: 0 }, 3.0)[0];
  ok('the coupler node is where the two bars cross', Math.hypot(B.x - want.x, B.y - want.y) < 1e-12,
    `(${B.x.toFixed(4)}, ${B.y.toFixed(4)})`);
  const err = Math.max(Math.abs(Math.hypot(B.x - at.A.x, B.y - at.A.y) - 3.5),
    Math.abs(Math.hypot(B.x - 4, B.y) - 3.0));
  ok('and both bars kept their length', err < 1e-12, `worst residual ${err.toExponential(1)} cm`);
}
{
  // A full turn must be solvable here, and the branch must never change under the player's hand:
  // the two solutions of the same pose are different machines.
  let pose = fourBar.solve(0);
  let gaps = 0;
  let switched = 0;
  for (let i = 1; i <= 720; i += 1) {
    const next = fourBar.solve((2 * Math.PI * i) / 720, pose);
    if (next === null) { gaps += 1; continue; }
    // The chosen crossing is the one above the ground line for this whole sweep.
    if (next.B.y < -1e-9) switched += 1;
    pose = next;
  }
  ok('this four-bar turns all the way round', gaps === 0, `${gaps} jammed steps of 720`);
  ok('and the branch stays on the same side of the frame', switched === 0, `${switched} crossings below the ground line`);
}

console.log('\n== Grashof, the rule that says whether anything can turn ==');
{
  const crankRocker = grashof([1.5, 3.5, 3.0, 4.0]);
  ok('1.5 + 4 against 3.5 + 3 is a Grashof crank-rocker', crankRocker.revolvable && crankRocker.class === 'grashof',
    `margin ${crankRocker.margin.toFixed(2)}`);
  const locked = grashof([1.0, 1.0, 1.0, 3.6]);
  ok('a bar longer than the other three added is not revolvable', !locked.revolvable,
    `margin ${locked.margin.toFixed(2)}`);
  const change = grashof([1, 2, 3, 4]);
  ok('and the equality case is named, because that is where the crank hesitates',
    change.class === 'change-point' && Math.abs(change.margin) < 1e-12, `margin ${change.margin}`);
  // The rule is a promise about the solver, so check the promise rather than the classification.
  // Ground 4, crank 1, coupler and rocker 2 each: 1 + 4 > 2 + 2, so nothing revolves, yet the
  // loop closes at all -- 4 < 1 + 2 + 2 -- so poses assemble near theta = 0 and jam either side.
  const jam = new Mechanism([anchor(0, 0), anchor(4, 0), drive('A', 'g0', 1.0), dyad('B', 'A', 2.0, 'g1', 2.0, 1)], 'B');
  const traced = jam.trace(360);
  const covered = traced.strokes.reduce((a, s) => a + s.length, 0);
  ok('a non-Grashof four-bar leaves gaps in the trace, exactly where it must',
    covered > 0 && covered < 361, `${covered} of 361 poses assemble`);
}

console.log('\n== the peaucellier inversor draws a straight line exactly ==');
{
  // The cell: O fixed, two long links of R to A and B, and a rhombus of side p on A, Q, B, P.
  // Then O, P and Q are collinear and OP x OQ = R^2 - p^2 for every pose. Driving Q round a
  // circle *through O* therefore inverts it, and the inverse of a circle through the centre of
  // inversion is an exact line -- so |OC| must equal the crank radius exactly. A driving circle
  // that misses O inverts to a circle, and the checks below would be measuring a hyperbola.
  // The cell is at its spindliest and the crank the shortest that still reaches, and both are
  // arithmetic: |OQ| runs from 0 to 2d, the bars only reach above R - p, and the cell folds
  // flat -- P onto Q, theorem and branch identity both lost -- at |OQ| = sqrt(R^2 - p^2). So a
  // driving circle is only usable while 2d stays under that fold, which is why d is 1.8 here and
  // not the 3.5 that first worked and then lost the trace past 112 degrees of crank.
  const R = 5;
  const p = 3;
  const d = 1.8;
  const k = R * R - p * p;
  const samples = 480;
  const inversor = new Mechanism([
    anchor(0, 0), // g0: O, the centre of inversion
    anchor(d, 0), // g1: C, with |OC| = d so Q's circle of radius d runs through O
    drive('Q', 'g1', d),
    dyad('A', 'Q', p, 'g0', R, 1),
    dyad('B', 'Q', p, 'g0', R, -1, 'A'), // the other joint, never A itself
    dyad('P', 'A', p, 'B', p, -1, 'Q'), // opposite Q, not Q folded
  ], 'P');
  const traced = inversor.trace(samples);
  const pts = traced.strokes.flat();
  // The bars reach only while R - p <= |OQ| <= R + p, and |OQ| = 2d|cos(phi/2)| dips under
  // R - p on the far side of the crank. The turn must break there and nowhere else, so the
  // size of the gap is arithmetic too rather than a number this test gave up on.
  const assembled = 2 * Math.acos((R - p) / (2 * d)) / Math.PI;
  ok('the cell never passes through its flat pose, where P would coincide with Q',
    pts.every((q) => Math.hypot(q.x, q.y) > Math.sqrt(k) - 1e-12) && 2 * d < Math.sqrt(k),
    `fold at OP = ${Math.sqrt(k).toFixed(2)}, closest pose ${Math.min(...pts.map((q) => Math.hypot(q.x, q.y))).toFixed(3)}, drive reaches only ${2 * d}`);
  ok('it jams where the bars stop reaching, and nowhere else',
    traced.strokes.length === 2 && Math.abs(pts.length / (samples + 1) - assembled) < 0.01,
    `${traced.strokes.length} strokes, ${(100 * pts.length / (samples + 1)).toFixed(1)}% assembled against ${(100 * assembled).toFixed(1)}% by arithmetic`);

  // Total least squares, because the line this cell draws is perpendicular to OC: fitting
  // y = mx + b divides by a variance that goes to zero there. The fit is the principal axis of
  // the cloud, and the residual is a perpendicular distance, which is what "straight" means.
  const n = pts.length;
  const mx = pts.reduce((a, q) => a + q.x, 0) / n;
  const my = pts.reduce((a, q) => a + q.y, 0) / n;
  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const q of pts) {
    cxx += (q.x - mx) ** 2;
    cxy += (q.x - mx) * (q.y - my);
    cyy += (q.y - my) ** 2;
  }
  const axis = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let worst = 0;
  let half = 0;
  for (const q of pts) {
    const dx = q.x - mx;
    const dy = q.y - my;
    worst = Math.max(worst, Math.abs(dx * Math.sin(axis) - dy * Math.cos(axis)));
    half = Math.max(half, Math.abs(dx * Math.cos(axis) + dy * Math.sin(axis)));
  }
  ok('the traced curve is straight to round-off, not to a tolerance', worst < 1e-9,
    `worst ${worst.toExponential(1)} cm off, across a ${(2 * half).toFixed(2)} cm stroke`);

  // And the reason why, measured rather than quoted: the product OP.OQ is the constant that
  // makes an inversor an inversor. Continuity is carried pose to pose, because the two crossings
  // for P are Q itself and the point the rhombus actually holds -- the folded assembly is a
  // legal answer to the two circles and a useless answer for the theorem.
  let lo = Infinity;
  let hi = -Infinity;
  let pose = null;
  for (let i = 0; i <= 720; i += 1) {
    const at = inversor.solve((2 * Math.PI * i) / 720, pose);
    if (at === null) continue;
    pose = at;
    const product = Math.hypot(at.P.x, at.P.y) * Math.hypot(at.Q.x, at.Q.y);
    lo = Math.min(lo, product);
    hi = Math.max(hi, product);
  }
  ok('OP times OQ is constant, which is the whole theorem', hi - lo < 1e-9,
    `${k.toFixed(1)} expected, measured ${lo.toFixed(9)} to ${hi.toFixed(9)}`);
  // The deviation is round-off, so the mean x is the line's x to the same accuracy.
  ok('and the line sits where inversion says it must', Math.abs(mx - k / (2 * d)) < 1e-9,
    `x = ${mx.toFixed(9)} against (R^2 - p^2) / 2|OC| = ${(k / (2 * d)).toFixed(9)}`);
}

console.log('\n== a coupler point is welded, not tied ==');
{
  const bar = new Mechanism([anchor(0, 0), drive('A', 'g0', 2), rigid('P', 'g0', 'A', 1, 1)], 'P');
  const pts = bar.trace(200).strokes.flat();
  const radii = pts.map((q) => Math.hypot(q.x, q.y));
  ok('a point rigid on a turning bar keeps its distance from the pivot',
    Math.max(...radii) - Math.min(...radii) < 1e-12,
    `spread ${(Math.max(...radii) - Math.min(...radii)).toExponential(1)} cm`);
  ok('and it is offset, so the path is a circle of its own radius',
    Math.abs(radii[0] - Math.hypot(1, 1)) < 1e-12, `r ${radii[0].toFixed(6)} against sqrt(2)`);
}

console.log('\n== a jam still puts a machine on the paper ==');
{
  // Ground 4, crank 1, coupler and rocker 2 each: 1 + 4 > 2 + 2 so nothing revolves, and the
  // loop closes only while |A - g1| <= 4, which is cos theta >= 1/8. theta = pi is deep in the
  // jam, and the page has to show something there rather than an empty sheet.
  const jam = new Mechanism([anchor(0, 0), anchor(4, 0), drive('A', 'g0', 1.0), dyad('B', 'A', 2.0, 'g1', 2.0, 1)], 'B');
  const probe = (2 * Math.PI) / 72;
  ok('the jammed angle really has no pose, so a fallback is all the player would get',
    jam.solve(Math.PI, null) === null);
  const back = jam.nearestPose(Math.PI);
  ok('the nearest angle that assembles is found', back !== null);
  if (back !== null) {
    const residual = [Math.abs(Math.hypot(back.B.x - back.A.x, back.B.y - back.A.y) - 2),
      Math.abs(Math.hypot(back.B.x - 4, back.B.y) - 2)];
    ok('and it is a pose of this machine, not an invented picture: both bars kept their length',
      Math.max(...residual) < 1e-9, `worst ${Math.max(...residual).toExponential(1)} cm`);
    const onCircle = Math.abs(Math.hypot(back.A.x, back.A.y) - 1);
    let delta = Math.abs(Math.atan2(back.A.y, back.A.x) - Math.PI);
    delta = Math.min(delta, 2 * Math.PI - delta);
    // The first legal angle is this far from the jam, and the probes step by `probe`, so the
    // answer may overshoot the boundary by one step and must not stop short of it.
    const edge = Math.PI - Math.acos(1 / 8);
    ok('with the crank still on its circle, within one probe of the closest legal angle',
      onCircle < 1e-12 && delta >= edge - 1e-9 && delta - edge <= probe,
      `${delta.toFixed(4)} rad from the jam, boundary at ${edge.toFixed(4)}, probe ${probe.toFixed(4)}`);
  }
  // The bars too short to reach at any angle: a fallback that returned a pose here would be the
  // same lie in the other direction.
  const impossible = new Mechanism([anchor(0, 0), anchor(9, 0), drive('A', 'g0', 1.0), dyad('B', 'A', 1.0, 'g1', 1.0, 1)], 'B');
  ok('a rig that never assembles returns nothing rather than a pose', impossible.nearestPose(0) === null);
}

console.log(`\n${checks - failures}/${checks} mechanism checks passed`);
if (failures > 0) process.exitCode = 1;
