# Straightedge
<!-- Front page image: docs/card.png -->

**[▶ Open it live](https://thaumapolis.github.io/straightedge/)** · [![check](https://github.com/thaumapolis/straightedge/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/thaumapolis/straightedge/actions/workflows/check.yml)

There is no straight edge in this box. There are metal bars of a length that never changes, pivots you can place, and one crank. Put the pivots somewhere the pen's path runs through every gate, and the fourth sheet draws a line that is straight *exactly* — Peaucellier's inversor, whose straightness is a theorem rather than a tolerance. The fifth hands you the bar cutter: you choose the three lengths, and the paper decides whether you may. The page prints the number that proves it: `off true: 1 part in 723,783,749,959,098`.

![Sheet 3, solved: the coupler curve hangs in a loop with its three gates ticked green and the sheet stamped LINE SET. The pen's ribbon is crimson, the bars are steel and labelled 7.5 cm each, and the coupler plate is the steel triangle the pen rides on.](docs/card.png)

![The fourth sheet in the page around it: the inversor's cell on the vertical line it draws, the legend on the right teaching the colour language, and the readout along the bottom printing crank coverage, pen x and the straightness ratio.](docs/desktop.png)

One self-contained `index.html`, 39.2 KB, no build step to use it, no network, no storage, no sibling files. It works from `file://` inside a sandboxed frame with an opaque origin.

## What you are looking at

A linkage solved, not simulated. Every joint is the intersection of two circles — the exact closed-form crossing, computed for the crank angle you are looking at — so nothing drifts, nothing depends on the frame rate, and a pose cannot be *nearly* right. The same arithmetic answers a test at a thousand angles and a pivot you are dragging with a finger.

Three kinds of point are enough to build the whole family:

- **the crank** turns one point about a ground pin at a fixed radius;
- **a dyad** holds a point at a fixed distance from two others, and picks one of the two crossings — that choice is what folds a linkage or lets it work;
- **a rigid point** is welded to a moving bar, off the line between its ends, and this is where the interesting curves come from.

Sheet 1 is a circle, because a welded pen can only ever be that. Sheet 2 moves one ground pin and the pen trades its circle for a coupler curve no compass draws. Sheet 3 parks the flattest stretch of that curve on a rule: **0.38 mm off true across 4 cm**, about one part in a thousand, which is what "nearly straight" cost engineers for a century. Sheet 4 closes the rhombus into a cell and the error goes to round-off. Sheet 5 takes the kit away: three sliders cut the bars, and a rig that crosses every gate but hangs past the edge of the paper does not count.

## What you can do

- **Drag the dashed ring** on the crank to turn the machine by hand; **Turn** starts and stops the auto-turn. The ribbon is the whole sweep of one revolution, with the ink behind the pen still wet.
- **Drag a dashed pivot** to move a ground pin. Bars keep their length, so the path changes shape instead of the bars bending.
- **Land the ribbon on every blue gate** to set the line. Gates are a fixed *pixel* radius, because a fingertip is a pixel fact and the paper is a centimetre one. A gate the ribbon missed by 1.5 cm or less prints how far short it was, tied back to the point that came nearest: 9 mm short and 4 cm short want different moves, and before this the two looked identical.
- **Cut three bars on the rack** on the fifth sheet -- crank, coupler, rocker, in millimetre steps, with the ground pin welded at 7 cm. Flatter wants a longer coupler; the paper refuses one.
- **Share the rig you cut** with the button in the header on the fifth sheet: the address carries nothing but the three bar lengths, so flatness and gates are re-measured by the copy your visitor opens rather than sent with the link -- a rig cannot arrive bragging. A rig the rack cannot cut is refused, with the reason in the card and the sliders left at the sheet's own defaults. It needs no storage and works from `file://`.
- **Five sheets**, remembered as you clear them; **Reset pivots** puts the pins back where the sheet started, and **Reset the rack** the bar lengths.

The chips along the bottom are measurements of the machine you are looking at — how much of the turn assembles, how far the pen's x swings, how far the flattest stretch is from a rule — not labels for the level's description.

Two of them are worth reading closely. **`crank: jams: 62% of the turn assembles`** is the metal telling you where the cell would have to fold flat, and the drawing goes red and keeps its shape at the nearest angle that does fit rather than emptying the canvas. **`pen x: swings 8.65 cm, not a line yet`** is what the last sheet prints while the crank's circle misses the centre of inversion: the pen is on a circle, so a straightness ratio would be a number about nothing. It becomes `off true: 1 part in …` when, and only when, the swing has collapsed to a hundredth of the reach.

## What it gets right, and what it does not

Measured by `nix develop --command bash tools/check.sh --browser`, in CI, on every push — 24 mechanism checks, 33 level checks, 28 link checks and 128 browser checks:

- The inversor's traced curve is **3.9e-14 cm off a straight line across a 13.30 cm stroke**: round-off, not a tolerance. `OP × OQ` measures 16.000000000 against the 16 the theorem asks for, and the line sits at x = 4.444444444 against `(R² − p²) / 2|OC|` = 4.444444444.
- A jam is where the arithmetic says it is. On the inversor, **62.8% of the turn assembles** against **62.5%** computed from the bar lengths; on a non-Grashof four-bar the gaps are at the angles Grashof's rule names.
- When nothing fits, the fallback pose is a real pose: both bars keep their length to 0.0e+0 cm, the crank stays on its circle, and the angle is within one 5° probe of the boundary `acos(1/8)` where the loop starts closing. A rig that can never assemble returns no pose rather than a picture.
- **Every gate was measured off its own level's solved trace** (all within 0.012 cm), so a level cannot be advertised as winnable by a hand-placed target nobody could hit.
- Twenty golden frames — desktop, and a phone held both ways up, including a phone showing a *won* sheet and a phone showing the rack with a thumb on it — are compared at 2/255 per channel over at most 0.2% of pixels. The rack is baselined in the state a player arrives in, unsolved, as well as won and refused, because a set of solved frames would not notice a sheet that opens already finished. No wall clock enters a baseline: the crank is parked through the page's own `window.straightedge.pose` seam, which is what a run on a loaded runner used to disagree about. Layout is asserted in the state that costs the most height -- rack open, on three phone shapes -- and asks each box whether its own content fits its own box: a footer clipped at the bottom edge of the screen passes a bottom-vs-`innerHeight` check, because the box is on screen while its lines are not.

Honest limitations:

- **The cell jams for a third of its turn, by design.** With `R = 5`, `p = 3` and the drive where it is, the rhombus would have to pass through its flat pose, where P lands on Q and the theorem stops holding. The page shows the fraction and colours the bars red instead of pretending the crank goes round.
- **Held sideways, the controls move to a rail down the right so the paper keeps the short axis.** Measured with the rack open on the full 14.13 x 11.77 cm sheet: 28.0 px to the centimetre on an 844x390 phone against 27.6 held upright and 44.2 on a desktop. Sideways it was 12.3 before the rail. The tightest case is a 667x375 phone at 22.7, and the arrival card there drops its closing sentence rather than overflow the screen.
- **Short bars carry no length label.** Below 120 px a number is wider than the bar it names, which reads as a defect rather than as information.
- **Level 3 is straight to one part in a thousand and says so.** The four bars there were searched for the flattest 4 cm a coupler point offers at these lengths; the exact line is sheet 4's job, and the two sheets are deliberately different claims.
- **The paper is framed by the travel, not by the curve.** A sheet's view holds every part of the rig at every angle it can reach, in the opening placement *and* the solved one, plus the gates. That is why sheet 1 paints at 35 px per centimetre on a desktop where sheet 2 paints at 52: sheet 1 asks for 8 cm of travel, and a rig that ran off the paper mid-drag is a worse game than a small drawing is. Measured 2026-12-11, the pen's whole ribbon adds 0–2% to that box on every sheet, so framing on the curve instead would buy nothing.

## Build it, run it, check it

Open `index.html` in a browser. That is the whole usage story — it is a generated file, committed so a preview pane or a Pages URL needs no build.

To change it, use the pinned toolchain ([Nix](https://nixos.org/download.html), flake enabled):

```console
$ nix develop                  # node, esbuild, Playwright, Chromium, a fixed font set
$ node tools/build.mjs         # regenerates index.html from src/
$ bash tools/check.sh          # geometry suite + generated-page freshness, no browser
$ bash tools/check.sh --browser # also drives the built page and its twenty golden frames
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
| `src/levels.js` | the five sheets, their gates, the paper sheet 5 is handed, and the crop derived from what each rig reaches |
| `src/measure.js` | what the page prints: turn coverage, Grashof's verdict, flattest window, pen x |
| `src/draw.js` | the sheet: paper and grid, steel bars, brass pivots, gates, ribbon, stamp, title block |
| `src/app.js` | the page: pointer and touch, framing, and the check seam |
| `tools/build.mjs` | the bundler that produces the single file |
| `tools/check.sh` | the acceptance checklist, in one command |
| `tools/design-search.mjs` | the study behind sheet 5: a scan of bar lengths, not part of the build |
| `tools/design-probe.mjs` | the same scan priced two ways: flatness, and the scale a crop that shows every legal rig would draw at |
| `tests/mechanism.test.mjs` | the geometry against closed-form answers |
| `tests/levels.test.mjs` | every sheet winnable as shipped, its start not already won, and the rack's trade-off |
| `tests/golden/` | the accepted frames |

### How sheet 5's paper was sized

Sheet 5 hands the player the bar lengths, so Grashof's rule becomes a decision instead of a caption. The open question was never the geometry; it is the picture. `tools/design-probe.mjs` prices the version where the crop follows the rig -- one that can show *any* rig the rack can cut, since gates that slide when a bar changes say nothing about what improved:

```console
$ node tools/design-probe.mjs          # about 50 s, no browser
ground 7 cm; the flattest 4 cm of the pen; a 1280x800 desktop stage is 1025x575 CSS px
rivet  best (crank/coupler/rocker)         flat mm   rack span cm        desktop px/cm  phone px/cm
  0.4    2.0 / 11.9 / 9.0     0.0619   20.7 x 13.8       28.5 (5cm=142px)   15.4
  0.5    1.8 / 11.7 / 8.1     0.0476   20.6 x 14.2       27.6 (5cm=138px)   15.5
  0.6    1.8 / 11.6 / 8.2     0.0369   21.6 x 15.3       25.6 (5cm=128px)   14.8
  0.7    1.7 / 12.0 / 8.6     0.0260   23.0 x 16.4       23.8 (5cm=119px)   13.9
```

Observed 2026-12-11 on node 24.22.1. Every row clears sheet 3's shipped 0.38 mm by more than 6x -- 0.38 / 0.0619 = 6.1x -- so flatness was never what limited the sheet. The crop was: showing every rig the rack can reach spans 23 x 16.4 cm, which draws a chosen rig at 23.8 px/cm on a 1280 px desktop and 13.9 px/cm on a 390 px phone. That reads as a diagram of a linkage, not as drafting on paper, and a fifth sheet has to read as drafting.

So the shipped sheet refuses that trade instead of paying it. The paper is stated once (14.13 x 11.77 cm), the crop never moves while a puzzle is being solved, and a rig that crosses every gate but hangs past the edge does not count. Over the rack's own stops at 0.1 cm -- 43 911 rigs, 36 701 of them turning the whole way -- 2 526 cross all three gates and 1 748 of those are refused for hanging off, so the paper does 1 748 / 2 526 = 69% of the deciding. Fitting becomes part of the puzzle, and the drawing stays at 35 px/cm on a desktop and 24 px/cm on an upright phone.

`tests/levels.test.mjs` holds those lines, over the 43 911 lengths the rack can actually be set to. The flattest rig the sheet accepts is **0.0491 mm** at 1.9 / 11.1 / 7.7; the sheet's own advertised answer is 0.058 mm at 1.9 / 10.7 / 7.1, which is 15% worse and deliberately so -- a sheet whose advertised rig is also its optimum has nothing left in it, so the check asserts that something flatter *does* fit. The flattest rig the geometry can reach at all, 0.0374 mm at 1.8 / 12.6 / 9.4, is refused for want of 1.06 cm more paper above. What stops the best rig on this sheet is the sheet, not the linkage, which is the point of it. The table above is a study: re-run `tools/design-probe.mjs` before designing from it, because only these shipped numbers are in the checks.
