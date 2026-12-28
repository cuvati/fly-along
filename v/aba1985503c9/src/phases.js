// The phases of a flight: a fixed list of procedural phases, gate to gate, in the order they come.
// A flight names its chapters as it likes (the screenplay's CHAPTER ids); flight.json's `phases`
// map says which phase each chapter is, and the engine (the windscreen, the SD page, the skips, the
// debrief...) only ever looks at the phase. The parser stamps each chapter with its phase
// (src/screenplay.js), so chapters carry it: { id, title, phase, ... }.
//
// The data checker (src/check-flight.js) holds a flight to these rules: every chapter has a phase
// from this list, each phase at most once, in this order. A flight may leave phases out, at the start and the end too
// (a short scene that starts in the air); only a whole flight runs from FIRST_PHASE to LAST_PHASE.
export const PHASES = Object.freeze([
  'cold-and-dark', // at the departure gate, the aircraft cold and dark: power, the preparation
  'before-start', // the before start checklist, doors closing
  'pushback', // start-up and push clearance, the push back from the stand
  'engine-start', // the engines starting (the push may still be going on)
  'taxi-out', // after start, the taxi to the holding point
  'takeoff', // line-up, the take-off roll, the lift-off
  'climb',
  'cruise',
  'top-of-descent', // the descent preparation at cruise level
  'descent',
  'approach',
  'landing', // short final, the touchdown, the roll-out
  'taxi-in', // off the runway, the taxi to the stand
  'arrival-gate', // on the stand: shutdown, parking
]);
export const FIRST_PHASE = PHASES[0];
export const LAST_PHASE = PHASES.at(-1);
export const isPhase = (phase) => PHASES.includes(phase);

// Groups the code asks about.
// At the departure stand, before the taxi: the terminal is ahead.
export const AT_DEPARTURE_STAND = Object.freeze(['cold-and-dark', 'before-start', 'pushback', 'engine-start']);
// On the ground at the departure airport, up to the take-off.
export const DEPARTURE_GROUND = Object.freeze([...AT_DEPARTURE_STAND, 'taxi-out', 'takeoff']);
// From the gate to the top of the climb.
export const LEAVING = Object.freeze([...DEPARTURE_GROUND, 'climb']);
// Flying between the take-off and the descent.
export const EN_ROUTE = Object.freeze(['climb', 'cruise', 'top-of-descent']);
// The arrival, from the descent to the stand.
export const ARRIVAL = Object.freeze(['descent', 'approach', 'landing', 'taxi-in', 'arrival-gate']);
// From the approach on: lined up with the arrival runway's course, then on the ground after it.
export const FINAL = Object.freeze(['approach', 'landing', 'taxi-in', 'arrival-gate']);
// After the landing: the wheels on the ground at the arrival airport.
export const AFTER_LANDING = Object.freeze(['taxi-in', 'arrival-gate']);

// The chapter of a phase in this flight (chapters as the parser gives them), or null.
export const chapterOfPhase = (chapters, phase) => chapters.find((c) => c.phase === phase)?.id ?? null;
// The phase of a chapter, or null.
export const phaseOfChapter = (chapters, id) => chapters.find((c) => c.id === id)?.phase ?? null;
