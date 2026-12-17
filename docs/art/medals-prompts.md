# Medals: Codex prompt pack

Pictures for the **50 medals** (docs/superpowers/specs/2026-12-17-medals-design.md): 34 medal faces, because a
bronze/silver/gold medal shares one picture and the app draws its metal rim.

Pictures are made as **6 sheets** (five of 6 medals in a 3 x 2 grid, one of 4 in a 2 x 2 grid). Claude cuts each
sheet into single medals, removes the background, and saves each as a 256 px WebP.

How to use it:

1. Paste **Batch 1** into Codex, opened in the `playmona` folder, and let it finish. Then **Batch 2**.
2. Tell Claude the files are ready. Claude runs `python tools/cut-art-sheets.py medals`, which cuts the sheets and
   makes a contact sheet so you can reject any medal. A short **Redo** prompt is at the end.

Raw files land in `assets/playmona_assets/medals/sheets/`, which git ignores. Medals already work before the
pictures exist: each one shows its icon on its colour until its picture is added.

---

## Batch 1

```
Use the image generation capability to generate 3 picture sheets of medal faces for the PlayMona gaming platform. Players earn these medals for playing games; each picture is shown in a round badge on the medals page and on the end screen.

STYLE (the same for every sheet, so all 34 medals look like one set)

1. Each picture is the round face of a medal: a full circle disc in the colour given, filling the whole circle, with one bold symbol in the middle.
2. Glossy, chunky 3D cartoon style, like premium mobile-game badges: soft rounded shapes, bright cheerful saturated colours, smooth glossy materials, soft studio light from the top left, gentle highlights.
3. NO outer metal rim, ring, border or frame around the disc: the app draws a bronze, silver or gold rim itself. The disc's own colour goes right to its edge.
4. The symbol is big and simple (about 60 percent of the disc) so it reads instantly even when shown 40 pixels wide.
5. No text, letters, numbers, labels, logos, watermarks or captions anywhere (the one exception is the question mark in Quiz Whiz).
6. Friendly and kid-safe. Original designs only: no famous characters, mascots or brands.

LAYOUT (important: Claude cuts each sheet into 6 separate pictures)

1. One landscape image, 1536 x 1024.
2. Exactly 6 medal discs in an even grid of 3 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-1 (Coming back). Save it as assets/playmona_assets/medals/sheets/medals-1.png

1. welcome: green disc: a friendly waving hand with three small sparkles
2. collector: royal blue disc: a chunky game controller
3. onARoll: orange disc: a bold flame rising from a small rolling wheel
4. levelUp: purple disc: a big star with an upward arrow behind it
5. earlyBird: sunny yellow disc: a cheerful little bird in front of a rising sun
6. nightOwl: deep indigo disc: a cute round owl beside a crescent moon and two stars

LAYOUT (important: Claude cuts each sheet into 6 separate pictures)

1. One landscape image, 1536 x 1024.
2. Exactly 6 medal discs in an even grid of 3 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-2 (Skill). Save it as assets/playmona_assets/medals/sheets/medals-2.png

1. winner: amber disc: a shiny trophy cup
2. hotStreak: red disc: a fiery comet streaking diagonally
3. fastest: yellow disc: a lightning bolt across a small stopwatch
4. perfect: emerald disc: a round target with an arrow in the bullseye
5. wordMaster: violet disc: a quill pen writing a curly ribbon of ink
6. brainBox: blue disc: a cute pink brain with a glowing lightbulb above it

LAYOUT (important: Claude cuts each sheet into 6 separate pictures)

1. One landscape image, 1536 x 1024.
2. Exactly 6 medal discs in an even grid of 3 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-3 (Skill and exploring). Save it as assets/playmona_assets/medals/sheets/medals-3.png

1. topTen: cyan disc: a three-step winners podium
2. numberOne: gold disc: a first-place rosette ribbon with a star in the middle
3. curious: teal disc: a big magnifying glass with a sparkle in the lens
4. kind_words: violet disc: a wizard hat with a quill tucked in the band
5. kind_quiz: blue disc: a big question mark (the only symbol allowed) above a lightbulb
6. kind_memory: orange disc: two matching cards flipping over, one face up showing a heart
```

## Batch 2

```
Use the image generation capability to generate 3 picture sheets of medal faces for the PlayMona gaming platform. Players earn these medals for playing games; each picture is shown in a round badge on the medals page and on the end screen.

STYLE (the same for every sheet, so all 34 medals look like one set)

1. Each picture is the round face of a medal: a full circle disc in the colour given, filling the whole circle, with one bold symbol in the middle.
2. Glossy, chunky 3D cartoon style, like premium mobile-game badges: soft rounded shapes, bright cheerful saturated colours, smooth glossy materials, soft studio light from the top left, gentle highlights.
3. NO outer metal rim, ring, border or frame around the disc: the app draws a bronze, silver or gold rim itself. The disc's own colour goes right to its edge.
4. The symbol is big and simple (about 60 percent of the disc) so it reads instantly even when shown 40 pixels wide.
5. No text, letters, numbers, labels, logos, watermarks or captions anywhere (the one exception is the question mark in Quiz Whiz).
6. Friendly and kid-safe. Original designs only: no famous characters, mascots or brands.

LAYOUT (important: Claude cuts each sheet into 6 separate pictures)

1. One landscape image, 1536 x 1024.
2. Exactly 6 medal discs in an even grid of 3 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-4 (Exploring). Save it as assets/playmona_assets/medals/sheets/medals-4.png

1. kind_numbers: cyan disc: a colourful abacus
2. kind_reaction: red disc: a pointing finger tapping a button, with motion lines
3. kind_visual: green disc: a pair of binoculars
4. kind_bible: purple disc: an open book with a soft glow and a small white dove above it
5. kind_world: teal disc: a globe with a paper plane circling it
6. kind_party: yellow disc: a party popper bursting with confetti

LAYOUT (important: Claude cuts each sheet into 6 separate pictures)

1. One landscape image, 1536 x 1024.
2. Exactly 6 medal discs in an even grid of 3 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-5 (Exploring and playing with others). Save it as assets/playmona_assets/medals/sheets/medals-5.png

1. kind_creative: pink disc: a paint palette with a brush
2. rooms: blue disc: three friendly round game pieces side by side
3. host: purple disc: a small house with its front door open
4. liveWinner: hot pink disc: a globe with signal waves and a small lightning bolt
5. challenger: orange disc: a pennant flag planted on a little hill
6. goldenTicket: golden disc: a golden ticket with a star on it

LAYOUT (important: Claude cuts each sheet into 4 separate pictures)

1. One square image, 1024 x 1024.
2. Exactly 4 medal discs in an even grid of 2 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc sits in the centre of its own grid cell and fills about 80 percent of the cell.
4. Leave a clear empty gap of at least 40 pixels between discs and between discs and the image edge. Nothing touches or overlaps.
5. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.
6. Discs must not be pure white at their outer edge, so the background can be removed cleanly.

SHEET medals-6 (Playing with others). Save it as assets/playmona_assets/medals/sheets/medals-6.png

1. challengeBeaten: green disc: a rocket bursting through a paper target
2. daily: sky blue disc: a calendar page with a smiling sun on it
3. champion: amber disc: a royal crown on a red cushion
4. partyTime: pink disc: a bunch of three balloons beside a small cake
```

## Redo

```
Use the image generation capability to redo these medal faces for PlayMona, in the same style as the sheet they came from (a round glossy 3D cartoon medal face in the given colour, one bold symbol, no outer rim, no text, plain white or transparent background). Make one sheet with the medals below in a grid, numbered order, at least 40 pixels apart, and save it as assets/playmona_assets/medals/sheets/redo-1.png

1. <id>: <what was wrong, and the description from its sheet>
```

## Redo sheet 6 (2026-12-17: the first one came back sliced by see-through stripes, with every disc cut off at the right and bottom)

```
Use the image generation capability to generate 1 picture sheet of medal faces for the PlayMona gaming platform, matching the set already made: a round glossy 3D cartoon medal face, a full circle disc in the colour given, one bold symbol about 60 percent of the disc, soft light from the top left, NO outer rim or ring, no text, friendly and kid-safe, original designs only.

LAYOUT (important: Claude cuts the sheet into 4 separate pictures)

1. One square image, 1024 x 1024.
2. Exactly 4 medal discs in an even grid of 2 columns and 2 rows, in the numbered order (row 1 left to right, then row 2).
3. Each disc is a COMPLETE circle, about 400 pixels across, centred in its 512 x 512 quarter. No part of any disc or symbol is cut off by the image edge.
4. Leave at least 50 pixels of empty background between discs and between every disc and the image edge.
5. Do not draw any lines, stripes, gaps, dividers or grid marks across the image or through the discs. Each disc is one whole unbroken picture.
6. Background: fully transparent if the image tool supports it. Otherwise a perfectly flat, plain pure white (#FFFFFF) background with no gradient, texture, vignette or shadow.

SHEET medals-6 (Playing with others). Save it as assets/playmona_assets/medals/sheets/medals-6.png, replacing the old one.

1. challengeBeaten: green disc: a rocket bursting through a paper target
2. daily: sky blue disc: a calendar page with a smiling sun on it
3. champion: amber disc: a royal crown on a red cushion
4. partyTime: pink disc: a bunch of three balloons beside a small cake
```
