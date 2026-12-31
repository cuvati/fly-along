// Airlines (scene1/airlines.json): the fictional airlines a flight can be flown for. Each has a
// name ("Corniche Air"), the word said on the radio ("Corniche"), a three-letter code, colours for
// future art, the flight numbers it uses on this route, and whether it is enabled. Only enabled
// airlines get voice clips (tools/make-voices.mjs) and are offered in the game.
//
// flight.json names the scene's own airline and flight number (airlineId, flightNo). The values the
// screenplay and the announcements use are derived from an airline and a number:
//   {callsign}     "Corniche 412"   (the radio word and the number in digits; cast.json's
//                                    pronounce list has the voices say "four one two")
//   {airline}      "Corniche Air"
//   {flightNumber} "four one two"   (for the cabin announcements)
//   {flightCode}   "CNQ412"

export const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

// "412" -> "four one two": flight numbers are said digit by digit.
export function spokenDigits(number) {
  const s = String(number);
  if (!/^\d+$/.test(s)) throw new Error(`Flight number "${s}" is not digits`);
  return [...s].map((d) => DIGIT_WORDS[Number(d)]).join(' ');
}

// Problems with an airlines file, as sentences (empty when it is fine).
export function checkAirlines(data) {
  const problems = [];
  const list = data?.airlines;
  if (!Array.isArray(list)) return ['"airlines" must be a list'];
  const seen = { id: new Set(), code: new Set(), telephony: new Set(), name: new Set() };
  list.forEach((a, i) => {
    const at = `airline ${i + 1}${a?.id ? ` (${a.id})` : ''}`;
    if (!/^[a-z][a-z0-9-]*$/.test(a?.id ?? '')) problems.push(`${at}: id must be lower-case letters, digits or -`);
    for (const key of ['name', 'telephony']) if (typeof a?.[key] !== 'string' || !a[key].trim()) problems.push(`${at}: ${key} is missing`);
    if (typeof a?.telephony === 'string' && !/^[A-Z][a-z]+$/.test(a.telephony)) problems.push(`${at}: telephony must be one capitalised word, e.g. "Corniche"`);
    if (!/^[A-Z]{3}$/.test(a?.code ?? '')) problems.push(`${at}: code must be three capital letters`);
    if (!Array.isArray(a?.flightNumbers) || !a.flightNumbers.length) problems.push(`${at}: flightNumbers needs at least one number`);
    else for (const n of a.flightNumbers) if (typeof n !== 'string' || !/^[1-9]\d{0,3}$/.test(n)) problems.push(`${at}: flight number ${JSON.stringify(n)} must be 1 to 4 digits, as a string`);
    if (typeof a?.enabled !== 'boolean') problems.push(`${at}: enabled must be true or false`);
    if (a?.say !== undefined && (a.say === null || typeof a.say !== 'object' || Array.isArray(a.say)
      || !Object.entries(a.say).every(([k, v]) => k.trim() && typeof v === 'string' && v.trim()))) {
      problems.push(`${at}: say, when given, lists written words and how the voices say them, e.g. { "Verdon 236": "Verdon two three six" }`);
    }
    for (const key of Object.keys(seen)) {
      const v = typeof a?.[key] === 'string' ? a[key].toLowerCase() : null;
      if (v === null) continue;
      if (seen[key].has(v)) problems.push(`${at}: ${key} "${a[key]}" is used twice`);
      seen[key].add(v);
    }
  });
  if (!list.some((a) => a?.enabled === true)) problems.push('at least one airline must be enabled');
  return problems;
}

export const enabledAirlines = (data) => (data?.airlines ?? []).filter((a) => a.enabled === true);

export function airlineById(data, id) {
  const airline = (data?.airlines ?? []).find((a) => a.id === id);
  if (!airline) throw new Error(`No airline "${id}" in airlines.json`);
  return airline;
}

// The flight as flown for one airline under one number: flight.json's values plus the derived ones.
export function flightFor(flight, airline, number) {
  const n = String(number);
  return {
    ...flight,
    airlineId: airline.id,
    flightNo: n,
    callsign: `${airline.telephony} ${n}`,
    airline: airline.name,
    flightNumber: spokenDigits(n),
    flightCode: `${airline.code}${n}`,
  };
}

// The scene's own flight: flight.json's airline and number (what the tools and tests use).
export function defaultFlight(flight, data) {
  return flightFor(flight, airlineById(data, flight.airlineId), flight.flightNo);
}

// Today's flight: the chosen airline if it is enabled, otherwise a random enabled one ("random",
// or a choice since disabled), with one of its flight numbers. Nothing enabled: the scene's own.
export function rollFlight(flight, data, choice, rand = Math.random) {
  const offered = enabledAirlines(data);
  if (!offered.length) return defaultFlight(flight, data);
  const airline = offered.find((a) => a.id === choice) ?? offered[Math.floor(rand() * offered.length)];
  const numbers = airline.flightNumbers;
  return flightFor(flight, airline, numbers[Math.floor(rand() * numbers.length)]);
}

// Every flight the voices must be ready for: each enabled airline under each of its numbers.
export function flightVariants(flight, data) {
  return enabledAirlines(data).flatMap((a) => a.flightNumbers.map((n) => flightFor(flight, a, n)));
}

// The enabled airlines' own pronunciations, for pronounce() (src/lines.js): only what an airline
// writes in its "say" list, e.g. { "Verdon 236": "Verdon two three six" }. Nothing is added
// automatically, so an airline without "say" (Corniche) leaves what the voices are fed unchanged.
export function callsignPronunciations(data) {
  return Object.assign({}, ...enabledAirlines(data).map((a) => a.say ?? {}));
}
