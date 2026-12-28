// Screens and windows coming alive when the power comes on, like the real aircraft: each display
// stays black a moment, then shows its self test on a dim blue screen, then its picture. Every
// screen draws its own times, so they never wake together. Small windows (the FCU, the radio) just
// light after a short moment. A start already powered (a chapter jump) skips all of it.
// createBoot() is pure: step() it with the power and the seconds gone; state() says what to show.

export const SELF_TEST_LINES = ['SELF TEST IN PROGRESS', '(MAX 40 SECONDS)'];
// Seconds: [shortest, longest].
export const SCREEN_BOOT = { black: [0.5, 3], test: [12, 35] };
export const WINDOW_BOOT = { black: [1, 3], test: [0, 0] };

const draw = (rand, [lo, hi]) => lo + rand() * (hi - lo);

// specs: { name: { black: [lo, hi], test: [lo, hi] } }. powered: whether the start is already powered.
// Each name is then 'off' (no power), 'black', 'test' or 'on'.
export function createBoot(specs, { rand = Math.random, powered = false } = {}) {
  const screens = {};
  for (const name of Object.keys(specs)) screens[name] = { t: 0, black: 0, test: 0 };
  let wasPowered = powered;
  // A powered start: every screen is already through its self test.
  if (powered) for (const sc of Object.values(screens)) sc.t = Infinity;

  function step(isPowered, dt) {
    if (isPowered && !wasPowered) {
      // Power on: every screen draws its own times and starts again from black.
      for (const [name, sc] of Object.entries(screens)) {
        sc.t = 0;
        sc.black = draw(rand, specs[name].black);
        sc.test = draw(rand, specs[name].test);
      }
    }
    wasPowered = isPowered;
    if (isPowered) for (const sc of Object.values(screens)) sc.t += dt;
  }

  function state(name) {
    const sc = screens[name];
    if (!wasPowered) return 'off';
    if (sc.t < sc.black) return 'black';
    if (sc.t < sc.black + sc.test) return 'test';
    return 'on';
  }

  const states = () => Object.fromEntries(Object.keys(screens).map((name) => [name, state(name)]));
  // How long each screen takes from power-on to its picture, in seconds (for tests and tuning).
  const durations = () => Object.fromEntries(Object.entries(screens).map(([name, sc]) => [name, { black: sc.black, test: sc.test }]));
  return { step, state, states, durations };
}

// --- Browser drawing -------------------------------------------------------

// The cover drawn over a display's SVG while it boots: black, or the self test (green text centred
// on a dim dark blue). add: the display's svgBuilder; width, height: its drawing box; font: its font.
export function buildBootCover(add, svg, { width, height, font }) {
  const g = add(svg, 'g', { display: 'none' });
  // Drawn well past the box: some pictures (the ND's arcs) reach beyond their drawing box.
  const back = add(g, 'rect', { x: -width, y: -height, width: width * 3, height: height * 3, fill: '#000' });
  const text = add(g, 'g', { 'font-family': font, 'text-anchor': 'middle', fill: '#3ddc84', 'font-size': 19 });
  SELF_TEST_LINES.forEach((line, i) => add(text, 'text', { x: width / 2, y: height / 2 - 6 + i * 28 }, line));
  let shown = null;
  return function show(state) {
    if (svg.lastChild !== g) svg.append(g); // always on top of the picture
    if (state === shown) return;
    shown = state;
    const covering = state === 'black' || state === 'test';
    g.setAttribute('display', covering ? 'inline' : 'none');
    back.setAttribute('fill', state === 'test' ? '#0b1a33' : '#000');
    text.setAttribute('display', state === 'test' ? 'inline' : 'none');
  };
}
