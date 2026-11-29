# Bottle Recall — design

2026-11-29

## Intent

A solo, stage-based puzzle for PlayMona. A drawer under the counter holds a row of
PlayMona bottles in a secret order, and the tray holds exactly those bottles — no
spares. The player builds their guess in the solving drawer on top, taps **Check
order**, and every place is marked right or wrong. A wrong one is never told where
it belongs. They work it out, and the moment the whole row is right the bottom
drawer turns round and shows the real order next to theirs.

The arrangement is never shown, previewed or demonstrated before that moment. That
is the whole game.

### Why

PlayMona has plenty of memory, word and picture games and no pure logic game. This
one is quiet, solo, endlessly replayable, needs no reading and no general knowledge,
so it travels across ages and languages better than the quiz games do. The bottle
and drawer artwork already exists.

## Goals

- 100 stages, 3 to 12 slots, every one of them *provably* solvable inside its
  1-star budget by a reference player that reasons the way a careful person does.
- A separate Timed Challenge (30 / 60 / 120 s) with its own records.
- The drawer reveal is the pay-off and has to feel good.
- Native PlayMona: `FF.registerGame`, `FF.GameUI`, design tokens, saved progress
  through `FF.Storage` + `FF.Sync`, offline, works from `file://`.
- Comfortable at 360 px wide and on a phone with one thumb: a finger sliding up or
  down the board scrolls the page (`touch-action: pan-y`, so sideways drags still
  move a bottle), and Check order sticks to the bottom of the screen so a tall
  board never hides it.

## Non-goals

- Multiplayer, rooms, crew, a referee. Solo only, like Mission Trail.
- A hint system of any kind.
- New artwork. Everything comes from the three supplied collages, the drawer
  reference and the cover.

## Anti-goals (things that would make this a failure even if it ran)

- A stage that cannot be reasoned out and is only solvable by brute force.
- A star tier that nobody can reach — in particular the top bands quietly handing
  out zero stars to everyone.
- Any leak of the answer: a flash of the real order, a bottle that locks green
  mid-attempt, a tray that is ordered suspiciously, an `alt` text that gives a
  position away.
- A 12-slot stage where every attempt means dragging twelve bottles again.

## Constraints

From `DEV_GUIDE.md`, all hard:

- Classic scripts, one IIFE per file, everything under `window.FF`.
- ES2017 or older. No `?.`, no `??`, no `flat`, no `replaceAll`.
- No network, no external libraries, no injected `<style>` tags, no hardcoded hex
  colours in JS. CSS goes in `css/games.css`, colours come from `css/tokens.css`.
- Every user-facing string through `FF.t(key, 'English fallback')`. Sentence case,
  no emoji in buttons, no ALL CAPS.
- Deal with `FF.Random` / `api.random`, never `Math.random`.
- New files must be listed in `play.html` and `tools/load-check.js`.

And from the points rebalance merged on 2026-11-27 (`9ece1ce`):

- No single award may exceed 10 points. `FF.Leaderboards.MAX_SCORE` is 1,000.
- `tools/test/points.test.js` pins every game's award constants and needs a Bottle
  Recall block.

## Approaches

Three ways to build the deduction, decided with Brighton before writing this.

**1. Place one bottle at a time; right ones lock, wrong ones bounce back.**
The literal reading of the original brief. Simple and tactile, but it carries no
information to reason from — it is a systematic search of position × bottle. A
player who perfectly remembers every failed try still averages `n(n-1)/4` wrong
placements, which is 33 at twelve bottles against a 1-star cap of 15. Rejected: the
upper half of the stage ladder would be unwinnable and the lower half would be
guesswork rather than thinking.

**2. Check the whole row; one number back ("how many are in the right place").**
The tray holds exactly the bottles used, so the arrangement is a permutation and
the second Mastermind number is redundant (`right-but-misplaced` is always
`n − right`). Purest version of "never reveal", and lovely at 3 to 5 slots. But one
number per attempt is thin: six bottles is 720 orders, eight is 40,320, twelve is
479 million, and a person needs pen and paper past about six. Rejected: the ladder
would have to stop around eight slots and the top half would stop being fun.

**3. Check the whole row; two numbers back, with more bottles in the tray than
slots. — chosen.** Because the tray holds spares, "right bottle, wrong place"
becomes real information instead of arithmetic, and that second number is what
keeps a ten- or twelve-slot board solvable by a person. It is also the shape
anybody who has played Mastermind already knows, so the game teaches itself. The
brief already lists "larger selection pools" as a difficulty lever and already
keeps `bottles` (what is available) separate from the correct sequence in stage
config, so nothing has to be bent to fit.

A twelve-slot board drawn from fourteen bottles is about 44 billion orders, which
looked like it would need the biggest boards split into two separately-counted
rows. Measuring the reference player showed otherwise — a median of 15 checks with
whole-board counts — so the split was dropped before any of it was built.

**4. Exactly the bottles the drawer wants, and each place marked right or wrong.
— built, after playing approach 3.** Brighton played the two-number version and
asked for two changes: show only as many bottles as there are places, and mark
each place under the bottle that sits there. The two follow from each other. With
no spares the arrangement is a permutation, so "right bottle, wrong place" is
always `slots − right` and carries nothing — hence dropping that number. And with
each place marked, the single total is redundant too, so the attempt history went
with it. What is left is the simplest version of the game: put them somewhere, see
which ones stuck, move the rest. It is quicker and far more legible than approach
3, and it needed the star thresholds measuring again from scratch (below).

## The game

### A stage

A stage has `slots` positions in one drawer and a tray holding exactly those
`slots` bottles. The secret is one order of them. Every bottle appears once in the
answer and once in the tray; an answer that simply repeats the order the tray is
shown in is thrown back by the generator, since filling left to right would solve
it without a thought.

### An attempt

1. The player fills every slot. Bottles are dragged from the tray to a slot, or
   tapped to select then tapped to place. A placed bottle can be dragged to another
   slot (the two swap) or tapped to go back to the tray. **Clear row** empties it.
2. **Check Order** lights up only when every slot is full.
3. Every place is marked: a green tick under a bottle in the right place, a red
   cross under one in the wrong place. A cross never hints where that bottle
   belongs. One line above the buttons says the same thing in words — "5 of 8 in
   the right place" — so the marks never rest on colour alone, and each slot's
   own label says "right place" or "wrong place" for screen readers.
4. **A mark belongs to the bottle that earned it.** Move that bottle and the mark
   goes with it, because it no longer says anything true. A tick therefore stays
   put as long as the player leaves that bottle alone.
5. **The rest of the row stays as it was.** The player moves the crossed ones and
   checks again. This is what stops a twelve-slot stage from being a chore.
6. All slots right ends the stage and starts the reveal.

Each failed check is one **mistake**. There is no attempt limit and no way to fail
a stage — past the 1-star threshold it simply scores zero stars.

### Telling the bottles apart

Colour only. Nothing is printed on a bottle, and the near-identical families
(`white/silver`, `blue/sky/teal/mint`, `green/lime/olive`, `pink/magenta`,
`orange/amber`, `red/brown`) stay in the library and are used deliberately in the
later bands — that visual difficulty is wanted.

This does not break the platform's "never rely on colour alone" rule, which is
about correct/wrong feedback: Bottle Recall's feedback is numbers. For screen
readers each bottle still has a plain name (`FF.t('brBottleTeal', 'Teal bottle')`)
on its button, which says nothing about where it belongs. A tap-and-hold on any
bottle, in the tray or on the board, enlarges it in place, which is the
answer to 25 px chips on a 360 px screen.

### The reveal

**The hidden drawer is not drawn while the player is working.** It was a tall grey
slab doing nothing, and on a phone it pushed Check order off the bottom of the
screen. It arrives at the reveal.

Only when the row is exactly right:

1. Input is disabled, the completion sound plays.
2. The solving drawer glides forward and its bottles lift and settle.
3. The hidden drawer slides into place closed, then rotates on its X axis from the
   "?" face to the open face, with its purple glow coming up and the real order
   inside.
4. Both rows sit one above the other so the player can see they match, with a short
   particle burst and the star sound.
5. **Continue** goes to the results screen. The two rows stay up until it is tapped.

With `reduceMotion` or `animations: false`, the rotate becomes a cross-fade and the
particles are skipped. Sound respects `FF.Settings`.

### Results screen

Stage number, stars earned (animated in), mistakes, completion time, the previous
best for that stage, and three buttons: **Play again**, **Next stage**,
**All stages**. No advice about what to do better: the numbers are the feedback. Per-stage rather than one end screen for the visit, following
Mission Trail, which does exactly this.

## The stage ladder

100 stages, in bands. Deterministic — everyone plays the same stage 47 — so stars
mean the same thing for everyone. The tray is the drawer: as many bottles as there
are places.

| Stages | Bottles | Band name | Look-alikes in the tray |
|---|---:|---|---|
| 1–10 | 3 | First orders | none at all |
| 11–20 | 4 | Getting the idea | at most one pair |
| 21–35 | 5 | Finding the pattern | 1 pair and up |
| 36–50 | 6 | Narrowing down | 1 pair and up |
| 51–65 | 7 | Sharp eyes | 2 pairs and up |
| 66–80 | 8 | The long row | 2 pairs and up |
| 81–90 | 10 | Deep drawer | 3 pairs and up |
| 91–100 | 12 | Master cellar | 4 pairs and up |

Within a band, later stages draw from more of the same colour family, so stage 80
asks more of the eye than stage 66 even though the shape is the same. The first
two bands never put two bottles of one family in the same tray: a beginner should
not have to tell white from silver.

A wide board wraps onto two lines on a narrow phone, but that is layout and nothing
in the game knows about it.

Measured medians for the reference player, band by band: 2, 3, 3, 4, 4, 5, 6, 7
checks. Difficulty across the ladder is now carried as much by the size of the
board and the work of rearranging it as by the number of checks.

## Stars

Both a mistake threshold and a time threshold must be met; the player gets the
highest tier where both hold. Every number lives in the stage data, not in code.

The thresholds are measured, not guessed. `tools/gen-bottlerecall.js` plays each
board shape 80 times with a reference player that keeps playing an order still
consistent with every mark it has had, found by local search. That player reasons
harder than a person does — a person keeps the ticks and shuffles the rest — so
three stars is its 60th percentile **plus one check**. Two stars is 1.7 times
that, one star 2.6 times. Every individual stage is then played three times and
thrown back if its median is past its own one-star budget.

What that produced:

| Bottles | 3 stars | 2 stars | 1 star | Expected time |
|---:|---:|---:|---:|---:|
| 3 | 3 | 5 | 8 | 0:55 |
| 4 | 4 | 7 | 10 | 1:15 |
| 5 | 4 | 7 | 10 | 1:25 |
| 6 | 5 | 9 | 13 | 1:40 |
| 7 | 5 | 9 | 13 | 1:50 |
| 8 | 6 | 10 | 16 | 2:05 |
| 10 | 7 | 12 | 18 | 2:30 |
| 12 | 8 | 14 | 21 | 3:00 |

Time: `expectedSeconds = slots × 8 + threeStarMistakes × 10`, rounded up to the
nearest 5. 3 stars needs the time within `expected`, 2 stars within
`1.5 × expected`, 1 star within `2.5 × expected`.

A stage is written down the moment it comes out right, not when the player taps
through the results, so walking away after the reveal never loses the win. A
replay only ever raises the saved stars and lowers the saved best time, following
`js/missiontrail/progress.js` exactly.

## Timed Challenge

A separate mode off the landing screen. The player picks 30, 60 or 120 seconds and
solves as many boards as they can.

- Boards are dealt from `FF.Random`, starting at 3 slots and growing one slot every
  two boards solved, stopping at 7. The tray matches the board, as in Free Play.
- The clock starts when the first board appears, not on the setup screen, and
  nothing can be placed or checked once it hits zero.
- Score per solved board, on the platform's small scale: **5** points at 3–4 slots,
  **7** at 5–6, **8** at 7; **+2** if solved inside the board's par
  (`three-star checks × 6` seconds); **−1** for each mistake beyond the three-star
  budget for that size; never below 1 and never above 10, which is the cap the
  points rebalance set for a single award.
- Results: total score, boards solved, total mistakes, best score for that duration,
  and whether this run beat it.
- Records are per duration, saved with the rest of the progress.

A typical 120-second run lands around 40–80 points, comfortably inside the 1,000
cap.

### Leaderboard and one mode per visit

The landing screen locks the mode for the visit. Timed Challenge at 60 seconds is
the ranked run — the only thing here with one comparable number. Everything else
(Free Play, and the 30 and 120 second runs) sets `api.config.customRules = true`
the way `numberRush.js` and `sortRush.js` do, so one `api.end` always means one
thing.

`leaderboard: true`, and `'bottleRecall'` added to `Leaderboards::GAMES` in
`api/lib/Leaderboards.php` (a test fails until the lists match). When the daily
challenge picks the game (`api.config.daily`), the landing screen is skipped and the
player goes straight into a seeded 60-second run.

Free Play posts nothing to any board — stars are personal progress.

## Saving

Two keys.

`bottleRecall` — the Mission Trail shape, written only when something finishes:

```js
{ v: 1, highest: 12, stages: { '7': { stars, bestMs, mistakes, done, plays } },
  timed: { '30': { best, boards }, '60': {...}, '120': {...} } }
```

with a `merge()` for `FF.Sync` that takes the better of two copies, exactly as
`js/missiontrail/progress.js` does.

`bottleRecallRun` — the live stage, written on every check and cleared when the
stage ends: stage id, the bottles currently in each slot, the marks from the last
check and the elapsed milliseconds. A twelve-slot stage is several minutes of thinking,
so a reload or a backgrounded phone must not throw it away. Timed runs are not
resumed — the clock makes that meaningless; a reload ends the run.

## Assets

Everything comes out of `assets/playmona_assets/bottle-recall/` (git-ignored), cut
and compressed by the existing pipeline. Nothing is drawn by hand.

**17 bottles in play**, one shape, cut from the three collages with
`python tools/cut-art-sheets.py bottleRecall` against a new
`tools/art/bottleRecall.json`. Each collage is one row of six, so `cols: 6,
rows: 1, fit: "trim"`, transparent background, 256 px WebP into
`assets/images/games/bottleRecall/bottles/{id}.webp`.

| Sheet | Bottles |
|---|---|
| `Six PlayMona Bottles in Colorful Row.png` | blue, green, orange, purple, yellow, pink |
| `Six PlayMona Bottles in Colorful Row2.png` | sky, teal, red, black, lime, amber |
| `PlayMona Rainbow Bottle Collection3.png` | white, silver, brown, magenta, mint, olive |

All eighteen are cut, but **magenta is left out of play**: at board size it reads
as pink, so the library deals seventeen.

**The drawers are CSS, not pictures.** `drawers example design.png` is the visual
reference — white-silver body, ridged top, recessed "?" panel, purple rim glow —
but a bitmap cannot stretch from three slots to twelve without looking wrong, so
the two drawers are built from tokens and gradients and the "?" comes from
`FF.Icons.icon('question')`. The reference image is not shipped.

**Cover**: `cover.png` → `assets/images/covers/bottleRecall.webp` (1086 × 1448)
through `python tools/process-game-art.py bottleRecall`, then
`node tools/gen-asset-manifest.js`.

Only the current stage's pool is preloaded, not the whole library.

## Files

| File | What it holds |
|---|---|
| `js/bottlerecall/library.js` | the 18 bottles, their ids, screen-reader names and colour families |
| `js/data/bottleRecallStages.js` | the 100 stage configs, generated |
| `js/bottlerecall/rules.js` | marking a check, star maths, timed points, validating a stage config |
| `js/bottlerecall/progress.js` | both storage keys; `merge()` for `FF.Sync` |
| `js/bottlerecall/board.js` | the two drawers, the tray, drag and tap placement, the ticks and crosses, the animations |
| `js/bottlerecall/screens.js` | landing, stage picker, play, results, timed setup and timed results |
| `js/games/bottleRecall.js` | `FF.registerGame` and the wiring between the above |
| `css/games.css` | a Bottle Recall block, tokens only |
| `tools/art/bottleRecall.json` | the cutting config |
| `tools/gen-bottlerecall.js` | generates, solves and calibrates the 100 stages |
| `tools/test/bottleRecall.test.js` | the checks below |

Plus the registrations: `play.html` script tags, `tools/load-check.js`,
`Leaderboards::GAMES`, and a Bottle Recall block in `tools/test/points.test.js`.

### Stage data shape

```js
FF.data.bottleRecallStages = {
  v: 1,
  stages: [
    {
      id: 1,
      band: 'firstOrders',
      difficulty: 'beginner',
      slots: 3,
      pool: ['olive', 'red', 'silver'],
      answer: ['olive', 'silver', 'red'],
      expectedSeconds: 55,
      stars: { three: 3, two: 5, one: 8 }
    }
    // ...
  ]
};
```

The engine reads nothing but this, so stages can be added or retuned without
touching code — which is also what makes the thresholds configurable rather than
scattered through the engine.

### Game definition

```js
FF.registerGame({
  id: 'bottleRecall',
  name: 'Bottle Recall',
  description: 'Work out the secret order of the bottles in the hidden drawer.',
  category: 'memory',
  players: [1, 1],
  difficulty: 'Normal',
  duration: 5,
  tags: ['logic', 'deduction', 'puzzle'],
  modes: ['solo'],
  defaultMode: 'solo',
  leaderboard: true,
  howToPlay: [ /* five lines */ ],
  start: start
});
```

No `setup: true`, following Mission Trail: the landing screen is the setup.

## What is left to the builder

- Exact drag-and-drop implementation (pointer events, with tap-to-place as the
  equal-footing path, not a fallback).
- The CSS for the drawers and the rotate, within tokens.
- The wording of the five `howToPlay` lines and the `FF.t` keys.
- Exactly how the ticks and crosses sit under a board that wraps onto two lines,
  and how the tap-and-hold enlargement looks.
- How the solver searches for a consistent order, as long as the figures it
  produces are stable across seeds.

## Testing before this is done

`tools/test/bottleRecall.test.js`, for all 100 stages: the answer is a subset of
the pool, every bottle id exists in the library, no bottle repeats within a stage,
`pool.length === slots` with the tray holding exactly the answer's bottles,
thresholds ascending, no two stages sharing both pool and answer, and the
reference player beating a sample of stages inside their own one-star budget.
Plus the Bottle Recall block in `tools/test/points.test.js`.

By hand, in the browser:

1. A 3-slot and a 4-slot stage end to end.
2. A 10-slot and a 12-slot stage end to end, confirming the counts are right and
   the board is actually reasonable to solve.
3. Drag, tap-to-place, slot-to-slot swap, tap-to-return, Clear row, tap-and-hold
   to enlarge; and that a mark disappears when its bottle is moved.
4. Check Order disabled until the row is full; counts correct against a hand-worked
   example.
5. The reveal, and both rows visibly matching.
6. Stars at each tier, including a deliberately slow clean run dropping a tier.
7. Replay never lowering a saved star rating.
8. Stage locking; and a mid-stage reload bringing back the row, its marks and the
   clock.
9. All three timed durations, including placing a bottle as the clock hits zero,
   and a reload during a timed run ending it cleanly.
10. 360 px wide, dark mode, and `reduceMotion` on.
11. `node tools/load-check.js`, `node tools/contrast-check.js`,
    `node tools/test/points.test.js`, the PHP leaderboard list test.

## Calls made after the design review, for Brighton to check

- Timed points moved onto the post-rebalance scale (6/8/10 a board, +2, −1) instead
  of the hundreds the first draft had.
- One mode per visit, `customRules` on everything but a standard 60-second run.
- A second storage key so a mid-stage reload does not lose the player's working-out.
- Per-stage results screen and no `setup: true`, both following Mission Trail.
- The band ceilings above were raised from the first draft and are now ceilings
  rather than the figures themselves; the solver sets each stage's own.
