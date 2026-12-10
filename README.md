# Qwillion

**Play it here: https://mikupuff.github.io/Qwillion/**

Qwillion is a daily Pokémon trivia game. Every day there's a new route with six questions, the same six for everyone. You answer each one by naming a Pokémon, and every right answer joins your team. The *catch* (wink wink) is that obvious answers aren't worth much. The more obscure your pick, the better the ball it's caught in and the more points you get.

It's a fan project: free, non-commercial, no accounts, no ads.

## How to play

1. Read the question. It might be "Name a Pokémon that evolves by trading," "Name a Fire type from Hoenn," "Name a Pokémon Ash owned in the anime," or one of a few dozen other kinds.
2. Type a Pokémon and hit **Throw**. Small typos get fixed for you, and regional forms count.
3. If it's right, you catch it. Each Pokémon can only be on your team once, so no repeats.
4. After six catches, view and share your team, score and badges.

A new route unlocks every night at midnight Central time. You get one run at the daily. Your progress is saved on your device, so you can close the tab and come back to it.

## Scoring

Every correct answer is caught in one of five balls, depending on how rare that answer is:

| Ball | Points | What it means |
|---|---|---|
| Poké Ball | 10 | A common answer |
| Premier Ball | 30 | A solid pick |
| Great Ball | 60 | A good find |
| Ultra Ball | 85 | A rare pull |
| Master Ball | 100 | The single rarest answer |

Every question has exactly one Master Ball answer, chosen when the puzzle is made, plus at least a few Ultra Balls.

Your points add up into **steps** along Route 29 (one point is ten steps) and into **badges**. There are eight to earn, the Johto badges from Zephyr to Rising. If you lean on the popular answers you'll get two or so. Getting all eight means finding a lot of Ultra and Master Balls.

## How rarity works

Rarity starts from how well known each Pokémon is, mixed from three sources:

- Bulbapedia's 2026 most and least visited pages
- Google Trends search interest (with a correction so newer Pokémon aren't punished for being new)
- A 2019 favorite Pokémon survey (used very sparingly to account for the two new generations since then)

Then the players take over. As people finish the daily, their answers get mixed in too, and they count for more the more runs come in. Once 100 people have played, any answer that 3% or more of them gave becomes a Poké Ball, as long as the question has more than 50 possible answers. In other words, if everyone thought of it, it's not rare.

There's also a reward for being first. Once a question has 50 answers, naming something nobody has said yet shows up as a **First catch!** After 100 answers, a first catch is worth at least an Ultra Ball.

## After your run

When you finish, you can:

- Look through every valid answer for each question and see what ball it was worth
- See how many players picked each one
- Share a picture of your team, score and badges, or post it on X (Twitter)

You can also pick a **Partner** from the menu, a water Pokémon that walks the route with you. Qwilfish is the default, obviously. Right now they're all unlocked, but later they'll unlock with daily streaks.

## How it's built

There's no framework or build step. It's plain HTML, CSS and JavaScript.

- **The site** (`index.html`, `js/`, `css/`, `assets/`) is hosted on GitHub Pages.
- **The API** (`worker/`) is a Cloudflare Worker with a D1 database. It stores the dailies, checks answers, counts picks and decides when a new daily unlocks, so changing your device's clock won't get you tomorrow's route early.
- **The builder** (`builder/`) is the tool I use to make each day's questions. It runs on my computer, or on my phone behind a password.
- **Pokémon data** comes from [PokeAPI](https://pokeapi.co/). Some lists, like starters, fossils, pseudo-legendaries and trainers' teams, are written by hand in `data/pokemon-lists.js`.

Setup, deployment and the API reference are in [worker/README.md](worker/README.md).

### Running it locally

```bash
cd worker
npm install
echo DEV_PASSWORD=pick-a-password > .dev.vars
echo IP_SALT=any-long-random-string >> .dev.vars
npm run migrate:local
npm run dev
```

Then open http://localhost:8787. That serves both the site and the API.

## Privacy

Your daily answers are saved with a random ID your browser makes. They're used to show how other players answered and to tune rarity. There are no accounts, no cookies and no ads. Your network address is only kept in scrambled form, to limit spam.

## Credits

- Pokémon data from [PokeAPI](https://pokeapi.co/)
- Badge sprites from Pokémon HeartGold/SoulSilver, ripped by Kyo Wolf ([The Spriters Resource](https://www.spriters-resource.com/))
- New Bark Town and Route 29 maps from Pokémon HeartGold/SoulSilver, via the [Bulbagarden Archives](https://archives.bulbagarden.net/)
- Rarity data from Bulbapedia, Google Trends (via poke-trends.com) and a 2019 favorite Pokémon survey

Qwillion is a fan-made, non-commercial project. It's not affiliated with Nintendo, Game Freak or The Pokémon Company. Pokémon and all related names are trademarks of their respective owners.
