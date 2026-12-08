// Qwillion patch notes, shown on the Updates board (menu -> Updates).
//
// To post a patch, add an entry to the TOP of the list:
//
//   {
//     version: "0.6.0",            // shown as "v0.6.0"
//     date: "2026-12-10",          // YYYY-MM-DD
//     title: "Short headline",     // optional
//     notes: [
//       { tag: "new",   text: "Something players can now do." },
//       { tag: "fix",   text: "Something that was broken and isn't." },
//       { tag: "tweak", text: "Something that changed or got balanced." }
//     ]
//   },
//
// Tags: new, fix, tweak, behind (behind-the-scenes work, shown as "Tech"). Text is plain text.
// Players see a dot on the menu until they open the board after a new patch.
window.QWILLION_UPDATES = [
  {
    version: "0.5.0",
    date: "2026-12-08",
    title: "Catch it like you mean it",
    notes: [
      { tag: "new", text: "Right answers now play the catch animation full screen." },
      { tag: "new", text: "Skins are here! Dive as a different Fish Pokémon — swap anytime in Settings." },
      { tag: "new", text: "Regional variants and other alternate forms now count as answers." },
      { tag: "new", text: "Small typos in your guesses get autocorrected." }
    ]
  },
  {
    version: "0.4.0",
    date: "2026-12-06",
    title: "Dailies go live",
    notes: [
      { tag: "new", text: "One daily team per day, the same for everyone, released at midnight Central." },
      { tag: "new", text: "Qwilfish dive meter shows how deep your team goes." },
      { tag: "tweak", text: "Pick rates only count finished runs." },
      { tag: "behind", text: "Answers are checked on the server, with limits per network to keep spam out." },
      { tag: "behind", text: "Security hardening." }
    ]
  },
  {
    version: "0.3.0",
    date: "2026-11-05",
    title: "The reef",
    notes: [
      { tag: "new", text: "Animated pixel reef background and a new look." },
      { tag: "new", text: "Poké Ball catch animation." },
      { tag: "new", text: "Team sidebar, ball key and scoring." },
      { tag: "new", text: "Gym badge scoring with a badge case." },
      { tag: "new", text: "Region of origin questions." },
      { tag: "tweak", text: "Fewer base stat questions." }
    ]
  },
  {
    version: "0.1.0",
    date: "2026-10-29",
    title: "First dive",
    notes: [
      { tag: "new", text: "Qwillion beta: catch six Pokémon to build a team." }
    ]
  }
];
