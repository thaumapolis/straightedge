/**
 * Drawing the sheet: a drafting table rather than a diagram.
 *
 * Everything on the canvas is drawn to scale, because the levels are geometry the player is
 * meant to read -- a bar labelled 750 mm is 750 mm of the paper, and the same rule that puts a
 * gate on a curve is visible as a bar that reaches or does not. Colour carries meaning and
 * nothing else: steel is a bar, brass is a pivot, crimson is what the pen has done, blue is a
 * target, green means the target is met.
 *
 * A jam is painted, not swallowed. When the crank reaches an angle the bars cannot assemble at,
 * the rig stays where it was last legal and goes red under a badge saying so -- the alternative
 * is an empty canvas at the moment the mechanism is being most interesting.
 */

const INK = '#1d2b36';
const STEEL_LIGHT = '#e3e8ec';
const STEEL_DARK = '#93a2ae';
const BRASS = '#b9862f';
const BRASS_DARK = '#7d5a1c';
const PEN = '#b4232a';
const GATE = '#1f5f9e';
const DONE = '#2c7a52';
const PAPER = '#f3eee3';

/** Fit the level's view box into the canvas, keeping the world square and centred. */
export function viewport (box, width, height, pad) {
  const w = box.x1 - box.x0;
  const y = box.y1 - box.y0;
  const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / y);
  const ox = (width - w * scale) / 2;
  const oy = (height - y * scale) / 2;
  return {
    scale,
    to: (p) => ({ x: ox + (p.x - box.x0) * scale, y: oy + (box.y1 - p.y) * scale }),
    from: (q) => ({ x: (q.x - ox) / scale + box.x0, y: box.y1 - (q.y - oy) / scale }),
  };
}

function roundRect (ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paper (ctx, view, width, height) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
  // The grid is drawn in world centimetres, so it thickens and thins with the zoom and the
  // paper is legible as a scale rather than as texture.
  const minor = 1;
  const top = view.from({ x: 0, y: 0 });
  const bottom = view.from({ x: width, y: height });
  ctx.lineWidth = 1;
  for (const [step, stroke] of [[minor, 'rgba(29,43,54,0.07)'], [5 * minor, 'rgba(29,43,54,0.16)']]) {
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    for (let x = Math.ceil(bottom.x / step) * step; x <= top.x; x += step) {
      const a = view.to({ x, y: bottom.y });
      const b = view.to({ x, y: top.y });
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let y = Math.ceil(bottom.y / step) * step; y <= top.y; y += step) {
      const a = view.to({ x: bottom.x, y });
      const b = view.to({ x: top.x, y });
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }
  // Faint so the middle of the sheet, where the work is, reads brighter than its edges.
  const vignette = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.2,
    width / 2, height / 2, Math.max(width, height) * 0.72);
  vignette.addColorStop(0, 'rgba(255,252,244,0.35)');
  vignette.addColorStop(1, 'rgba(120,104,80,0.13)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function scaleBar (ctx, view) {
  const a = view.to({ x: 0, y: 0 });
  const b = view.to({ x: 5, y: 0 });
  const y = a.y;
  ctx.strokeStyle = 'rgba(29,43,54,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(a.x, y + 14);
  ctx.lineTo(a.x + 5 * view.scale, y + 14);
  ctx.stroke();
  ctx.fillStyle = 'rgba(29,43,54,0.6)';
  ctx.font = '11px "DejaVu Sans Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('5 cm', a.x, y + 30);
}

/** The engineering symbol for "bolted to the earth": a line and a fan of short strokes. */
function ground (ctx, at, scale) {
  const w = Math.max(13, 0.9 * scale);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(at.x - w / 2, at.y + w * 0.55);
  ctx.lineTo(at.x + w / 2, at.y + w * 0.55);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i <= 4; i += 1) {
    const x = at.x - w / 2 + (i * w) / 4;
    ctx.moveTo(x, at.y + w * 0.55);
    ctx.lineTo(x - w * 0.28, at.y + w * 0.95);
  }
  ctx.stroke();
}

/** A machined link: a capsule with a bore at each end, shaded so it reads as metal. */
function bar (ctx, a, b, widthPx, label) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(dy, dx));
  const r = widthPx / 2;
  const shade = ctx.createLinearGradient(0, -r, 0, r);
  shade.addColorStop(0, STEEL_LIGHT);
  shade.addColorStop(0.45, '#c3cdd5');
  shade.addColorStop(1, STEEL_DARK);
  ctx.fillStyle = shade;
  ctx.strokeStyle = 'rgba(29,43,54,0.75)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI / 2, -Math.PI / 2);
  ctx.arc(len, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (const x of [0, len]) {
    ctx.beginPath();
    ctx.arc(x, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243,238,227,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(29,43,54,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (label !== undefined) {
    ctx.save();
    if (dy < 0 || (dy === 0 && dx < 0)) ctx.rotate(Math.PI);
    ctx.fillStyle = 'rgba(29,43,54,0.62)';
    ctx.font = `${Math.max(9, Math.min(12, r * 0.8))}px "DejaVu Sans Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, len / 2, -r - 8);
    ctx.restore();
  }
  ctx.restore();
}

function pivot (ctx, at, radiusPx, highlight) {
  if (highlight) {
    // A ring of air around anything the player can move, so "draggable" is visible rather than
    // discovered. Sized in pixels, because a hit target is a pixel fact and not a centimetre one.
    ctx.strokeStyle = 'rgba(31,95,158,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(at.x, at.y, radiusPx + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const g = ctx.createRadialGradient(at.x - radiusPx * 0.4, at.y - radiusPx * 0.4, radiusPx * 0.2, at.x, at.y, radiusPx);
  g.addColorStop(0, '#e8c877');
  g.addColorStop(0.6, BRASS);
  g.addColorStop(1, BRASS_DARK);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radiusPx, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(29,43,54,0.8)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

function ribbon (ctx, view, trace, at, samples) {
  for (const stroke of trace.strokes) {
    if (stroke.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < stroke.length; i += 1) {
      const q = view.to(stroke[i]);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = 'rgba(180,35,42,0.32)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Ink still wet: the stretch of path the pen has just laid down. The slice is chosen by sample
  // index rather than by nearness, because a coupler curve crosses itself and the pen passes the
  // crossing twice in a turn.
  const behind = Math.max(6, Math.round(samples * 0.07));
  for (const stroke of trace.strokes) {
    const slice = stroke.filter((q) => q.i <= at && q.i >= at - behind);
    if (slice.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < slice.length; i += 1) {
      const q = view.to(slice[i]);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = PEN;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function gate (ctx, at, rPx, hit) {
  ctx.strokeStyle = hit ? DONE : GATE;
  ctx.fillStyle = hit ? 'rgba(44,122,82,0.18)' : 'rgba(31,95,158,0.10)';
  ctx.lineWidth = hit ? 2.4 : 1.8;
  ctx.beginPath();
  ctx.arc(at.x, at.y, rPx, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(at.x, at.y, rPx * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  if (!hit) {
    ctx.beginPath();
    ctx.moveTo(at.x - rPx - 5, at.y);
    ctx.lineTo(at.x + rPx + 5, at.y);
    ctx.moveTo(at.x, at.y - rPx - 5);
    ctx.lineTo(at.x, at.y + rPx + 5);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function badge (ctx, at, text, colour) {
  ctx.font = '13px "DejaVu Sans", sans-serif';
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = colour;
  roundRect(ctx, at.x - w / 2, at.y - 12, w, 24, 5);
  ctx.fill();
  ctx.fillStyle = '#f7f3ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, at.x, at.y + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/**
 * One frame. `pose` is the current assembly (or the last legal one), `jammed` says whether the
 * crank angle itself is out of reach, and `gateHits` is parallel to level.gates.
 */
export function draw (ctx, opts) {
  const { view, width, height, level, rig, pose, trace, at, samples, jammed, crankId, dragIds } = opts;
  paper(ctx, view, width, height);
  scaleBar(ctx, view);

  ribbon(ctx, view, trace, at, samples);

  for (const g of level.gates) {
    gate(ctx, view.to(g), Math.max(11, g.r * view.scale), g.hit);
  }

  if (pose === null) {
    badge(ctx, { x: width / 2, y: height / 2 }, 'no pose to draw', PEN);
    return;
  }

  const world = (id) => view.to(pose[id]);
  const anchorPoses = rig.anchorIds.map((id) => ({ id, at: view.to(pose[id]) }));
  for (const a of anchorPoses) ground(ctx, a.at, view.scale);

  // The coupler plate: the triangle the pen rides on, drawn behind the bars so the pen reads as
  // part of the moving body and not as a dot parked nearby.
  if (rig.penParent !== null) {
    const a = world(rig.penParent.a);
    const b = world(rig.penParent.b);
    const p = world(level.pen);
    ctx.fillStyle = 'rgba(147,162,174,0.30)';
    ctx.strokeStyle = 'rgba(29,43,54,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const tint = jammed ? PEN : undefined;
  for (const part of rig.parts) {
    if (part.kind === 'anchor') continue;
    const ends = part.kind === 'drive'
      ? [pose[part.about], pose[part.id]]
      : part.kind === 'rigid'
        ? [pose[part.a], pose[part.b]]
        : [pose[part.a], pose[part.id]];
    const a = view.to(ends[0]);
    const b = view.to(ends[1]);
    const millimetres = Math.round(10 * Math.hypot(ends[1].x - ends[0].x, ends[1].y - ends[0].y));
    bar(ctx, a, b, Math.max(7, Math.min(13, view.scale * 0.42)), `${millimetres}`);
    if (tint !== undefined) {
      ctx.strokeStyle = tint;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  for (const part of rig.points) {
    const spot = world(part.id);
    pivot(ctx, spot, part.id === crankId ? 9 : 6.5, false);
  }
  for (const a of anchorPoses) pivot(ctx, a.at, 8, dragIds.includes(a.id));

  const pen = world(level.pen);
  ctx.fillStyle = PEN;
  ctx.beginPath();
  ctx.arc(pen.x, pen.y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(29,43,54,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // The crank ring: what to grab to turn the machine by hand.
  const crank = world(crankId);
  ctx.strokeStyle = 'rgba(180,35,42,0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.arc(crank.x, crank.y, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const g of level.gates) {
    if (g.hit) badge(ctx, view.to({ x: g.x, y: g.y - g.r - 0.9 }), 'met', DONE);
  }
  if (jammed) badge(ctx, { x: width / 2, y: 26 }, 'the bars cannot reach this angle', PEN);
}
