/**
 * The rig that travels in an address, checked as text rather than as a picture.
 *
 * The claim worth protecting is narrow: a fragment either names three lengths the rack can hold, or
 * it says why it cannot. The dangerous middle case is a link that half works -- one bar honoured,
 * one bar quietly nudged -- because the drawing then looks like the rig somebody sent and the
 * flatness printed under it belongs to a different machine.
 */
import { encode, decode } from '../src/link.js';
import { levels } from '../src/levels.js';

let checks = 0;
let failures = 0;
function ok (claim, pass, detail) {
  checks += 1;
  if (!pass) failures += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${claim}${detail === undefined ? '' : ': ' + detail}`);
}

const sheet = levels.find((l) => l.rack !== undefined);
const rack = sheet.rack;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('\n== a rig sent is a rig received ==');
for (const [what, knobs] of [['the rack as it opens', sheet.start], ['the flattest rig the sheet holds', sheet.solution]]) {
  const text = encode(rack, knobs);
  const back = decode(rack, `#${text}`);
  ok(`#${text} (${what}) comes back as the rig it left`,
    back.kind === 'rig' && same(back.knobs, knobs), back.kind === 'rig' ? JSON.stringify(back.knobs) : back.reason);
}

ok('encode writes what decode reads, with or without the hash sign',
  same(decode(rack, encode(rack, sheet.solution)).knobs, decode(rack, `#${encode(rack, sheet.solution)}`).knobs));

const answer = decode(rack, '#cut=1.9,10.7,7.1');
ok('the answer reads straight out of an address', answer.kind === 'rig' && same(answer.knobs, { crank: 1.9, coupler: 10.7, rocker: 7.1 }),
  JSON.stringify(answer));
ok('one decimal is written even when a length is a whole number', encode(rack, { crank: 2, coupler: 9, rocker: 6 }) === 'cut=2.0,9.0,6.0',
  encode(rack, { crank: 2, coupler: 9, rocker: 6 }));

// The stops themselves are on the grid; a link at either end of a slider has to be cuttable.
const ends = [];
for (const knob of rack) for (const cm of [knob.min, knob.max]) ends.push({ [knob.key]: cm });
for (const one of ends) {
  const text = encode(rack, { ...sheet.start, ...one });
  ok(`the end of a slider survives the trip (${text})`, decode(rack, `#${text}`).kind === 'rig',
    decode(rack, `#${text}`).reason);
}

console.log('\n== an address with no rig in it is not an error ==');
for (const nothing of ['', '#', '#theta=0.4', '#cut', '#CUT=1.9,10.7,7.1', undefined, null]) {
  ok(`${JSON.stringify(nothing)} is no rig at all`, decode(rack, nothing).kind === 'absent',
    JSON.stringify(decode(rack, nothing)));
}

console.log('\n== and a rig that cannot be cut says so, rather than arriving changed ==');
const refusals = [
  ['#cut=', 'nothing at all'],
  ['#cut=1.9,10.7', 'one length short'],
  ['#cut=1.9,10.7,7.1,2', 'a fourth bar nobody has'],
  ['#cut=two,10.7,7.1', 'a word where a number belongs'],
  ['#cut=-1.9,10.7,7.1', 'a negative length'],
  ['#cut=2.0,14.0,6.8', 'a coupler longer than the rack'],
  ['#cut=2.0,7.9,6.8', 'a coupler shorter than the rack'],
  ['#cut=2.0,10.75,6.8', 'a length off the step grid'],
];
for (const [text, what] of refusals) {
  const back = decode(rack, text);
  ok(`${text} is refused (${what})`, back.kind === 'refused' && back.reason !== undefined && back.reason !== '',
    back.kind === 'rig' ? `accepted as ${JSON.stringify(back.knobs)}` : back.reason);
}

// The reason has to be actionable: the bar at fault, named, with the number the address carried.
const tooLong = decode(rack, '#cut=2.0,14.0,6.8');
ok('and the reason names the bar and the number the address carried',
  tooLong.reason.includes('coupler') && tooLong.reason.includes('14.0') && tooLong.reason.includes('13'),
  tooLong.reason);
const offGrid = decode(rack, '#cut=2.0,10.75,6.8');
ok('the off-grid reason says what the rack steps by', offGrid.reason.includes('0.1'), offGrid.reason);

console.log(`\n${checks - failures}/${checks} link checks passed`);
if (failures > 0) process.exitCode = 1;
