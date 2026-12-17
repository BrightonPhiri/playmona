# No big screen mode (PlayMona Celebrations)

Status: design, awaiting Brighton's approval. Date: 2026-11-21. Build after Vicky's event (Sat 22 Nov 2026).

## Why

Many celebrations have no TV, projector or big screen. Today the TV page (`/c/<slug>/tv`) is where the room shares its big moments: the champions with confetti, a Wall of Love message read out, the leaderboard, the QR code for latecomers. Without it, those moments only happen if the MC shouts them. The phones already run the games, so they can also carry the shared moments.

Success: at an event with no screen, the MC presses one button and every guest's phone shows the champions at the same instant, confetti and all; guests can look at "the TV" in their pocket whenever they like; a latecomer can join by scanning a friend's phone; the MC always knows what to say next.

## Goals

1. **Takeovers.** When the MC picks Scores, Champions or a single Wall message, every joined phone opens that screen full screen at the same moment. A tap goes back.
2. **Watch tab.** Guests can see what the TV would show, laid out for a phone, any time.
3. **Let someone join.** Any joined guest can show the QR code, join code and short link full screen.
4. **MC lines.** The MC panel suggests what to say at each moment.
5. **A setting.** The organiser's "No big screen" setting makes all of this the default and hides the TV link.

## Non-goals

- The finished Word by Word message as a shareable image (Brighton left it out of v1).
- Phones running the TV's automatic slideshow as a takeover. The slideshow lives only in Watch.
- Changing the games themselves. Picture Rush and Word by Word already open on every phone when a game starts and already show the reveal, the other teams and the result with confetti.
- Sound or vibration on takeovers (music is off by default on PlayMona; this can come later).

## Anti-goals (a failure even if it works)

- A takeover that loses what a guest was doing: a half-typed Wall message, a game in progress, a team pick.
- A second Firebase connection per phone. The event stays on the free Spark plan (100 connections at once; about 20 devices expected).
- The TV getting worse. The real TV must look and behave exactly as today.
- Takeovers that keep changing by themselves, so that the phone feels hijacked.
- A Wall message that waits for approval reaching any phone through this path.

## Constraints

- Vanilla JS classic scripts, ES2017 or older; PHP API; MariaDB is the source of truth; RTDB `celebrations/<cid>/live` is readable by any signed-in user and is written by the server.
- Joined phones already hold one live connection (`js/celebrate/event.js` `goLive` -> `FF.CelebrateLive`, watching `live/run` and `live/scores`). Everything new must ride on it.
- Text goes through `FF.t(key, fallback, vars)`; new keys use the `cel` prefix.
- Push to main deploys. Database changes come from the 10-minute cron migrations (never add ssh steps to deploy.yml).

## Decided with Brighton

- **Every phone together** at big moments (over "guests choose" or "the MC carries it").
- **The MC panel always has the switch; the setting only sets the default** (over "only with the setting"). An event that has a TV can still push the champions to phones.
- **First version extras:** Let someone join, MC lines, Watch tab. Not the shareable image.
- **Watch shows the TV, on your phone** (over a fixed live page).
- **Takeover screens:** Scores, Champions, a single Wall message. Welcome, Wall, Game and Automatic do not take over. (Brighton approved the playback.)
- **Approach A: one TV view, fed two ways** (see Approaches).
- **The organiser runs the evening from the MC link**, over a second set of controls on the Games tab.

## My calls (Brighton to check)

- Phones never run the slideshow as a takeover; a takeover never loses a half-typed Wall message.
- Which screens push (Scores, Champions, a single message), the 2-minute window, and once per phone.
- A finished game's results do not block a takeover; a push during play waits for the game to end.
- Watch lives in Home/Watch tabs plus a Watch button in the game header.
- No "next game" line; the game is named when it starts.
- All the ways a message leaves the Wall clear it from the screen (fixes the TV too).

## Approaches

**A. One TV view, fed two ways (picked).** `tv.js` learns to draw into any box with its data handed in. The real TV keeps its private link, `/screen` and its own connection. A phone feeds it from the connection it already has plus a new guest API call. Watch is that view in full; a takeover is the same view held on the pushed screen, with no slideshow and a Back button. A phone variant in CSS lays it out portrait. One look everywhere, least new code; the TV file gets reworked and needs a careful retest on a real TV.

**B. Phone-made moments (not picked).** New phone-designed screens for Scores, Champions and a message; Watch still borrows the TV view. More app-like, but two versions of the same screens to keep matching.

**Dropped: Watch as the TV page in a frame.** A second live connection per phone (Spark limit) and the TV's secret link on guests' phones.

## The design

### 1. The setting

- `Celebrations::SETTINGS` gains `'noBigScreen' => false` ("No big screen: the room uses phones instead of a TV").
- Organiser's settings form (`js/celebrate/organiser.js`, next to the other switches) gets the switch, with a description: "Big moments open on every guest's phone at once. Use this when there is no TV or projector."
- When on, the Games tab's "On the day" block (`js/celebrate/games.js`) hides the TV link card and the TV QR switch, and keeps the MC link card.
- **The organiser runs the evening from the MC link** (Brighton's call, over a second set of controls on the Games tab). Most events have no separate MC (`hasMc` is off by default), so the "On the day" block gets a clear **Run the evening from here** button that opens the MC link on this device, with the line "Send moments to every phone and see what to say. Open it on your phone." The Games tab gets no screen picker, no phone switch and no "Say this" card.

### 2. What everyone sees: the display gains `phones`

- `CelebrationStage::DEFAULT_DISPLAY` gains `'phones' => null`. The stored value stays `null` until the MC explicitly sends `phones`; **every other save (the organiser's TV QR switch, the MC's `layout: 'auto'` when a game starts, any layout pick) must keep the stored `null`**, never write the resolved value back. Only when reading (what `display()` returns and what goes to `live/display`) is `null` resolved to the event's `noBigScreen` setting. So an event follows its setting, including a setting changed later, until the MC flips the switch. (Builder check found that `saveDisplay` writes the whole resolved object today; this must change.)
- `POST /c/<cid>/mc/display` accepts `phones: bool`, saved like `showQr`, audited as today. Changing the `noBigScreen` setting also rewrites `live/display` so phones see the new resolved value.
- Every save already stamps `at = nowMs()` and writes `live/display`. That stamp is the push: a phone treats a display whose `phones` is true, whose screen is pushable, and whose `at` it has not seen as a new takeover.
- **Pushable screens:** `layout === 'scores'`, `layout === 'winner'`, or a `messageId` (a single Wall message). Anything else never takes over (it also does not close a takeover that is open; the guest closes it).
- Turning `phones` on does not push the current screen by itself. Only a pick made while it is on pushes. (Builder: the `at` of the toggle save must not count as a push; compare the pushable fields, or send a `pushAt` only when the layout or message changes. Builder's choice.)

### 3. MC panel changes (`js/celebrate/mc.js`)

- The "What the TV shows" box gains a switch **Show on every phone**, bound to `display.phones`.
- With `noBigScreen` on, the box is titled "What everyone sees", and the TV's QR switch is hidden.
- When the switch is on, the pushable screen buttons carry a small phone icon so the MC knows those go to phones.
- After a push, a toast: "Sent to every phone".

### 4. The phone: takeovers (`js/celebrate/event.js`)

- Phones watch `live/display` on the existing connection: `FF.CelebrateLive.start` gains an `onDisplay` callback (and Watch needs `run`, which members can already read).
- A new takeover is shown when all hold:
  - the display is pushable, `phones` is true, and its `at` is newer than the last one this phone showed (kept in localStorage per event, so a reload does not show it again);
  - `at` is within the last 2 minutes by server time (a phone that joins or reopens late still catches a fresh moment, never an old one);
  - no game is **being played** on this phone. A game that has ended but whose results are still up (event.js keeps them until the guest taps back) does **not** block: the takeover shows over the results, because that is exactly when the MC announces the champions. A push that arrives while a game is in play is held, and shown when that game ends or closes, if it is still within the 2 minutes. If a game starts while a takeover is up, the takeover closes and the game shows. (My call, from the builder check.)
- The takeover is a full-screen layer over the event page. **The layer lives outside `#main`** (a host appended to `body`), because event.js `paint()` clears and rebuilds `main` on every `live/scores` change, on the 20 s `/me` refresh and after a team pick, and `openGame` clears it too. The page underneath keeps working as today; Wall drafts already survive rebuilds through wall.js's localStorage draft.
- Before a **single-message** takeover shows, the phone fetches `/stage` and shows it only if the message is still in the approved list (so a message sent back to waiting never reaches a phone). It shows the TV view pinned to that screen (Scores, Champions or the message), with a **Back to the party** button at the bottom and Escape or tap-on-button to close. Champions fire `FF.Confetti` once per push, the same as the TV's `cheer`.
- If the MC pushes again while one is open, the new one replaces it.
- Accessibility: the layer is a dialog (`role="dialog"`, labelled by its heading), focus moves to it and returns on close; reduced motion skips the animations as the TV does.

### 5. The phone: Watch tab

- The event page gets two tabs once the guest has joined: **Home** (today's page) and **Watch**. The choice is remembered per event in localStorage. The tab bar and the Watch view sit outside `#main` (or `paint()` is taught to leave them alone), for the same rebuild reason as the takeover layer; Home is `#main` shown, Watch is `#main` hidden and the Watch view shown. A game opening switches back to Home.
- Watch mounts the TV view in `auto` behaviour, following `live/display` exactly as the TV does: the game with every team's board while one runs, the final results for a minute, then welcome, scores and the Wall in turn; the MC's picks show here too.
- The game screen (both players) gets a small **Watch** button in its header that opens the same view as a layer, closed with Back. The player stays mounted underneath.
- On Watch the corner QR is never shown (the guest has joined; Let someone join covers latecomers). On the welcome screen the big QR shows only if `showQr` is on, as on the TV.
- Picture Rush's panels already never show the picture during play, so Watch cannot be used to copy.

### 6. One TV view (`js/celebrate/tv.js` rework)

- Split `start(main, slug)` into:
  - `mount(box, source, opts)`: everything that draws (the screens, rotation, clock, `cheer`), drawing into `box`. `opts.pin` holds it on one screen (takeovers); `opts.phone` adds the phone class and drops the QR corner, full-screen button, mouse idle and wake lock.
  - the TV page: opens with the key as today and calls `mount` with a TV source.
- A **source** provides: the first data (event, join, display, scores, messages, active, last), a way to refresh it, and watches on `live/display`, `live/scores`, `live/run` and `run`, plus `serverNow()`. The TV source is today's code (`/screen` + `S().connect`). The guest source uses the phone's existing transport and the new guest endpoint.
- `tv.js` keeps its file and `FF.CelebrateTV.start`; it adds `FF.CelebrateTV.mount`.
- Phone layout: a `.tv--phone` modifier in `css/celebrate.css` (portrait, smaller type scale, single column panels and rows, safe-area padding). The TV's own CSS must not change.

### 7. Guest data: `GET /c/<cid>/stage`

- For joined guests only (member check as `CelebrationWall::forGuest`; removed guests get 403).
- Returns what `/screen` returns, for a phone: `event` (public view), `join` (`code`, `private`), `display`, `scores`, `active`, `last`, `messages` (approved only, the same `forStage(..., false)` list).
- It does not call `allowViewer` (members already read `run`).
- Polled by the guest source on the same 30 s rhythm as the TV, only while Watch or a takeover is open, and on a `live/scores` change.

### 8. Let someone join

- On Home, for every joined guest: a **Let someone join** button (in the "You are all set" card).
- It opens a full-screen layer with the QR code (`C().qrSvg`, the same join URL as the TV via `S().joinUrl`), the short link and the join code, plus "Scan with your phone's camera". It asks for a wake lock while open and has a Close button.
- For a private event the QR carries the code, as on the TV and the invitation. The join details come from `/stage` (or from `/me` if the builder prefers to add `join` there).

### 9. MC lines ("Say this")

- A card at the top of the **MC panel only** (the organiser uses the MC link, see section 1), with one line of text to read aloud. Built on the client in mc.js from `GET /mc` (event, join, display, scores, active, last) plus the run view. The run view is read inside the live panel today, so `FF.CelebrateLivePanel.create` exposes it (for example a `view()` getter or an `onView` callback) for mc.js to use. The organiser's Games tab live panel gets no card.
- Lines (fallback English, all through `FF.t`). There is no "next game" line: nothing marks which game comes next (the MC may start any game in the list), so the game is named when it starts.
  - no game played yet (`last` empty) and none running: "Welcome to {title}! Join on your phone: scan a friend's code or go to {url} and type {code}."
  - between games (a game has been played, none running, its result moment over): "Next game coming up! While you wait, leave a message for {celebrant} on the Wall."
  - starting: "Phones out! {name}: {instructions}" (instructions left out when empty)
  - Picture Rush reveal: "Look at your phones and remember the picture!"
  - Picture Rush round end: "{team} were fastest this round!" (or "Nobody finished that one!")
  - Word by Word playing: "{team}, it's your turn to add a word."
  - Word by Word reveal: "Here's your message! Look at your phones."
  - game ended: "{team} win {name}!" (a tie: "{a} and {b} share it!")
  - champions on screen: "And the champions are… {team}, with {n} points!"
  - a single message on screen: "A message for {celebrant} from {from}: {body}"
  - scores on screen: "Here's the leaderboard. {team} lead with {n} points."
- With `phones` on, a line that matches a takeover starts "Look at your phones!".
- The card never sends anything; it is read-only text.

## Edge cases

- **Guest typing a Wall message:** the takeover layers over the page; the form and its text stay. No code path re-renders the page because of a takeover.
- **Guest on another app / phone locked:** when they come back within 2 minutes they see the moment; later, they don't.
- **Many pushes quickly:** each replaces the last; only the newest shows.
- **Message taken off the Wall while shown:** today only the MC panel's reject (`CelebrationStage::moderate`) clears `messageId`. Every path that takes a message off the approved list must clear it too: the organiser's Wall tab reject, back-to-waiting and delete (`CelebrationWall::moderateAs`), a guest removing their own message (`CelebrationWall::remove`) and the auto-hide after reports (`CelebrationWall::report`). This also fixes the same gap on the real TV. Phones also check the approved list before showing (section 4) and close an open message takeover when `messageId` clears.
- **Guest removed:** `/stage` returns 403; the page already handles removal on `/me`.
- **No teams / no points:** the TV's empty states ("No winners yet") show; the MC line says so too.
- **Event with a TV and phones on:** both show the moment; the TV is unchanged.

## Testing

- Unit-test the push rule (pushable, newer `at`, within 2 minutes, held during play, shown over ended results) and the MC line picker as small pure functions, with the repo's node tests.
- PHP: `/stage` for a member, a non-member and a removed guest; `phones` stays stored `null` through QR and layout saves and follows a later `noBigScreen` change; explicit `phones` saved and audited; each way a message leaves the Wall clears `messageId`.
- Two-tab local test (launch configs `playmona-celebrations-9511` / `-api-9512`, devRooms): MC tab pushes Champions, guest tab with a half-typed Wall message shows it with confetti, Back restores the draft; Watch follows the MC; Let someone join shows a scannable QR.
- Real TV retest of `/tv` after the `tv.js` rework (all layouts, both games, many teams).
- Phone width and dark look check for the new layers and the `.tv--phone` view.

## Left to the builder

- Exact markup and class names for the layers and tabs, and the `.tv--phone` type scale.
- Whether the push is detected from `at` plus the pushable fields or from a separate `pushAt` field.
- Whether `join` comes from `/stage` only or also from `/me`.
- How to split `tv.js` internally, as long as the TV behaves exactly as today.
- Word wording of new strings, keeping PlayMona's plain voice.
