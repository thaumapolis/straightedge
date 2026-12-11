# Straightedge
<!-- Front page image: docs/card.png -->

**[▶ Open it live](https://thaumapolis.github.io/straightedge/)** · [![check](https://github.com/thaumapolis/straightedge/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/thaumapolis/straightedge/actions/workflows/check.yml)

There is no straight edge in this box. There are metal bars of a length that never changes, pivots you can place, and one crank. Put the pivots somewhere the pen's path runs through every gate, and the last sheet draws a line that is straight *exactly* — Peaucellier's inversor, whose straightness is a theorem rather than a tolerance. The page prints the number that proves it: `off true: 1 part in 723,783,749,959,098`.

![Sheet 3, solved: the coupler curve hangs in a loop with its three gates ticked green and the sheet stamped LINE SET. The pen's ribbon is crimson, the bars are steel and labelled 7.5 cm each, and the coupler plate is the grey triangle the pen rides on.](docs/card.png)

![The fourth sheet in the page around it: the inversor's cell on the vertical line it draws, the legend on the right teaching the colour language, and the readout along the bottom printing crank coverage, pen x and the straightness ratio.](docs/desktop.png)

One self-contained `index.html`, 28 KB, no build step to use it, no network, no storage, no sibling files. It works from `file://` inside a sandboxed frame with an opaque origin.

## What you are looking at

A linkage solved, not simulated. Every joint is the intersection of two circles — the exact closed-form crossing, computed for the crank angle you are looking at — so nothing drifts, nothing depends on the frame rate, and a pose cannot be *nearly* right. The same arithmetic answers a test at a thousand angles and a pivot you are dragging with a finger.

Three kinds of point are enough to build the whole family:

- **the crank** turns one point about a ground pin at a fixed radius;
- **a dyad** holds a point at a fixed distance from two others, and picks one of the two crossings — that choice is what folds a linkage or lets it work;
- **a rigid point** is welded to a moving bar, off the line between its ends, and this is where the interesting curves come from.

Sheet 1 is a circle, because a welded pen can only ever be that. Sheet 2 moves one ground pin and the pen trades its circle for a coupler curve no compass draws. Sheet 3 parks the flattest stretch of that curve on a rule: **0.38 mm off true across 4 cm**, about one part in a thousand, which is what "nearly straight" cost engineers for a century. Sheet 4 closes the rhombus into a cell and the error goes to round-off.

## What you can do

- **Drag the dashed ring** on the crank to turn the machine by hand; **Turn** starts and stops the auto-turn. The ribbon is the whole sweep of one revolution, with the ink behind the pen still wet.
- **Drag a dashed pivot** to move a ground pin. Bars keep their length, so the path changes shape instead of the bars bending.
- **Land the ribbon on every blue gate** to set the line. Gates are a fixed *pixel* radius, because a fingertip is a pixel fact and the paper is a centimetre one.
- **Four sheets**, remembered as you clear them; **Reset pivots** puts the pins back where the sheet started.

The chips along the bottom are measurements of the machine you are looking at — how much of the turn assembles, how far the pen's x swings, how far the flattest stretch is from a rule — not labels for the level's description.

Two of them are worth reading closely. **`crank: jams: 62% of the turn assembles`** is the metal telling you where the cell would have to fold flat, and the drawing goes red and keeps its shape at the nearest angle that does fit rather than emptying the canvas. **`pen x: swings 8.65 cm, not a line yet`** is what the last sheet prints while the crank's circle misses the centre of inversion: the pen is on a circle, so a straightness ratio would be a number about nothing. It becomes `off true: 1 part in …` when, and only when, the swing has collapsed to a hundredth of the reach.

## What it gets right, and what it does not

Measured by `nix develop --command bash tools/check.sh --browser`, in CI, on every push — 24 geometry checks and 56 browser checks:

- The inversor's traced curve is **3.9e-14 cm off a straight line across a 13.30 cm stroke**: round-off, not a tolerance. `OP × OQ` measures 16.000000000 against the 16 the theorem asks for, and the line sits at x = 4.444444444 against `(R² − p²) / 2|OC|` = 4.444444444.
- A jam is where the arithmetic says it is. On the inversor, **62.8% of the turn assembles** against **62.5%** computed from the bar lengths; on a non-Grashof four-bar the gaps are at the angles Grashof's rule names.
- When nothing fits, the fallback pose is a real pose: both bars keep their length to 0.0e+0 cm, the crank stays on its circle, and the angle is within one 5° probe of the boundary `acos(1/8)` where the loop starts closing. A rig that can never assemble returns no pose rather than a picture.
- **Every gate was measured off its own level's solved trace** (all within 0.012 cm), so a level cannot be advertised as winnable by a hand-placed target nobody could hit.
- Thirteen golden frames — desktop, and a phone held both ways up, including a phone showing a *won* sheet — are compared at 2/255 per channel over at most 0.2% of pixels. No wall clock enters a baseline: the crank is parked through the page's own `window.straightedge.pose` seam, which is what a run on a loaded runner used to disagree about.

Honest limitations:

- **The cell jams for a third of its turn, by design.** With `R = 5`, `p = 3` and the drive where it is, the rhombus would have to pass through its flat pose, where P lands on Q and the theorem stops holding. The page shows the fraction and colours the bars red instead of pretending the crank goes round.
- **On a phone held sideways the sheet is mostly empty paper.** The crop is derived by drawing each level at both its starting and its solved pivots and taking everything the rig reaches — which is what guarantees nothing you can drag leaves the paper, and on a 243 px tall stage it leaves room around a small machine.
- **Short bars carry no length label.** Below 120 px a number is wider than the bar it names, which reads as a defect rather than as information.
- **Level 3 is straight to one part in a thousand and says so.** The four bars there were searched for the flattest 4 cm a coupler point offers at these lengths; the exact line is sheet 4's job, and the two sheets are deliberately different claims.

## Build it, run it, check it

Open `index.html` in a browser. That is the whole usage story — it is a generated file, committed so a preview pane or a Pages URL needs no build.

To change it, use the pinned toolchain ([Nix](https://nixos.org/download.html), flake enabled):

```console
$ nix develop                  # node, esbuild, Playwright, Chromium, a fixed font set
$ node tools/build.mjs         # regenerates index.html from src/
$ bash tools/check.sh          # geometry suite + generated-page freshness, no browser
$ bash tools/check.sh --browser # also drives the built page and its thirteen golden frames
```

`index.html` is checked byte-for-byte against a fresh build from `src/`, so a stale generated page is a build failure rather than a preview that quietly shows somebody else's linkage. The browser layer drives the *built* file and refuses to run without baselines: a layer that compares nothing and reports green is worse than no layer.

Font rendering is pinned by a generated fontconfig with exactly one family in it, because the canvas is lettered — bar lengths, a 5 cm scale, the badges that name a jam, the `LINE SET` stamp — and all of it sits inside a baseline.

The pictures this README and the organisation's front page advertise with are captured from the built page through the same pose seam the golden checks drive:

```console
$ node tools/capture-card.mjs  # docs/card.png, docs/desktop.png, docs/phone-portrait.png
```

Re-run it after anything that changes the look, or the card keeps an old drawing.

## Layout

| Path | What it is |
| --- | --- |
| `src/mechanism.js` | the solver: circle crossings, branch choice, the trace, the fallback pose |
| `src/levels.js` | the four sheets, their gates and pivots, and the crop derived from what each rig reaches |
| `src/measure.js` | what the page prints: turn coverage, Grashof's verdict, flattest window, pen x |
| `src/draw.js` | the sheet: paper and grid, steel bars, brass pivots, gates, ribbon, stamp, title block |
| `src/app.js` | the page: pointer and touch, framing, and the check seam |
| `tools/build.mjs` | the bundler that produces the single file |
| `tools/check.sh` | the acceptance checklist, in one command |
| `tools/design-search.mjs` | the sheet-5 study: a scan of bar lengths, not part of the build |
| `tools/design-probe.mjs` | the same scan priced two ways: flatness, and the scale every legal rig draws at |
| `tests/` | the geometry against closed-form answers; `tests/golden/` the accepted frames |

### A fifth sheet, measured and not shipped

A fifth sheet would hand the player the four bar lengths to choose, so Grashof's rule becomes a decision instead of a caption. `tools/design-probe.mjs` prices the two things that fight over it: how flat a curve the rack can reach, and how small the drawing has to be to show *any* rig the player might pick, since the crop cannot move while a puzzle is being solved (gates that slide when a bar changes say nothing about what improved).

```console
$ node tools/design-probe.mjs          # about 50 s, no browser
ground 7 cm; the flattest 4 cm of the pen; a 1280x800 desktop stage is 1025x575 CSS px
rivet  best (crank/coupler/rocker)         flat mm   rack span cm        desktop px/cm  phone px/cm
  0.4    2.0 / 11.9 / 9.0     0.0619   20.7 x 13.8       28.5 (5cm=142px)   15.4
  0.5    1.8 / 11.7 / 8.1     0.0476   20.6 x 14.2       27.6 (5cm=138px)   15.5
  0.6    1.8 / 11.6 / 8.2     0.0369   21.6 x 15.3       25.6 (5cm=128px)   14.8
  0.7    1.7 / 12.0 / 8.6     0.0260   23.0 x 16.4       23.8 (5cm=119px)   13.9
```

Observed 2026-12-11 on node 24.22.1. Flatness improves 0.0619 / 0.0260 = 2.4x from rivet 0.4 to 0.7, and every row clears sheet 3's shipped 0.38 mm by more than 6x, so the geometry is not the open question -- 0.38 / 0.0619 = 6.1x is already a wide margin. The open question is the picture: the rack's full legal span is 23 x 16.4 cm, which draws a chosen rig at 23.8 px/cm on a 1280 px desktop and 13.9 on a 390 px phone, and a fifth sheet has to read as drafting at that scale, not as a diagram of one. Re-run the probe before designing from these numbers; they are not in the build or the checks.
