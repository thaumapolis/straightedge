/**
 * What the page prints under the drawing, measured from the trace it just made.
 *
 * The numbers are the argument for playing: "the crank jams for a third of the turn" and "this
 * line is straight to one part in ten trillion" are both read off the same solved geometry the
 * ribbon is drawn from, so a level cannot advertise something the mechanism does not do.
 */

/** Perpendicular total-least-squares deviation of a run of points, and its length along the fit. */
export function fit (pts) {
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const p of pts) {
    cxx += (p.x - mx) ** 2;
    cxy += (p.x - mx) * (p.y - my);
    cyy += (p.y - my) ** 2;
  }
  const axis = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let deviation = 0;
  for (const p of pts) {
    deviation = Math.max(deviation, Math.abs((p.x - mx) * Math.sin(axis) - (p.y - my) * Math.cos(axis)));
  }
  let length = 0;
  for (let i = 1; i < n; i += 1) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return { deviation, length, mx, my, axis };
}

/**
 * The flattest run of `target` centimetres along a stroke.
 *
 * Windows are measured by arc length and not by point count, because a coupler curve slows to a
 * stop at its turnarounds and a window there is trivially straight while saying nothing.
 */
export function flattest (pts, target) {
  if (pts.length < 3) return null;
  let best = null;
  let j = 0;
  let arc = 0;
  for (let i = 0; i < pts.length; i += 1) {
    while (j < pts.length - 1 && arc < target) {
      j += 1;
      arc += Math.hypot(pts[j].x - pts[j - 1].x, pts[j].y - pts[j - 1].y);
    }
    if (arc < target) break;
    const f = fit(pts.slice(i, j + 1));
    if (best === null || f.deviation < best.deviation) best = f;
    if (i + 1 < pts.length) arc -= Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return best;
}

function percent (x) {
  return `${(100 * x).toFixed(0)}%`;
}

/**
 * The lines to show under the sheet, for this level and this geometry.
 *
 * `readout` on the level chooses the special measurement; every level gets the turn coverage,
 * which is the one number that explains a broken ribbon without a paragraph.
 */
/**
 * The four bars of a crank-rocker, read off the rig: crank, coupler, rocker, ground.
 *
 * Recognised from the parts rather than declared by the level, so the verdict printed under the
 * sheet belongs to the machine on the paper and not to a copy of its numbers kept nearby.
 */
export function fourBar (rig) {
  const crank = rig.points.find((x) => x.kind === 'drive');
  const rocker = rig.points.find((x) => x.kind === 'dyad' && x.a === crank?.id);
  const ground = rig.anchors[0];
  const other = rig.anchors[1];
  if (crank === undefined || rocker === undefined || ground === undefined || other === undefined) return null;
  if (!rig.anchorIds.includes(rocker.b)) return null;
  return [crank.radius, rocker.r1, rocker.r2, Math.hypot(other.x - ground.x, other.y - ground.y)];
}

/** The lines to show under the sheet, for this level and this geometry. */
export function summary (level, rig, trace, samples) {
  const covered = trace.strokes.reduce((a, s) => a + s.length, 0) / (samples + 1);
  const lines = [{
    label: 'crank',
    value: covered > 0.999 ? 'turns the whole way' : `jams: ${Math.round(100 * covered)}% of the turn assembles`,
  }];

  const pts = trace.strokes.flat();
  if (pts.length < 3) return lines;

  // A level asks for the lines it needs, in order, rather than owning any of the wording: sheet 5
  // wants Grashof's verdict and the flatness together, and both are already written.
  for (const kind of [level.readout].flat()) switch (kind) {
    case 'radius': {
      // The one thing level one is about: however the pivot moves, the pen is welded at a fixed
      // reach, which is why its path can only ever be a circle.
      const parent = rig.penParent;
      const reach = Math.hypot(parent.ox, parent.oy);
      lines.push({ label: 'pen stays', value: `${reach.toFixed(2)} cm from the pivot` });
      break;
    }
    case 'grashof': {
      const bars = fourBar(rig);
      if (bars !== null) {
        const sorted = [...bars].sort((a, b) => a - b);
        const margin = sorted[1] + sorted[2] - sorted[0] - sorted[3];
        // The crank chip above already says whether this machine turns, so this one carries what
        // that chip cannot: how close the bar lengths are to the limit, and which way. The rule
        // itself is spelled out in the sheet's own brief and legend rather than as a formula here.
        lines.push({
          label: 'grashof',
          value: margin >= 0 ? `holds with ${margin.toFixed(2)} cm of slack` : `fails, ${Math.abs(margin).toFixed(2)} cm too long`,
        });
      }
      break;
    }
    case 'flatness': {
      const flat = flattest(pts, 4);
      if (flat !== null) {
        const mm = flat.deviation * 10;
        lines.push({
          label: 'flattest 4 cm',
          value: flat.deviation === 0 ? 'dead true' : `${mm.toFixed(mm < 1 ? 2 : 1)} mm off a rule`,
        });
      }
      break;
    }
    case 'inversor': {
      // Every pose of the pen should share one x. That is the theorem, so print the spread rather
      // than a claim: the player can check it against the gates being hit.
      const xs = pts.map((q) => q.x);
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      const half = (hi - lo) / 2;
      const mid = (lo + hi) / 2;
      // A ratio between two numbers of the same size is not a measurement of straightness. Until
      // the swing has collapsed to a hundredth of the reach the pen is on a circle, so the line
      // says so plainly and gives the swing -- the number the player is trying to shrink.
      if (half > 0.01 * Math.abs(mid)) {
        lines.push({ label: 'pen x', value: `swings ${(2 * half).toFixed(2)} cm, not a line yet` });
        break;
      }
      lines.push({ label: 'pen x', value: `${mid.toFixed(4)} cm` });
      lines.push({
        label: 'off true',
        value: half === 0
          ? 'exactly nil'
          : `1 part in ${Math.round(Math.abs(mid) / half).toLocaleString('en-GB')}`,
      });
      break;
    }
    default:
      break;
  }
  return lines;
}
