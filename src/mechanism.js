/**
 * The mechanism: points whose positions are *consequences*, and a crank that asks them.
 *
 * There is no dynamics here and no timestep, which is the point. Every joint position is the
 * solution of a system of circle equations, so a pose does not drift, does not depend on how
 * fast the frame ran, and can be checked against the two-bar case where the answer is known in
 * closed form. A player dragging a pivot gets the same arithmetic as a test at a thousand
 * angles.
 *
 * Three kinds of point are enough to build the whole family -- Watt's beam, Chebyshev's
 * straight-line, the peaucellier inversor:
 *
 *   `drive`  a point turning about an anchor at radius `r`. This is the crank, and the only
 *            thing in the box that moves on its own.
 *   `dyad`   a point held `r1` from one existing point and `r2` from another. Two circles meet
 *            in two places; the `branch` picks which, and that choice is what makes a
 *            linkage fold the other way.
 *   `rigid`  a point welded to the frame of the segment `a`->`b`, at (`ox`, `oy`) in that
 *            frame. This is where a coupler curve comes from: a point *on* the moving bar,
 *            not on a joint, and it is why the shapes get interesting.
 *
 * A dyad with no intersection is not an error to swallow. It means the bars are too short to
 * reach, the crank has jammed, and the drawing has to say so: `solve` returns a gap there and
 * the trace stops where the metal stops.
 */

/** A point that cannot move, welded to the paper. */
export function anchor (x, y) {
  return { kind: 'anchor', x, y };
}

/** The crank: `point` turns about `about` at radius `radius`, offset by `phase` radians. */
export function drive (id, about, radius, phase = 0) {
  return { id, kind: 'drive', about, radius, phase };
}

/**
 * `id` is held `r1` from `a` and `r2` from `b`.
 *
 * `branch` +1 and -1 are the two crossings, which is the only way to say it when the two are
 * mirror images with nothing to tell them apart -- that choice is what makes a linkage fold the
 * other way. `away` names the point this one must not land on, at every pose rather than only
 * the first, and is how a rhombus says "the vertex opposite Q" and "the other joint, not A
 * itself": the bar lengths are also satisfied by that point, and a folded cell answers the
 * lengths and defeats the theorem. Every pose, because the two crossings merge at a dead centre
 * and a hint chosen where the candidates coincide is a coin flip -- which is how a single orphan
 * point came to sit alone at the tip of an inversor stroke.
 */
export function dyad (id, a, r1, b, r2, branch = 1, away = null) {
  return { id, kind: 'dyad', a, r1, b, r2, branch, away };
}

/** A point rigid on the frame a->b: ox along the bar from `a`, oy across it. */
export function rigid (id, a, b, ox, oy) {
  return { id, kind: 'rigid', a, b, ox, oy };
}

/**
 * Where two circles of radii `r1` at `c1` and `r2` at `c2` cross.
 *
 * Returns both crossings, or null when they do not meet. The test is on `hSquared` before the
 * square root, and the tolerance is relative to the geometry rather than absolute: two circles
 * that graze at a radius of a metre and two that graze at a micron are both exactly touching,
 * and an absolute epsilon would call one of them a jam.
 */
export function circleCross (c1, r1, c2, r2, slack = 1e-9) {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);
  // Concentric circles either coincide forever or never meet; neither has an answer a linkage
  // could use, and dividing by d would hand back NaN instead of a refusal.
  if (d <= slack * Math.max(r1, r2, 1)) return null;
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSquared = r1 * r1 - a * a;
  if (hSquared < -slack * (r1 * r1 + r2 * r2)) return null;
  const h = Math.sqrt(Math.max(0, hSquared));
  const ex = dx / d;
  const ey = dy / d;
  const base = { x: c1.x + a * ex, y: c1.y + a * ey };
  return [
    { x: base.x - h * ey, y: base.y + h * ex },
    { x: base.x + h * ey, y: base.y - h * ex },
  ];
}

/** A box of parts: the anchors that pin it down, the points above, and what the pen follows. */
export class Mechanism {
  /** @param parts  anchors then points, in dependency order: a point may only refer to earlier ids. */
  constructor (parts, pen) {
    this.parts = parts;
    this.anchors = parts.filter((p) => p.kind === 'anchor');
    this.points = parts.filter((p) => p.kind !== 'anchor');
    this.pen = pen;
    /** Ground pivots are posed as g0, g1... in the order declared, and drawing them wants the names. */
    this.anchorIds = this.anchors.map((_, i) => `g${i}`);
    /** The one thing that moves on its own, so the page can put a handle on it without being told. */
    this.driveId = this.points.find((p) => p.kind === 'drive')?.id ?? null;
    /** The part carrying the pen, when the pen rides a rigid plate rather than a joint. */
    this.penParent = this.points.find((p) => p.kind === 'rigid' && p.id === pen) ?? null;
  }

  /**
   * Pose the mechanism at crank angle `theta`, returning a plain id -> point object.
   *
   * `previous` gives the pose the frame before, and a dyad picks the crossing nearest its point
   * there rather than trusting a stored branch for the whole sweep. That is what keeps a
   * coupler curve one curve: the branch that describes the metal is the one the crank was
   * already on, and near a dead centre the stored branch and the physical one disagree.
   */
  solve (theta, previous = null) {
    const at = Object.create(null);
    for (const [i, a] of this.anchors.entries()) at[`g${i}`] = { x: a.x, y: a.y };
    for (const part of this.points) {
      const where = (id) => {
        const p = at[id];
        if (p === undefined) throw new Error(`${part.id} refers to ${id}, which is not posed`);
        return p;
      };
      if (part.kind === 'drive') {
        const c = where(part.about);
        const a = theta + part.phase;
        at[part.id] = { x: c.x + part.radius * Math.cos(a), y: c.y + part.radius * Math.sin(a) };
        continue;
      }
      if (part.kind === 'rigid') {
        const a = where(part.a);
        const b = where(part.b);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len === 0) return null;
        const ex = (b.x - a.x) / len;
        const ey = (b.y - a.y) / len;
        at[part.id] = { x: a.x + part.ox * ex - part.oy * ey, y: a.y + part.ox * ey + part.oy * ex };
        continue;
      }
      const crossings = circleCross(where(part.a), part.r1, where(part.b), part.r2);
      if (crossings === null) return null;
      let both = crossings;
      if (part.away !== null) {
        const from = where(part.away);
        const squared = (q) => (q.x - from.x) ** 2 + (q.y - from.y) ** 2;
        both = squared(crossings[0]) <= squared(crossings[1]) ? [crossings[1]] : [crossings[0]];
      }
      const hint = previous === undefined || previous === null ? null : previous[part.id];
      if (hint === null || hint === undefined) {
        at[part.id] = both[part.branch === 1 ? 0 : both.length - 1];
        continue;
      }
      let pick = both[0];
      let best = Infinity;
      for (const q of both) {
        const d = (q.x - hint.x) ** 2 + (q.y - hint.y) ** 2;
        if (d < best) {
          best = d;
          pick = q;
        }
      }
      at[part.id] = pick;
    }
    return at;
  }

  /**
   * The pen's path over one turn of the crank, broken where the bars cannot assemble.
   *
   * Each point carries the sample index it came from, which is the crank angle it stands for.
   * The page needs that to paint the ink still wet behind the pen: the path crosses itself, so
   * "the part I have just drawn" is a fact about angle and not about distance along the curve.
   */
  trace (samples = 240) {
    const strokes = [];
    let stroke = null;
    let pose = null;
    for (let i = 0; i <= samples; i += 1) {
      const next = this.solve((2 * Math.PI * i) / samples, pose);
      if (next === null) {
        stroke = null;
        // A gap is a dead centre, and across one the two crossings merge and exchange, so the
        // last pose that worked is the worst possible hint: it is equidistant from both answers.
        // Re-assemble from the declared branch instead -- that is what `branch` and `away` are
        // for -- and walk on from there. Holding the stale pose instead lost the far half of
        // every inversor stroke, because A and B merged and came back on the same side.
        pose = null;
        continue;
      }
      pose = next;
      const p = next[this.pen];
      if (stroke === null) {
        stroke = [];
        strokes.push(stroke);
      }
      stroke.push({ x: p.x, y: p.y, i });
    }
    const closed = strokes.length === 1 && strokes[0].length > 2
      && Math.hypot(strokes[0][0].x - strokes[0][strokes[0].length - 1].x,
        strokes[0][0].y - strokes[0][strokes[0].length - 1].y) < 1e-9;
    return { strokes, closed };
  }

  /**
   * The pose at the legal crank angle nearest `theta`, or null when no angle assembles.
   *
   * The page needs this on a level whose very first frame is jammed, where there is no last legal
   * pose to keep on the paper and a blank sheet reads as a broken page rather than as a jam. The
   * probes go outwards both ways and each is solved from the declared branch -- the same restart
   * `trace` uses across a dead centre -- so a fallback is a pose the ribbon itself is drawn from.
   */
  nearestPose (theta, probes = 72) {
    for (let k = 1; k <= probes; k += 1) {
      const spread = (2 * Math.PI * k) / probes;
      for (const a of [theta + spread, theta - spread]) {
        const pose = this.solve(a, null);
        if (pose !== null) return pose;
      }
    }
    return null;
  }
}

/**
 * Grashof's rule, which says whether anything in a four-bar can turn all the way round.
 *
 * With bar lengths sorted `s <= m <= n <= l`, a link can revolve if and only if
 * `s + l <= m + n`. Equal is the change point, where the linkage passes through fully folded
 * poses and the crank hesitates: the trace of a change-point four-bar is a curve with a
 * dead stop in it, which is what the player feels as a jam.
 */
export function grashof (lengths) {
  const sorted = [...lengths].sort((a, b) => a - b);
  const [s, m, n, l] = sorted;
  const margin = (m + n) - (s + l);
  return {
    revolvable: margin >= 0,
    margin,
    class: margin > 1e-12 ? 'grashof' : margin < -1e-12 ? 'non-grashof' : 'change-point',
  };
}
