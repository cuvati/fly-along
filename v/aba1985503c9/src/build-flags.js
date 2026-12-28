// What a build of the game switches on or off, in one place (a build, the free browser demo or the Steam version,
// sets these; the game reads them).
//
// saveProgress: the journey is kept on this computer between visits (src/progress.js, the key cockpit.progress).
// Off, it lives only while the tab is open (the tab's own storage: a reload or a ticket picked keeps it, a new visit
// starts in Nice), and every flight still plays every way. On by default. Whether the free demo keeps it is Remy's
// call ("Decide later", docs/2026-11-30-map-rules.md, rule 9). A developer tries it off with ?save=0.
//
// trial: the public browser trial (docs/2026-12-08-showing-it/trial-plan.md). On, the game has only the trial's
// flights (TRIAL below; src/flights.js FLIGHTS: the others have no ticket, no route on the map's chart, and a link
// naming one opens the map's own pick), every one of them can be boarded from the first visit (src/progress.js
// roadOf allOpen), the feedback form's link shows on the Credits screen, at the top of the debrief after landing and
// on the map, and the voice ratings are hidden (they would stay on the player's computer). Off on this Mac: the game as
// it is. Only the web build turns it on, in its own copy
// (desktop/make-app.mjs --web rewrites the line `trial: false,` below, so keep it as it is written).
// The game's name, as the player sees it (the tab's title, the notification, the web trial's front page, the desktop
// window). Remy, 17 Dec 2026: "Fly Along everywhere" (the finalist of 8 Dec, no subtitle; "Cockpit" was the working
// title). The folder, the repository and the saved journey's key stay "Cockpit"; the desktop app is "Fly Along" on disk
// too since 18 Dec (desktop/core.mjs APP_NAME, held equal to this; its old saves copied once).
export const GAME_TITLE = 'Fly Along';

export const BUILD_FLAGS = Object.freeze({
  saveProgress: true,
  trial: true,
});

// The trial's flights and its feedback form (Remy at the desk, 8 Dec 2026: "Nice-Orly, Orly-Keflavik,
// Reykjavik-Ilulissat, plus Bermuda if my flight of the trial build likes the island"; "Tally, no name or e-mail
// asked").
//   flights: the three always in it, by their ids in scene1/flights.json.
//   fourth: the fourth flight, the one value his flight of the trial build decides: 'newyork-bermuda', or
//           'montreal-newyork' (the fallback), or null for the three alone.
//   feedbackForm: the form's address, one value. Remy's Tally form, published 27 Dec 2026; the web build
//           refuses while it is still the placeholder below.
export const TRIAL = Object.freeze({
  flights: Object.freeze(['nice-orly', 'orly-keflavik', 'reykjavik-ilulissat']),
  fourth: 'newyork-bermuda',
  feedbackForm: 'https://tally.so/r/5XklOP',
});
export const FEEDBACK_PLACEHOLDER = 'https://tally.so/r/PLACEHOLDER';

// The ids of the trial's flights: its three, then its fourth when it has one.
export const trialFlightIds = (trial = TRIAL) => [...trial.flights, ...(trial.fourth ? [trial.fourth] : [])];

// The feedback form's address the page links to (the Credits screen, the debrief at the gate): only in the trial,
// and only a plain https address; else null (no link shown).
export const feedbackFormUrl = (flags = BUILD_FLAGS, trial = TRIAL) => (flags.trial && typeof trial.feedbackForm === 'string' && /^https:\/\/[^\s"<>]+$/.test(trial.feedbackForm) ? trial.feedbackForm : null);
