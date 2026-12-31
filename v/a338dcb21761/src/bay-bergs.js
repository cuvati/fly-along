// A few icebergs adrift off a departure's shore (its kit's look.sea.bergs, [metres ahead of the take-off runway's
// threshold, metres to its left, width, height] m; Ilulissat's, docs/2026-12-23-flat-departures/README.md): each stands
// where it is on the water, drawn at its true size for its distance in whichever view of the ground is on (the taxi's,
// the roll's, the climb's: src/windscreen.js), so it passes as the shore does. Not the arrival's packed icefjord
// (src/icefjord.js), which is a composed picture; its colours are that picture's (iceColours). Pure, no page.

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const R2 = (v) => Math.round(v * 100) / 100;

// Three outlines, [across (-0.5 to 0.5 of the width), up (0 to 1 of the height)], from the left waterline to the right:
// a tabular one, a peaked one, a worn one with a shoulder. A berg's place in the list says which, and which way round.
const SHAPES = [
  [[-0.5, 0], [-0.44, 0.82], [-0.05, 0.9], [0.38, 1], [0.5, 0]],
  [[-0.5, 0], [-0.36, 0.42], [-0.17, 0.62], [0.02, 1], [0.2, 0.55], [0.4, 0.46], [0.5, 0]],
  [[-0.5, 0], [-0.4, 0.34], [-0.12, 0.44], [0.08, 0.88], [0.26, 1], [0.42, 0.6], [0.5, 0]],
];
const outlineOf = (i) => {
  const shape = SHAPES[i % SHAPES.length];
  return Math.floor(i / SHAPES.length) % 2 ? shape.map(([x, y]) => [-x, y]).reverse() : shape;
};
// The part of an outline (closed along the waterline) between x0 and x1 across.
function between(shape, x0, x1) {
  const out = [];
  const at = (x) => {
    const k = shape.findIndex((q, i) => i > 0 && q[0] >= x);
    const [[xa, ya], [xb, yb]] = [shape[k - 1], shape[k]];
    return ya + ((yb - ya) * (x - xa)) / (xb - xa || 1);
  };
  out.push([x0, 0]);
  if (x0 > -0.5) out.push([x0, at(x0)]);
  for (const q of shape) if (q[0] > x0 && q[0] < x1) out.push(q);
  if (x1 < 0.5) out.push([x1, at(x1)]);
  out.push([x1, 0]);
  return out;
}
// How much of a berg is in its own shade, and where, for the sun `turn` degrees right of it (seen from the eye): up to
// SHADE_MOST of it with the sun straight behind it (the middle: both its edges lit, so it still reads as ice), none with
// the sun behind us, its far side with the sun abeam: no jump anywhere as we pass. [from, to] across it.
const SHADE_MOST = 0.6;
export function shadeOf(turn) {
  const t = ((((turn + 180) % 360) + 360) % 360) - 180;
  const width = SHADE_MOST * clamp01(1 - Math.abs(t) / 180);
  const middle = -Math.sign(t) * clamp01(Math.abs(t) / 45) * (0.5 - width / 2);
  return [middle - width / 2, middle + width / 2];
}
// The bergs in a view of the ground, farthest first: { lit, shade } path data ('' for none). view: at(a, l) the place as
// [right, ahead] (m) from the eye, xy that on the screen, near: nearer ahead than this is behind us (src/windscreen.js
// groundView); px: how many px a unit of angle is; sunTurn: the sun's bearing, degrees right of the nose.
export function bergPaths(view, bergs, { px, sunTurn = 0 }) {
  const seen = (bergs ?? []).map(([a, l, w, h], i) => ({ q: view.at(a, l), w, h, i })).filter(({ q }) => q[1] > view.near).sort((a, b) => b.q[1] - a.q[1]);
  const out = { lit: '', shade: '' };
  for (const { q, w, h, i } of seen) {
    const [x, y] = view.xy(q);
    const k = px / q[1];
    if (view.across && (x + w * k < view.across[0] || x - w * k > view.across[1])) continue; // (off the windows)
    const path = (pts) => `M${pts.map(([u, v]) => `${R2(x + u * w * k)} ${R2(y - v * h * k)}`).join('L')}Z`;
    const shape = outlineOf(i);
    out.lit += path(shape);
    const [x0, x1] = shadeOf(sunTurn - (Math.atan2(q[0], q[1]) * 180) / Math.PI);
    if (x1 - x0 > 0.001) out.shade += path(between(shape, x0, x1));
  }
  return out;
}
