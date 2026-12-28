// Qwillion patch notes, shown on the Updates board (menu -> Updates).
//
// To post a patch, add an entry to the TOP of the list:
//
//   {
//     version: "0.6.0",            // shown as "v0.6.0"
//     date: "2026-12-10",          // YYYY-MM-DD: the daily it goes live with. Hidden until
//                                  // then, so a patch can be pushed early. A gameplay change
//                                  // also needs the same date in RULES_FROM (js/quiz.js).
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
    version: "1.0.0",
    date: "2026-12-28",
    title: "Qwillion 1.0!",
    notes: [
      { tag: "new", text: "You now get 30 seconds for each question; run out of time, and you don't catch anything!" },
      { tag: "new", text: "Added Easy Mode in Settings, which turns the timer off, but your score won't count towards the daily curve." },
      { tag: "new", text: "Added a daily score curve after you complete your run." },
      { tag: "new", text: "Added Pokédex - keeps every Pokémon you've caught in a daily." },
      { tag: "new", text: "Added Shiny Pokémon - The rarer the ball, the better your odds." },
      { tag: "new", text: "Your profile shows your streak, stats and a calendar of past dailies. Tap a day you played to see its results." },
      { tag: "new", text: "Sign in with Google to keep your progress on any device. (Fully optional)" },
      { tag: "new", text: "Pokémon names are now suggested as you type and show whether they're in your Pokédex when being searched." },
      { tag: "new", text: "Added Credits page." },
      { tag: "tweak", text: "Your partner can now be any Pokémon you've caught. If you'd already picked one, you keep it." },
      { tag: "tweak", text: "Removed some of the more obscure stat, type and region questions." },
      { tag: "tweak", text: "Master Balls are now picked from a wider range of Pokémon." },
      { tag: "tweak", text: "If you didn't get the Master Ball answer today, it's revealed tomorrow." },
      { tag: "fix", text: "Only your first answer to each question counts." },
      { tag: "behind", text: "The server does less work per player, so the daily can handle more players." }
    ]
  },
  {
    version: "0.8.1",
    date: "2026-12-11",
    notes: [
      { tag: "tweak", text: "Reworded the evolution stone question to make it clearer." }
    ]
  },
  {
    version: "0.8.0",
    date: "2026-12-11",
    notes: [
      { tag: "new", text: "On the end screen, switch between the most common and the rarest answers for each question. The rarest list puts the Master Ball answer on top." },
      { tag: "tweak", text: "Searching the answers now shows matches as you type." },
      { tag: "tweak", text: "Picks that reach 3% now only become a Poké Ball on questions with more than 50 possible answers." },
      { tag: "tweak", text: "Rebalanced answer scoring a bit for smoother gameplay." },
      { tag: "fix", text: "Qwilfish, Farfetch'd, Corsola and Red-Striped Basculin no longer count as evolving Pokémon." },
      { tag: "fix", text: "Alolan Raichu and Galarian Slowbro no longer count as having a Mega Evolution." }
    ]
  },
  {
    version: "0.7.1",
    date: "2026-12-10",
    notes: [
      { tag: "behind", text: "The server does much less work per player, so the daily can handle more players." }
    ]
  },
  {
    version: "0.7.0",
    date: "2026-12-10",
    title: "The crowd decides",
    notes: [
      { tag: "tweak", text: "Once 100 players have finished the daily, any answer picked by 3% or more of them is Poké Ball rarity." },
      { tag: "tweak", text: "The Master Ball is now a single Pokémon, randomly picked from the rarest answers when the puzzle is made, and its rarity doesn't shift with player answers." },
      { tag: "tweak", text: "Once 100 answers are in for a question, the first player to catch an answer nobody has given yet gets at least an Ultra Ball for it. After that, it's scored as usual." },
      { tag: "new", text: "Once 50 answers are in for a question, catching an answer nobody has given yet shows as a First catch!" },
      { tag: "tweak", text: "How many players picked your answer no longer shows while you play. You'll see it at the end of your run instead." },
      { tag: "new", text: "After your run, check the eligible answers for each question and see their rarities." },
      { tag: "new", text: "Share your team! After your run, save a picture of your team, score and badges to share or post on X (Twitter)." }
    ]
  },
  {
    version: "0.6.1",
    date: "2026-12-09",
    title: "A tidier menu",
    notes: [
      { tag: "tweak", text: "The menu now only has Daily route, Partner, Settings and Updates." },
      { tag: "tweak", text: "Pick your partner from the new Partner page in the menu instead of Settings." },
      { tag: "tweak", text: "Settings moved into the menu, so the button in the top right is gone." }
    ]
  },
  {
    version: "0.6.0",
    date: "2026-12-09",
    title: "The daily route",
    notes: [
      { tag: "new", text: "The game now takes place on Route 29, starting from New Bark Town." },
      { tag: "new", text: "Catches now happen out on the route: your Poké Ball flies at the Pokémon right there in the grass." },
      { tag: "new", text: "Twelve new kinds of question, from abilities and moves to colors, sizes and first letters." },
      { tag: "new", text: "New partners to walk with: Wailmer, Finneon, Mantyke, Huntail and Eelektrik." },
      { tag: "tweak", text: "Your score is counted in steps along the route instead of metres deep, and Dive is now Throw." },
      { tag: "tweak", text: "Skins are now partners. Gyarados, Sharpedo, Chinchou, Lanturn and Overqwil were removed." },
      { tag: "tweak", text: "The badge case now holds Johto's eight badges, from the Zephyr Badge to the Rising Badge." },
      { tag: "tweak", text: "Each question now has exactly one Master Ball answer, a few more Ultra Balls and fewer Poké Balls." }
    ]
  },
  {
    version: "0.5.0",
    date: "2026-12-08",
    notes: [
      { tag: "new", text: "Right answers now play the catch animation full screen." },
      { tag: "new", text: "Skins: play as a different Fish Pokémon. Change it in Settings." },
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
    title: "First release",
    notes: [
      { tag: "new", text: "Qwillion beta: catch six Pokémon to build a team." }
    ]
  }
];
