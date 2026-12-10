/**
 * The levels, and the arithmetic each one is really about.
 *
 * A level hands the player a kit of bars with fixed lengths and lets them place the ground
 * pivots. Nothing else is editable, which is what makes it a puzzle rather than a drawing tool:
 * the bars are the law, and moving a pivot can make the whole loop fail to close. Every gate
 * sits on the trace of the geometry named in `solution`, so a level is winnable by construction
 * -- the gate coordinates were read off the mechanism rather than guessed beside it -- while
 * `start` is somewhere else on purpose, because a level that opens solved teaches nothing.
 *
 * Lengths are in centimetres and the paper is drawn to scale, so a bar labelled 52.0 is 52 cm
 * of the world and the player can read a length off the drawing.
 */
import { Mechanism, anchor, drive, dyad, rigid } from './mechanism.js';

/**
 * How close the pen must pass a gate for it to count, in centimetres.
 *
 * One number for the whole game rather than one per gate: the gates are drawn at this radius, so
 * what the player sees and what the page scores are the same circle by construction.
 */
export const GATE_REACH = 0.45;

/** The Peaucellier cell at the proportions the tests hold: R 5, p 3, crank 1.8. */
const CELL = { R: 5, p: 3, d: 1.8 };

/**
 * The crank radius that keeps Q's circle through O and the cell clear of its flat pose.
 *
 * |OQ| runs from 0 to 2|OC|, the cell folds flat at |OQ| = sqrt(R^2 - p^2) and the bars stop
 * reaching below R - p, so the usable band is R - p <= 2|OC| < sqrt(R^2 - p^2). Both bounds are
 * live in the page: move C and the stroke length changes for the reason printed beside it.
 */
function inversor (cx, cy) {
  const d = Math.hypot(cx, cy);
  return [
    anchor(0, 0), // g0: O
    anchor(cx, cy), // g1: C
    drive('Q', 'g1', d),
    dyad('A', 'Q', CELL.p, 'g0', CELL.R, 1),
    dyad('B', 'Q', CELL.p, 'g0', CELL.R, -1, 'A'),
    dyad('P', 'A', CELL.p, 'B', CELL.p, -1, 'Q'),
  ];
}

export const levels = [
  {
    id: 'first-swing',
    title: 'First swing',
    principle: 'A point at a fixed distance from another can only be where two circles agree.',
    brief: 'The pen is welded to the crank, so it can only ever pass a circle around the pivot. Drag the pivot until that circle runs through both gates.',
    helper: 'Turn the crank with the ring, or let it run on its own.',
    start: { O: { x: -6.5, y: -1.5 } },
    solution: { O: { x: 1.5, y: 0.5 } },
    // Both gates are points of the solved pen circle, 4.8 cm apart: close enough that two
    // placements of the pivot pass both, far enough that the answer is not a hair's breadth.
    gates: [{ x: 1.17, y: 3.98 }, { x: -2.0, y: 0.38 }],
    readout: 'radius',
    pen: 'P',
    // Knob name -> the anchor id the build gives it, so a drag moves the right ground pin.
    drag: { O: 'g0' },
    build (k) {
      return [
        anchor(k.O.x, k.O.y),
        drive('A', 'g0', 2.2),
        rigid('P', 'g0', 'A', 3.0, 1.8),
      ];
    },
  },
  {
    id: 'four-bar',
    title: 'Four bars, one curve',
    principle: 'Move a pivot and the coupler point trades its circle for a curve no compass draws.',
    brief: 'Two bars hang from the second pivot and hold the coupler. Place that pivot so the ribbon crosses all three gates. Grashof tells you whether the crank can turn at all.',
    helper: 'The crank turns all the way only while shortest + longest stays under the other two.',
    start: { O2: { x: 2.2, y: 3.4 } },
    solution: { O2: { x: 4.6, y: 0 } },
    gates: [{ x: 3.15, y: 4.1 }, { x: -0.08, y: 3.5 }, { x: -0.83, y: 1.18 }],
    readout: 'grashof',
    pen: 'P',
    drag: { O2: 'g1' },
    build (k) {
      return [
        anchor(0, 0),
        anchor(k.O2.x, k.O2.y),
        drive('A', 'g0', 2.2),
        dyad('B', 'A', 5.2, 'g1', 3.4, 1),
        // The pen sits off the bar, which is the whole reason a coupler curve is interesting.
        rigid('P', 'A', 'B', 2.6, 1.6),
      ];
    },
  },
  {
    id: 'nearly-straight',
    title: 'Nearly straight',
    principle: 'A four-bar can be made to run almost true – and almost is a number you can measure.',
    brief: 'The same four bars, but the pen is on the coupler and the gates lie along a rule. Park the ribbon on the rule and read how far off true it really is.',
    helper: 'The deviation printed below is measured over the gates, not over the whole path.',
    start: { O2: { x: 4.4, y: 2.0 } },
    solution: { O2: { x: 6.0, y: 0 } },
    gates: [{ x: -1.42, y: 1.11 }, { x: -0.63, y: 2.25 }, { x: 0.52, y: 3.91 }],
    readout: 'flatness',
    pen: 'P',
    drag: { O2: 'g1' },
    build (k) {
      // Crank 3, coupler and rocker 7.5 each, and the pen 3.75 along the coupler and 3.0 across
      // it. That apex was searched for, not inherited: it is the flattest 4 cm the rig offers,
      // and it is flat to about one part in a hundred, which is the honest size of "nearly".
      return [
        anchor(0, 0),
        anchor(k.O2.x, k.O2.y),
        drive('A', 'g0', 3.0),
        dyad('B', 'A', 7.5, 'g1', 7.5, 1),
        rigid('P', 'A', 'B', 3.75, 3.0),
      ];
    },
  },
  {
    id: 'inversor',
    title: 'The inversor',
    principle: 'Invert a circle that passes through the centre and what comes out is exactly straight.',
    brief: 'Peaucellier\'s cell: two long links, a rhombus, and a crank whose circle must run through O. Slide C and the ruled line it draws moves. Put that line on the gates.',
    helper: 'The line sits at (R^2 - p^2) / 2|OC| from O, which is the only place it can sit.',
    start: { C: { x: 1.1, y: 1.1 } },
    solution: { C: { x: 1.7778, y: 0 } },
    // Three gates on the solved line, which is x = (25 - 9) / (2 * 1.7778) = 4.5 exactly.
    gates: [{ x: 4.5, y: -2.4 }, { x: 4.5, y: 0.6 }, { x: 4.5, y: 3.6 }],
    pen: 'P',
    drag: { C: 'g1' },
    build: (k) => inversor(k.C.x, k.C.y),
    readout: 'inversor',
  },
];

/** Parts for a level at the given knob positions, plus the mechanism that solves them. */
export function rigFor (level, knobs) {
  return new Mechanism(level.build(knobs), level.pen);
}

/**
 * The patch of paper a level needs, found by drawing it at both its starting and its solved
 * pivots and taking everything the mechanism reaches.
 *
 * Hand-written boxes were tried first and every one of them was off: the rig sat to one side of
 * a mostly empty sheet, and re-cropping four levels by eye is the kind of number that goes stale
 * the moment a bar changes length. This is also the clamp on dragging, so a pivot cannot leave
 * the paper, and both start and solved geometry are inside it by construction.
 */
export function viewOf (level) {
  if (level._view !== undefined) return level._view;
  const pts = [];
  for (const knobs of [level.start, level.solution]) {
    const rig = rigFor(level, knobs);
    let pose = null;
    for (let i = 0; i <= 90; i += 1) {
      pose = rig.solve((2 * Math.PI * i) / 90, pose);
      if (pose === null) continue;
      for (const id of Object.keys(pose)) pts.push(pose[id]);
    }
    for (const q of rig.trace(180).strokes.flat()) pts.push(q);
  }
  for (const g of level.gates) pts.push(g);
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const pad = Math.max(0.8, 0.07 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
  level._view = {
    x0: Math.min(...xs) - pad,
    x1: Math.max(...xs) + pad,
    y0: Math.min(...ys) - pad,
    y1: Math.max(...ys) + pad,
  };
  return level._view;
}
