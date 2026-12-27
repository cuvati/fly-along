// The flight mode annunciator: the PFD's top line, in columns (thrust, vertical, lateral,
// approach) plus the engagement column. Simplified to the modes this flight uses.
// fma(s) returns { cols, armed, engage, joined }: cols, the active modes (green); armed, the modes
// armed to come next (cyan, the second row); engage, the engagement column (AP, FD, A/THR);
// joined, true when the vertical mode spans the vertical and lateral columns (LAND, FLARE, ROLL OUT).

// The ILS is received within 30 NM of the runway (as in the systems).
export const ILS_RANGE_NM = 30;
// The localizer is captured within 0.3 dots of the centreline.
const LOC_CAPTURE_DOTS = 0.3;
// A capture (LOC*, G/S*) shows until the needle is within 0.12 dots.
export const STAR_DOTS = 0.12;
// The route snaps onto the centreline where the localizer legs start: LOC* shows within 0.5 NM
// of that point (about 10 s at approach speed), so the capture is seen.
const LOC_STAR_NM = 0.5;
// G/S* also holds until the aircraft is really going down the glide (500 ft/min). Once G/S, it stays
// G/S (the systems' gsCaptured) while the air of the day moves the needle and the V/S a little.
export const GS_STAR_VS = -500;
// Climbing or descending on the FMA: the V/S beyond 300 ft/min (CLB, DES, ALT* near the cleared
// altitude); within it, level (ALT). Once level, ALT holds (the systems' altHeld) while the air of
// the day moves the altitude a few tens of feet, until the cleared altitude changes or the aircraft
// is more than ALT_HOLD_FT from it.
export const CAPTURE_VS = 300;
export const ALT_HOLD_FT = 250;
// Level at cruise is ALT CRZ from FL300 up. A level flown at exactly FL300 is held within ALT_HOLD_FT of it
// while the air of the day moves it across, so the line sits that much lower.
const CRUISE_FT = 30000 - ALT_HOLD_FT;
const levelMode = (s) => (s.altitude >= CRUISE_FT ? 'ALT CRZ' : 'ALT');
// LAND below 400 ft radio altitude.
const LAND_FT = 400;

const BLANK = ['', '', '', ''];

// The localizer is captured: LOC or APPR pressed, in range, the needle within 0.3 dots.
function locCaptured(s) {
  const c = s.controls;
  if (c.loc !== 'on' && c.appr !== 'on') return false;
  return s.toGo <= ILS_RANGE_NM && Math.abs(s.locDev) <= LOC_CAPTURE_DOTS;
}

// Joining the localizer: within 0.5 NM either side of where the legs on the runway course start:
// the first leg into a localiser point (loc: src/route.js marks them, the final approach fix's and
// the runway's, and after a vector the intercept's next ones). A route without the marks: back from
// the last leg while the legs keep its course, never into a vectored leg (one from a vector point).
function joiningLoc(s) {
  const legs = s.route?.legs;
  if (!legs?.length) return false;
  let first = legs.findIndex((l) => l.to.loc);
  if (first < 0) {
    const course = legs.at(-1).to.course;
    if (course === undefined) return false;
    first = legs.length - 1;
    while (first > 0 && legs[first - 1].to.course === course && legs[first - 1].from.kind !== 'vector') first -= 1;
  }
  return Math.abs(s.flown - legs[first].start) < LOC_STAR_NM;
}

// The thrust column follows the vertical mode: THR CLB in the climb, IDLE in an idle descent;
// SPEED otherwise, while the auto-thrust holds the speed. Thrust levers back to idle in the
// flare (RETARD): the auto-thrust disconnects and the column empties.
function thrustMode(s, vertical) {
  if (vertical === 'CLB') return 'THR CLB';
  if (vertical === 'DES' && s.thrust === 'idle') return 'IDLE';
  if ((vertical === 'FLARE' || vertical === 'LAND') && s.thrust !== 'speed') return '';
  return 'SPEED';
}

// In the air, after the take-off: climb, cruise, descent, and the approach down to the flare.
function flying(s) {
  const c = s.controls;
  const cat = c.appr === 'on' ? 'CAT 1' : '';
  if (s.flare) return { cols: [thrustMode(s, 'FLARE'), 'FLARE', '', cat], joined: true };
  if (s.onGlide && s.radioAlt < LAND_FT) return { cols: [thrustMode(s, 'LAND'), 'LAND', '', cat], joined: true };
  let vertical;
  if (s.onGlide) vertical = s.gsCaptured || (Math.abs(s.gsDev) <= STAR_DOTS && s.vs <= GS_STAR_VS) ? 'G/S' : 'G/S*';
  // A vertical speed from ATC, dialled in on the FCU (until the cleared altitude is captured).
  else if (s.selectedVs !== null && s.selectedVs !== undefined) vertical = 'V/S';
  else if (s.altHeld && s.altHeldAt === s.targetAltitude) vertical = levelMode(s);
  else {
    const toTarget = s.targetAltitude - s.altitude;
    const climbing = s.vs > CAPTURE_VS && toTarget > 0;
    const descending = s.vs < -CAPTURE_VS && toTarget < 0;
    if ((climbing || descending) && Math.abs(toTarget) < 1000) vertical = 'ALT*'; // capturing the cleared altitude
    else if (climbing) vertical = 'CLB';
    else if (descending) vertical = 'DES';
    else vertical = levelMode(s);
  }
  let lateral = 'NAV';
  // Climb thrust before the gear is up: still on the runway track.
  if (s.rotated && !s.gearUp && s.vs > 300) lateral = 'RWY TRK';
  else if (locCaptured(s)) lateral = Math.abs(s.locDev) > STAR_DOTS || joiningLoc(s) ? 'LOC*' : 'LOC';
  // A heading from ATC, dialled in on the FCU: HDG instead of the route (NAV).
  else if (s.selectedHeading !== null && s.selectedHeading !== undefined) lateral = 'HDG';
  return { cols: [thrustMode(s, vertical), vertical, lateral, cat], joined: false };
}

// The second row, in cyan: under SRS (the take-off roll and just after lift-off), CLB; under RWY or
// RWY TRK, NAV; in the climb or descent (V/S too), ALT (the cleared altitude will be captured). With
// APPR pressed, G/S until the glide slope is captured; with LOC or APPR, LOC until the localizer is
// (under HDG on a vector, too).
function armedModes(s, cols, joined) {
  if (joined) return [...BLANK];
  const c = s.controls;
  const [, vertical, lateral] = cols;
  let nextVertical = vertical === 'SRS' ? 'CLB' : ['CLB', 'DES', 'V/S'].includes(vertical) ? 'ALT' : '';
  let nextLateral = lateral === 'RWY' || lateral === 'RWY TRK' ? 'NAV' : '';
  if (s.airborne && c.appr === 'on' && !vertical.startsWith('G/S')) nextVertical = 'G/S';
  if (s.airborne && (c.loc === 'on' || c.appr === 'on') && !lateral.startsWith('LOC')) nextLateral = 'LOC';
  return ['', nextVertical, nextLateral, ''];
}

export function fma(s) {
  const c = s.controls;
  // Engagement column: which autopilot, the flight directors, and auto-thrust.
  const engage = [
    [c.ap1 === 'on' && 'AP1', c.ap2 === 'on' && 'AP2'].filter(Boolean).join('+'),
    c.fd === 'on' ? '1FD2' : '',
    c.athr === 'on' ? 'A/THR' : '',
  ];
  // After touchdown: ROLL OUT while the flight directors (or an autopilot) are on, until they go off
  // or the taxi starts (a taxi route chosen); then the columns are blank.
  if (s.touchdown && !s.airborne) {
    const guided = !s.taxiRouteName && (c.fd === 'on' || c.ap1 === 'on' || c.ap2 === 'on');
    const cols = guided ? ['', 'ROLL OUT', '', c.appr === 'on' ? 'CAT 1' : ''] : [...BLANK];
    return { cols, armed: [...BLANK], engage, joined: guided };
  }
  // On the ground, take-off thrust set means MAN FLX, SRS (speed reference) and RWY. After lift-off,
  // still on take-off thrust: SRS holds, and RWY TRK follows the runway track until the gear is up.
  const takeoff = s.thrust === 'flex' || s.thrust === 'stab';
  let cols;
  let joined = false;
  if (!s.airborne) cols = takeoff ? ['MAN FLX', 'SRS', 'RWY', ''] : [...BLANK];
  else if (takeoff) cols = ['MAN FLX', 'SRS', s.gearUp ? 'NAV' : 'RWY TRK', ''];
  // A go-around (a special flight's: src/systems.js startGoAround): thrust levers in TOGA, SRS, and
  // GA TRK on the runway's track until the first heading is turned to.
  else if (s.thrust === 'toga') cols = ['MAN TOGA', 'SRS', s.selectedHeading !== null && s.selectedHeading === s.missedTrack ? 'GA TRK' : 'HDG', ''];
  else ({ cols, joined } = flying(s));
  return { cols, armed: armedModes(s, cols, joined), engage, joined };
}
