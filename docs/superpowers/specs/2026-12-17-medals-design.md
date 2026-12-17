# Medals: 50 medals, a medals page, and medals that actually unlock

Date: 2026-12-17. Item 3 of the 2026-11-27 platform polish list.

## Why

Medals are meant to give players something to chase across all the games and a reason to come back.
Today they mostly don't work:

- There are 11 medals in `FF.Stats.ACHIEVEMENTS` (js/scoring.js). Only First Win, Game Collector,
  Word Master, Brain Box, Game Night Champion and Number Challenge's three (streak5, streak10, perfect)
  can ever unlock. Fastest Finger, World Explorer and Creative Genius never do.
- First Win unlocks when *anyone* on the phone wins (`recordResult` uses `winnerName`).
- Room games do count for stats (js/registry.js ~1134 and ~1146 call `recordGamePlayed` and
  `recordResult` with the room uid), but never run any medal rule and never pass `winnerName`, so rooms
  give no medals.
- Game Night Champion unlocks for whoever finishes a Game Night (registry.js ~1845, ~1883), not for
  the account owner winning it.
- Nothing tells you when you earn a medal. Medals only show as a strip on the dashboard and a list on
  the profile overview (js/app.js ~2082 and ~2143). Icons + a colour, no pictures.

Success: every medal in the list below can be earned in normal play, a new medal shows on the end
screen the moment it is earned, and the medals page makes the next medal obvious.

## Goals

- 50 medals in four kinds, with custom art made in Codex.
- One medal checker (`js/medals.js`) holds every medal and its rule; games only report facts.
- A medals page (four groups, "Almost there" on top) and a medal pop-up.
- A new-medal card on the one end screen; a top banner for medals earned outside a game.
- Room games, Live match, the daily game, challenges and celebration library games count.
- Existing players keep what they earned and get any medal their saved stats already qualify for.

## Non-goals

- Server-checked medals. Medals live with stats on the device and sync like stats do (js/sync.js);
  someone who edits their storage can give themselves medals. Accepted: medals are for fun, not prizes.
- Medals for other players on a shared phone. Medals belong to the signed-in player (or the guest on
  that device) only.
- Medals on leaderboards, medal points, or medal XP.
- Changing points, XP or levels.

## Anti-goals (failure even if it works)

- A medal that can never be earned (the problem today). Every medal needs a test that earns it.
- A medal earned for someone else's win or streak on the same phone.
- The end screen blocked or slowed by medals: no extra taps to reach Play again.
- A burst of "new medal" cards for old players on their first game after release. Back-filled medals
  are given quietly (see Migration).

## The medals (50)

Ladder medals have bronze, silver and gold steps and count as three medals. They share one picture;
the step shows as the rim colour (bronze #c97a3d, silver #b9c1d3, gold #f5b301).

**Coming back (12)**

| id | Name | Earned by |
|---|---|---|
| welcome | Welcome Aboard | Finish your first game |
| collector (3) | Game Collector | 10 / 50 / 200 games played |
| onARoll (3) | On a Roll | Play on 3 / 7 / 30 days in a row |
| levelUp (3) | Level Up | Reach level 5 / 10 / 25 |
| earlyBird | Early Bird | Finish a game between 5:00 and 7:00 local time |
| nightOwl | Night Owl | Finish a game between 22:00 and 3:00 local time |

**Skill (12)**

| id | Name | Earned by |
|---|---|---|
| winner (3) | Winner | Win 1 / 10 / 50 games against at least one other player (you alone on top, no tie, points > 0, the same rule as `myWins`) |
| hotStreak (3) | Hot Streak | Your own best streak in one game: 5 / 10 / 20 right in a row |
| fastest | Fastest Finger | Your own fastest right answer under 1 second |
| perfect | Perfect Round | Finish a game with at least 5 answers and no wrong ones |
| wordMaster | Word Master | Find 15 or more words in one game |
| brainBox | Brain Box | 10 or more quiz answers right in one game |
| topTen | Top Ten | Your score places in the top 10 of any leaderboard (game board or daily board) |
| numberOne | Number One | Your score places 1st on any leaderboard |

**Exploring (13)**

| id | Name | Earned by |
|---|---|---|
| curious (3) | Curious | Play 5 / 15 / every game in the library (every = every game in `FF.Games` that is listed, at the time of checking) |
| kind_words | Word Wizard | Play 10 games of the words kind (`word` and `words` count together) |
| kind_quiz | Quiz Whiz | 10 quiz games |
| kind_memory | Memory Keeper | 10 memory games |
| kind_numbers | Number Cruncher | 10 numbers games |
| kind_reaction | Quick Reflexes | 10 reaction games |
| kind_visual | Sharp Eyes | 10 visual games |
| kind_bible | Bible Scholar | 10 Bible games |
| kind_world | Globe Trotter | 10 world games |
| kind_party | Party Starter | 10 party games |
| kind_creative | Creative Genius | 10 creative games |

**Playing with others (13)**

| id | Name | Earned by |
|---|---|---|
| rooms (3) | Room Regular | Finish 1 / 10 / 50 room games |
| host | Host | Finish a room game in a room you host |
| liveWinner | Live Winner | Win a Live match |
| challenger | Challenger | Send a challenge |
| goldenTicket | Golden Ticket | Play a challenge a friend sent you |
| challengeBeaten | Challenge Beaten | Beat the score on a friend's challenge |
| daily (3) | Daily Player | Play the daily game on 1 / 7 / 30 different days (past days count) |
| champion | Game Night Champion | Win a full Game Night (existing rule) |
| partyTime | Party Time | Play a game at a Celebration: a library game played there, or one of the Celebration's own phone games (quiz, Word by Word, Picture Rush and the other team games). Those don't touch `FF.Stats` today, so each calls `FF.Medals.note('celebrationGame')` when the player's phone finishes it, for a signed-in player or a guest on that device |

Old ids map to new ones so nobody loses a medal: firstWin → winner bronze, tenGames → collector bronze,
streak5 → hotStreak bronze, streak10 → hotStreak silver, fastest → fastest, wordMaster → wordMaster,
brainBox → brainBox, explorer → kind_world, creative → kind_creative, perfect → perfect,
champion → champion.

## Approaches considered

1. **One medal checker (picked).** `js/medals.js` holds all 50 medals, each with a rule over the
   player's stats and this game's facts. Stats gain a few counters. Games report facts, never medal
   ids. Picked because it fixes the "medal never unlocks" problem in one place and covers ~32 games
   without touching most of them.
2. **Each game unlocks its own medals** (today's pattern via `results.achievements`). Rejected: code in
   every game, rules spread out, and it is how 6 of 11 medals ended up unreachable.
3. **Server-checked medals.** Rejected: most games score on the device, so the server can't see
   streaks or speed; weeks of work for a fun feature.

## How it works

### Data (in `stats`, synced as today)

- `medals`: `{ <medalId>: { at: <ms>, step: 1|2|3, steps: { 1: <ms>, 2: <ms> } } }`. `step` only for
  ladders. Replaces the `achievements` array (kept read-only for migration).
- **Sync (Claude's call):** `stats` is last-write-wins in js/sync.js, so a medal earned offline on one
  device could be lost. `medals` gets merged on sync like `missionTrail` is: union of ids, highest
  step, earliest date per step.
- Existing counters reused: `gamesPlayed`, `byCategory` (plays per kind, so kind medals back-fill),
  `daily`, `myWins`, `xp`.
- New counters: `byGame` (gameId → plays), `dayRunNow` + `lastDay` + `bestDayRun` (running values,
  because `daily` is cut to 62 days), `roomGames`, `hostedGames`, `dailyDone` (set of daily keys
  played), `liveWins`, `challengesSent`, `challengesPlayed`, `challengesBeaten`, `celebrationGames`.
  These start at 0, except `bestDayRun`, which back-fills from `daily`. The old group-wide
  `bestStreak`/`fastest` stay for the stats screen.

### Whose games count (Claude's call)

- **Playing medals** (Coming back, Exploring, the room/daily/challenge counters) count every game
  finished on your account, whether or not you have a player in it. This matches how `gamesPlayed`,
  `daily` and `byCategory` already count, so they back-fill, and the person who runs games for the
  family still gets credit.
- **Skill medals** (Winner, Hot Streak, Fastest Finger, Perfect Round, Word Master, Brain Box, Top
  Ten, Number One, Live Winner, Game Night Champion) need your own row: `meId` in local games, your uid
  in rooms. In team games your team's row counts when you are on it (rooms know the team; a local
  team game counts when the "me" player is in the winning team). No `ranked[0]` fallback: if there's
  no row for you, no skill medal.
- **Bots count as opponents** in Live match. They are shown as players, and Live Winner would almost
  never unlock otherwise.

### The checker

- `FF.Medals.LIST` — the 50 definitions: `{ id, kind, art, name (t key), desc (t key), steps?: [n1,n2,n3], value(stats) }`
  for counting medals, or `{ id, kind, art, name, desc, test(facts, stats) }` for one-game feats.
- `FF.Medals.check(facts)` → array of newly earned `{ id, step }`. Called by `FF.GameFlow` after stats
  are saved for every finished game (local, room, Live match, daily, past daily, celebration).
- `FF.Medals.note(event, data)` for events outside a game: `challengeSent`, `challengePlayed`,
  `challengeBeaten`, `boardPlace` (when the end screen's leaderboard places resolve: rank ≤ 10 /
  rank 1). Saves the counter, runs `check`, and shows the top banner for anything new.
- `facts` for one game: `{ gameId, kind, room: bool, host: bool, live: bool, daily: bool,
  celebration: bool, me: <my row from results>, won: bool, at: Date }`.
  `me` carries my own `bestStreak`, `fastest`, `correct`, `wrong`, `words`, `quizRight` when the game
  reports them per player.

### What games must report

- Games that already put per-player `bestStreak` / `fastest` on result rows: nothing to do (the checker
  reads `me`).
- Games that only report a group best: move it onto each player's row.
- `fastest` is milliseconds everywhere. Number Challenge sends seconds today (numberChallenge.js
  ~1092): convert it.
- Perfect Round: every `FF.Scoring` row already has `correct`, `wrong`, `answers` (scoring.js ~99),
  but some games only log right answers, so a row with `wrong: 0` proves nothing. The checker keeps an
  opt-in list `FF.Medals.PERFECT_GAMES` of games that log both (start with quiz, Bible games,
  Guess It!, Say What?, Logo Rush, Guess the Country, GeoSpin, What's Missing?, Number Challenge;
  the builder checks each one logs wrong answers before adding it).
- Word Master: `words` on the player row (Letter Rush today sends `mostWords` for the group).
- Brain Box: `correct` on the row for quiz-kind games.
- Remove `results.achievements` from Letter Rush, Quiz Mix and Number Challenge once the checker
  covers their medals.

### Rooms, Live match, Game Night, challenges

- The room branch of `FF.GameFlow.end` already records the game; add `FF.Medals.check` after
  `recordResult` with `room: true`, `host: FF.Room.current().isHost`. Room games played before release
  are in `gamesPlayed` but can't be told apart, so `roomGames` starts at 0.
- **Live match (Claude's call):** when a room is entered through Live match matchmaking, keep a flag
  on this phone for that room code. Every game finished in that room counts as `live: true`; Live
  Winner needs me alone on top.
- **Game Night Champion:** move the unlock out of registry.js ~1845/~1883 into the checker; it needs
  the "me" player to be `standings[0]` with no tie.
- **Quiz-topic challenges** (`FF.Challenge.create` / `accept`, social.js ~590–631) skip `GameFlow` and
  call `recordExtra`. They call `FF.Medals.note('challengeSent' | 'challengePlayed' |
  'challengeBeaten')` themselves, as do the game challenges that go through `GameFlow`.
- **Daily Player (Claude's call):** counts distinct daily puzzles played (the UTC `utcKey` of each
  daily), today's or past days, so 5 past days in one sitting gives 5. Back-fills from `dailyLog`.

### Screens

- **End screen** (js/endScreen.js): a "New medal" card per new medal under the results, before XP:
  medal picture, "New medal · Silver" (step if a ladder), name, one-line reason. Shine animation and the
  medal sound when animations are on; stacked when there are several. Tapping opens the pop-up. No
  extra step before Play again.
- **Top banner** for medals from `note()`: dark toast at the top, picture + "New medal" + name, 4 s,
  tap opens the pop-up. Uses the existing toast layer (`--z-toast`).
- **Medals page** (a new in-app view `medals`, like `leaderboard`; the app's views have no URL of their own): title, "23 of 50 earned" + progress bar;
  "Almost there" row = up to 3 unearned medals with the highest progress (counting medals only),
  each with a mini bar; then the four kinds as headed grids ("Coming back 7 of 12"). Earned medals show
  the picture; ladders show three dots. Locked medals show a grey padlock disc, name and a short
  how-to line. Light theme like the profile; works in dark theme with existing tokens.
- **Medal pop-up**: big picture, kind, name, how to earn it, date earned, and for ladders the three
  steps with numbers, ticks and dates, plus a bar to the next step. Close button only. Built with the
  site's existing dialog, no browser dialogs.
- **Dashboard strip** and **profile overview list**: keep the strip (earned medals first, then a
  "See all" link to `/medals`); replace the profile overview grid with the same link.

### Art

- Pictures made in Codex from a prompt pack, `docs/art/medals-prompts.md`: 34 pictures (one per
  medal, one per ladder: 6 + 8 + 11 + 9), 6 per sheet on a plain background, 6 sheets. Cut with
  `tools/cut-art-sheets.py` into `assets/images/medals/<art>.webp`, ~256 px, transparent.
- Until a picture exists, the medal falls back to today's look (icon on its colour), so the code can
  ship before the art.
- Style (Claude's call, Brighton to confirm when reading the prompt pack): glossy, chunky 3D cartoon
  medallions with a bold symbol in the middle and no text, bright brand colours, readable at 40 px.
  The rim is drawn by CSS so one picture serves bronze, silver and gold.

### Migration (first run after release, per account)

1. Map the old `achievements` ids to new medals (table above), keeping no date (shown as "Earned
   before December 2026").
2. Run every counting medal against saved stats (games played, `myWins`, level, `daily`), and give
   what qualifies. Counters that didn't exist before start at 0.
3. All of this is quiet: no cards, no banners. Set `medalsV1` so it runs once, like `FF.PointsV2`.

### Language

Medal names and how-to lines go through `t()` with English fallbacks, like the rest of the site.

## Left to the builder

- Exact counter names and where each is bumped, as long as the rules above hold.
- Exact layout spacing, animation timing and the medal sound (reuse an existing FF.Audio sound).
- How "Almost there" scores progress (fraction to the next step is fine).
- Which existing toast/dialog helpers to reuse.
- Tests: one per medal that drives the checker with stats/facts and expects the unlock; plus
  migration and the room path.
