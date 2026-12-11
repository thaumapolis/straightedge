/**
 * A rig that travels as three numbers.
 *
 * There is no storage here to keep a rig in, and a link that carried a claimed flatness would be a
 * link that could lie about its own arithmetic. So the fragment carries what the player cut -- the
 * three lengths and nothing else -- and every number printed on arrival comes from this page's own
 * solver, which is the same arithmetic that drew it for whoever sent it.
 */

const KEY = 'cut';

/** The fragment for a rack at these knob positions: one decimal, in the rack's own order. */
export function encode (rack, knobs) {
  return `${KEY}=${rack.map((k) => Number(knobs[k.key]).toFixed(1)).join(',')}`;
}

/**
 * Read a fragment back against the rack that would have to hold it.
 *
 * `absent`  -- nothing in the address to load, which is how a plain opening of the page looks.
 * `refused` -- the address asked for a rig, and `reason` says in plain words why it cannot be cut.
 * `rig`     -- `knobs` in the rack's units, on its steps and inside its stops.
 *
 * A length off the step grid is refused rather than snapped to the nearest notch: a control that
 * quietly moved the thumb would draw a different machine from the one the link names, and the
 * flatness under it would then be a number about a rig nobody cut.
 *
 * The leading `#` is optional, so what `encode` writes can be handed straight back to `decode`.
 */
export function decode (rack, fragment) {
  const text = String(fragment ?? '').replace(/^#/, '');
  if (text === '' || !text.startsWith(`${KEY}=`)) return { kind: 'absent' };

  const parts = text.slice(KEY.length + 1).split(',');
  if (parts.length !== rack.length) {
    return { kind: 'refused', reason: `it names ${parts.length} length${parts.length === 1 ? '' : 's'} and the rack has ${rack.length}` };
  }

  const knobs = {};
  for (const [i, knob] of rack.entries()) {
    const raw = parts[i];
    if (!/^\d+(\.\d+)?$/.test(raw)) {
      return { kind: 'refused', reason: `${knob.label} "${raw}" is not a length in centimetres` };
    }
    const cm = Number(raw);
    if (cm < knob.min || cm > knob.max) {
      return { kind: 'refused', reason: `${knob.label} ${raw} cm is outside the rack, which cuts ${knob.min.toFixed(1)} to ${knob.max.toFixed(1)} cm` };
    }
    const notches = (cm - knob.min) / knob.step;
    if (Math.abs(notches - Math.round(notches)) > 1e-9) {
      return { kind: 'refused', reason: `${knob.label} ${raw} cm is not on the rack's ${knob.step} cm steps` };
    }
    knobs[knob.key] = cm;
  }
  return { kind: 'rig', knobs };
}
