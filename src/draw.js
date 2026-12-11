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

import { nearestMiss } from './levels.js';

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

/** Drop and restore a cast shadow together, so no draw call can leave one on for its neighbour. */
function shadow (ctx, blur, dx, dy, colour) {
  ctx.shadowColor = colour;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = dx;
  ctx.shadowOffsetY = dy;
}

function unshadow (ctx) {
  shadow(ctx, 0, 0, 0, 'transparent');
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

/**
 * The border a printed sheet carries, for the four sheets that are nothing but paper.
 *
 * Sheets 1-4 fit the view to the mechanism, so the emptiness around the rig is not distinguishable
 * from the page -- in portrait on a phone it reads as a screen that drew half a thing. The same
 * pixels inside a rule, with corner marks trimmed true and a notch every 5 cm, read as margin
 * instead, and teach the edge that sheet 5 will ask the player to keep the whole rig inside.
 */
function sheetFrame (ctx, width, height, scale) {
  const m = 13;
  ctx.strokeStyle = 'rgba(29,43,54,0.2)';
  ctx.lineWidth = 1;
  ctx.strokeRect(m + 0.5, m + 0.5, width - 2 * m - 1, height - 2 * m - 1);
  ctx.strokeStyle = 'rgba(29,43,54,0.34)';
  ctx.lineWidth = 1.4;
  const corners = [[m, m, 1, 1], [width - m, m, -1, 1], [m, height - m, 1, -1], [width - m, height - m, -1, -1]];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * 12, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * 12);
    ctx.stroke();
  }
  const step = 5 * scale;
  if (step < 22) return;
  // Counted out from the centre, so the row of notches is symmetric on a sheet of any size.
  ctx.strokeStyle = 'rgba(29,43,54,0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = -Math.floor(width / 2 / step); k <= Math.floor(width / 2 / step); k += 1) {
    const x = Math.round(width / 2 + k * step) + 0.5;
    ctx.moveTo(x, m);
    ctx.lineTo(x, m + 6);
    ctx.moveTo(x, height - m);
    ctx.lineTo(x, height - m - 6);
  }
  for (let k = -Math.floor(height / 2 / step); k <= Math.floor(height / 2 / step); k += 1) {
    const y = Math.round(height / 2 + k * step) + 0.5;
    ctx.moveTo(m, y);
    ctx.lineTo(m + 6, y);
    ctx.moveTo(width - m, y);
    ctx.lineTo(width - m - 6, y);
  }
  ctx.stroke();
}

/** The corner block a drawing sheet carries: what this is, and what the scale means. */
function titleBlock (ctx, view, width, height, level, number, total) {
  const x = 24;
  const bar = height - 46;
  ctx.strokeStyle = 'rgba(29,43,54,0.5)';
  ctx.lineWidth = 1.5;
  const w = Math.min(120, 5 * view.scale);
  ctx.beginPath();
  ctx.moveTo(x, bar);
  ctx.lineTo(x + w, bar);
  for (const t of [0, 1]) {
    ctx.moveTo(x + t * w, bar - 4);
    ctx.lineTo(x + t * w, bar + 4);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(29,43,54,0.62)';
  ctx.font = '11px "DejaVu Sans Mono", monospace';
  ctx.fillText('5 cm', x, bar - 9);
  if (height < 340) return;
  ctx.font = '10.5px "DejaVu Sans Mono", monospace';
  ctx.fillStyle = 'rgba(29,43,54,0.5)';
  ctx.fillText('STRAIGHTEDGE', x, height - 30);
  ctx.fillStyle = 'rgba(29,43,54,0.72)';
  ctx.fillText(`SHEET ${number} / ${total}`, x, height - 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(29,43,54,0.5)';
  ctx.fillText(level.title.toUpperCase(), width - 24, height - 18);
  ctx.textAlign = 'left';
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
function bar (ctx, a, b, widthPx) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const theta = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(theta);
  const r = widthPx / 2;
  const shade = ctx.createLinearGradient(0, -r, 0, r);
  shade.addColorStop(0, '#f4f7f9');
  shade.addColorStop(0.3, STEEL_LIGHT);
  shade.addColorStop(0.66, '#aab7c1');
  shade.addColorStop(1, STEEL_DARK);
  // A canvas shadow offset is written in the current space, and this space is rotated by theta, so
  // the drop is counter-rotated to land down the *screen*. Without that, every bar casts its
  // shadow along its own axis and the rig reads as flat as it is.
  shadow(ctx, 9, 5 * Math.sin(theta), 5 * Math.cos(theta), 'rgba(29,43,54,0.3)');
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI / 2, -Math.PI / 2);
  ctx.arc(len, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fillStyle = shade;
  ctx.fill();
  unshadow(ctx);
  ctx.strokeStyle = 'rgba(29,43,54,0.75)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // The streak along the machined top edge is what separates a bar from a grey sticker: pale steel
  // on cream paper has no contrast of its own, so it has to be modelled rather than hoped for.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(1.2, r * 0.24);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.3, -r * 0.5);
  ctx.lineTo(len - r * 0.3, -r * 0.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
  for (const x of [0, len]) {
    ctx.beginPath();
    ctx.arc(x, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243,238,227,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(29,43,54,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A bar's length, written flat beside it.
 *
 * Skipped below 120 px, because a label shorter than its own word looks like a defect, and drawn
 * with a paper halo, because two bars of the same length meet at a joint.
 *
 * `drawn` is the set of label boxes already printed this frame and `obstacles` is everything round
 * that a glyph must not sit on: pivots and gates. The rhombus of the inversor puts two 5.0 cm bars
 * shoulder to shoulder and both labels landed on the same 15 px offset, which printed as "5500cmm"
 * -- the one number on the paper the player is not allowed to guess, printed twice so that it reads
 * as neither. Spacing is tested box against box rather than anchor against anchor, because a label
 * is 55 px of glyph hung off one anchor, and two anchors 30 px apart still cross words.
 */
function barLabel (ctx, a, b, text, drawn, obstacles) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 120) return;
  const nx = -dy;
  const ny = dx;
  const n = Math.hypot(nx, ny) || 1;
  const side = ny / n > 0 ? -1 : 1;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const at = (off) => ({ x: mid.x + (off * nx) / n, y: mid.y + (off * ny) / n });
  ctx.font = '11px "DejaVu Sans Mono", monospace';
  const hw = ctx.measureText(text).width / 2 + 4;
  const hh = 9;
  const hits = (q) => drawn.some((r) => Math.abs(q.x - r.x) < hw + r.hw && Math.abs(q.y - r.y) < hh + r.hh)
    || obstacles.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < r.r + 4);
  let spot = null;
  for (const off of [15 * side, -15 * side, 32 * side, -32 * side]) {
    const q = at(off);
    if (!hits(q)) {
      spot = q;
      break;
    }
  }
  // Nothing free anywhere: print it anyway. A number the player cannot read is worse than a number
  // with a pivot behind it, and the halo keeps the glyphs standing.
  if (spot === null) spot = at(15 * side);
  drawn.push({ x: spot.x, y: spot.y, hw, hh });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lx = spot.x;
  const ly = spot.y;
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(243,238,227,0.9)';
  ctx.strokeText(text, lx, ly);
  ctx.fillStyle = 'rgba(29,43,54,0.6)';
  ctx.fillText(text, lx, ly);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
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
  shadow(ctx, 7, 0, 4, 'rgba(29,43,54,0.32)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radiusPx, 0, Math.PI * 2);
  ctx.fill();
  unshadow(ctx);
  ctx.strokeStyle = 'rgba(29,43,54,0.8)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

function ribbon (ctx, view, trace, at, samples, solved) {
  for (const stroke of trace.strokes) {
    if (stroke.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < stroke.length; i += 1) {
      const q = view.to(stroke[i]);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = solved ? 'rgba(180,35,42,0.72)' : 'rgba(180,35,42,0.45)';
    ctx.lineWidth = solved ? 3.4 : 2.5;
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
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/**
 * The distance the pen fell short, tied to the gate it fell short of.
 *
 * A dashed hair from the nearest point on the ribbon to the ring, ticked where it leaves the ink,
 * and the gap printed beside it. The hair is the part that answers "which gate?" and the number is
 * the part that answers "so what do I do" -- the player who is 4 mm out drags a little, and the
 * player who is 4 cm out moves the pivot across the sheet.
 */
function missNote (ctx, view, gateAt, from, cm, rPx, drawn, obstacles) {
  const g = view.to(gateAt);
  const q = view.to(from);
  ctx.strokeStyle = 'rgba(31,95,158,0.7)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(q.x, q.y);
  ctx.lineTo(g.x, g.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(q.x, q.y - 4);
  ctx.lineTo(q.x, q.y + 4);
  ctx.stroke();
  const mm = cm * 10;
  const text = cm >= 0.95 ? `${cm.toFixed(1)} cm short` : `${mm.toFixed(mm < 10 ? 1 : 0)} mm short`;
  ctx.font = '11px "DejaVu Sans Mono", monospace';
  const hw = ctx.measureText(text).width / 2 + 4;
  // Out past the ring along the leader, not at its midpoint: the closest traced point sits on the
  // ring's edge, so a midpoint anchor prints straight over the target on the sheet-5 start, where
  // the miss is 0.2 mm and the leader is shorter than the word for it.
  const run = Math.hypot(q.x - g.x, q.y - g.y);
  const ux = run > 0.5 ? (q.x - g.x) / run : 1;
  const uy = run > 0.5 ? (q.y - g.y) / run : 0;
  const base = { x: g.x + ux * (rPx + 18), y: g.y + uy * (rPx + 18) };
  const hits = (p) => drawn.some((r) => Math.abs(p.x - r.x) < hw + r.hw && Math.abs(p.y - r.y) < 13)
    || obstacles.some((r) => Math.hypot(r.x - p.x, r.y - p.y) < r.r + 4);
  let spot = base;
  for (const off of [0, 16, -16, 32, -32]) {
    const p = { x: base.x - off * uy, y: base.y + off * ux };
    if (!hits(p)) {
      spot = p;
      break;
    }
  }
  drawn.push({ x: spot.x, y: spot.y, hw, hh: 9 });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(243,238,227,0.92)';
  ctx.strokeText(text, spot.x, spot.y);
  ctx.fillStyle = GATE;
  ctx.fillText(text, spot.x, spot.y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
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
  if (hit) {
    ctx.strokeStyle = DONE;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(at.x - rPx * 0.42, at.y);
    ctx.lineTo(at.x - rPx * 0.08, at.y + rPx * 0.34);
    ctx.lineTo(at.x + rPx * 0.46, at.y - rPx * 0.34);
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(at.x - rPx - 5, at.y);
  ctx.lineTo(at.x + rPx + 5, at.y);
  ctx.moveTo(at.x, at.y - rPx - 5);
  ctx.lineTo(at.x, at.y + rPx + 5);
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The rubber stamp a drawing gets when it is right: one mark, slightly misplaced, in green ink. */
/** How wide a stamp of this text is, so the sheet can be asked to keep the whole of it on. */
function stampWidth (ctx, text) {
  ctx.font = 'bold 21px "DejaVu Sans", sans-serif';
  return ctx.measureText(text).width + 26;
}

function stamp (ctx, at, text) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(-0.09);
  const w = stampWidth(ctx, text);
  ctx.strokeStyle = 'rgba(44,122,82,0.85)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, -w / 2, -19, w, 38, 7);
  ctx.stroke();
  ctx.lineWidth = 1;
  roundRect(ctx, -w / 2 + 4, -15, w - 8, 30, 4);
  ctx.stroke();
  ctx.fillStyle = 'rgba(44,122,82,0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/**
 * A flag with white on red, wrapped to fit the paper, returning the height it took.
 *
 * The overflow badge is a whole sentence, and on a 390 px phone it came out wider than the screen:
 * the ends of the words were simply cut off, which is the worst possible way to deliver an
 * explanation. Wrapping beats shortening it into a riddle.
 */
function badge (ctx, at, text, colour, maxWidth = Infinity) {
  ctx.font = '13px "DejaVu Sans", sans-serif';
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const trial = line === '' ? word : `${line} ${word}`;
    if (line !== '' && ctx.measureText(trial).width + 18 > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  lines.push(line);
  const w = Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18);
  const h = 24 + (lines.length - 1) * 17;
  ctx.fillStyle = colour;
  roundRect(ctx, at.x - w / 2, at.y - 12, w, h, 5);
  ctx.fill();
  ctx.fillStyle = '#f7f3ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, at.x, at.y + 1 + i * 17));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return h;
}

/**
 * One frame. `pose` is the current assembly (or the last legal one), `jammed` says whether the
 * crank angle itself is out of reach, and `gateHits` is parallel to level.gates.
 */
/**
 * Where on the sheet the stamp goes: the candidate place farthest from the work.
 *
 * A stamp placed at the middle of the ribbon landed on a gate and read as a defect. The places are
 * fixed, and the ones under the legend are dropped while the legend is showing, because a stamp
 * nobody can read is not a reward.
 */
function stampSpot (ctx, view, width, height, trace, gates, text, paper) {
  const near = [...trace.strokes.flat(), ...gates].map(view.to);
  const room = width > 1080 ? width - 300 : width;
  // A stamp wider than the margin it was placed in runs off the paper, which on a 390 px phone cut
  // the words "LINE SET" in half -- the reward for winning, unreadable. The candidates below are
  // preferences and the edge of the sheet is the constraint.
  const half = stampWidth(ctx, text) / 2;
  const x0 = half + 12;
  const x1 = Math.max(x0, width - half - 12);
  const candidates = [
    { x: room * 0.5, y: height * 0.86 },
    { x: room * 0.5, y: height * 0.14 },
    { x: room * 0.16, y: height * 0.24 },
    { x: room * 0.14, y: height * 0.7 },
    { x: room * 0.85, y: height * 0.86 },
  ].map((c) => ({ x: Math.min(x1, Math.max(x0, c.x)), y: c.y }));
  // On a level with a stated sheet the stamp belongs inside it, where the drawing is.
  const spots = paper === null || paper === undefined
    ? candidates
    : candidates.map((c) => ({
      x: Math.min(paper.x + paper.w - half - 8, Math.max(paper.x + half + 8, c.x)),
      y: Math.min(paper.y + paper.h - 26, Math.max(paper.y + 26, c.y)),
    }));
  let best = spots[0];
  let bestGap = -1;
  for (const c of spots) {
    const gap = Math.min(400, ...near.map((q) => Math.hypot(q.x - c.x, q.y - c.y)));
    if (gap > bestGap) {
      bestGap = gap;
      best = c;
    }
  }
  return best;
}

export function draw (ctx, opts) {
  const { view, width, height, level, levelNumber, levelsTotal, rig, pose, trace, at, samples, jammed, crankId, dragIds, sheet, off, won, reach } = opts;
  paper(ctx, view, width, height);
  if (sheet === null || sheet === undefined) sheetFrame(ctx, width, height, view.scale);

  // A level that states a sheet gets the desk drawn around it: the paper is the thing the drawing
  // has to fit on, so the edge has to be visible while the player is choosing bars.
  let paperRect = null;
  if (sheet !== null && sheet !== undefined) {
    const tl = view.to({ x: sheet.x0, y: sheet.y1 });
    const br = view.to({ x: sheet.x1, y: sheet.y0 });
    paperRect = { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(paperRect.x, paperRect.y, paperRect.w, paperRect.h);
    ctx.fillStyle = 'rgba(29,43,54,0.13)';
    ctx.fill('evenodd');
    ctx.restore();
    ctx.strokeStyle = 'rgba(29,43,54,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(paperRect.x, paperRect.y, paperRect.w, paperRect.h);
  }

  ribbon(ctx, view, trace, at, samples, won);

  for (const g of level.gates) {
    gate(ctx, view.to(g), Math.max(12, reach * view.scale), g.hit);
  }

  if (pose === null) {
    badge(ctx, { x: width / 2, y: height / 2 }, 'no pose to draw', PEN, width - 20);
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
    // A plate and not a wash: the pale steel of the bars, brightest along the edge it shares with
    // them and darker toward the pen. A translucent grey triangle over a grid reads as a smudge
    // somebody left on the paper, which is what it looked like until it was given an edge.
    const plate = ctx.createLinearGradient((a.x + b.x) / 2, (a.y + b.y) / 2, p.x, p.y);
    plate.addColorStop(0, 'rgba(228,235,240,0.92)');
    plate.addColorStop(1, 'rgba(158,175,187,0.78)');
    shadow(ctx, 8, 0, 4, 'rgba(29,43,54,0.22)');
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    unshadow(ctx);
    ctx.strokeStyle = 'rgba(29,43,54,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  const tint = jammed ? PEN : undefined;
  // Labelled last, into this list, because a pivot painted over a length makes it unreadable and
  // the lengths are the one thing on the paper the player is not allowed to guess.
  const labels = [];
  for (const part of rig.parts) {
    if (part.kind === 'anchor') continue;
    // A dyad is two bars, one to each of the points that hold it, and painting only the first
    // leaves its second ground pivot standing on the paper with nothing attached -- which is what
    // the inversor looked like until the bars were drawn from the constraint and not from the id.
    const spans = part.kind === 'drive'
      ? [[part.about, part.id]]
      : part.kind === 'rigid'
        ? [[part.a, part.b]]
        : [[part.a, part.id], [part.b, part.id]];
    for (const [from, to] of spans) {
      const a = view.to(pose[from]);
      const b = view.to(pose[to]);
      bar(ctx, a, b, Math.max(7, Math.min(13, view.scale * 0.42)));
      labels.push({ a, b, text: `${Math.hypot(pose[to].x - pose[from].x, pose[to].y - pose[from].y).toFixed(1)} cm` });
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
  ctx.strokeStyle = 'rgba(31,95,158,0.5)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.arc(crank.x, crank.y, 21, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Anything already on the paper that a glyph must not be printed on top of: every pivot, and the
  // rings around the gates. A length under a brass disc is the same lost information as a length
  // under another length, and the discs are the things the player has to be able to grab.
  const obstacles = Object.keys(pose)
    .map((id) => pose[id])
    .filter((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y))
    .map((q) => ({ ...view.to(q), r: 22 }));
  for (const g of level.gates) obstacles.push({ ...view.to(g), r: Math.max(12, reach * view.scale) + 6 });
  const drawn = [];
  for (const l of labels) barLabel(ctx, l.a, l.b, l.text, drawn, obstacles);

  // How far the ribbon missed by. Printed next to the machine rather than down in the readout,
  // because the thing a player is looking at when a gate stays blue is the gate. Only for a near
  // miss: a ring 6 cm away does not need a leader to explain that it is 6 cm away.
  const miss = nearestMiss(level.gates, trace.strokes.flat(), reach);
  if (miss !== null && miss.cm <= 1.5) {
    missNote(ctx, view, level.gates[miss.index], miss.at, miss.cm, Math.max(12, reach * view.scale), drawn, obstacles);
  }

  if (won) {
    stamp(ctx, stampSpot(ctx, view, width, height, trace, level.gates, 'LINE SET', paperRect), 'LINE SET');
  }
  let flag = 26;
  if (jammed) {
    flag += badge(ctx, { x: width / 2, y: flag }, 'the bars cannot reach this angle', PEN, width - 20) + 8;
  }
  // The reason a flatter curve is not simply better: it is true of the rig, and the sheet is what
  // says whether the player can actually draw it. The edge is named because the part that hangs off
  // usually belongs to a crank angle the player is not looking at.
  if (off !== undefined && off.cm > 0) {
    badge(ctx, { x: width / 2, y: flag }, `the rig hangs ${off.cm.toFixed(1)} cm past the ${off.side} edge, so it does not count`, PEN, width - 20);
  }
  titleBlock(ctx, view, width, height, level, levelNumber, levelsTotal);
}
