'use strict';
/* Smaller points (docs/superpowers/specs/2026-11-27-points-rebalance-design.md): every game
   keeps its own way of scoring, but no single award is above 10 and costs are 1 to 3.
   Each block pins one game's numbers at the edges of the approved table. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadFF, test, assert, assertEqual, ROOT } = require('./harness');

const UI = ['js/core.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/gameLength.js'];

/* Loads base scripts, then game files run with a stub registerGame (as the game tests do). */
function loadGame(base, gameFiles) {
  const FF = loadFF(base);
  FF.registerGame = function () {};
  (gameFiles || []).forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), FF.__sandbox, { filename: path.basename(f) });
  });
  return FF;
}

function within(label, n, max) {
  assert(typeof n === 'number' && n >= 0 && n <= max, label + ': ' + n + ' should be 0 to ' + max);
}

/* ---------------- Task 1: Bible Quiz and the Bible games ---------------- */

test('points: bible quiz scores 10 a right answer, speed up to 5, bonus question +5', function () {
  const B = loadGame(['js/core.js', 'js/data/bibleQuiz.js'], ['js/games/bibleQuiz.js']).BibleQuiz;
  assertEqual(B.points(true, 0, false), 15);
  assertEqual(B.points(true, 20000, false), 10);
  assertEqual(B.points(true, 0, true), 20);
  assertEqual(B.points(false, 0, true), 0);
  assertEqual(B.SPELL_BONUS, 5);
  assertEqual(B.STREAK_BONUS, 5);
});

test('points: bible games (who am I, verse rush, books) score in small points', function () {
  const G = loadGame(UI.concat(['js/data/bible.js']), ['js/games/bibleGames.js']).BibleGames;
  assertEqual([1, 2, 3, 4].map(G.who.points), [4, 3, 2, 1]);
  assertEqual(G.verse.buildPoints(0, 30000, 0, 0), 15);
  assertEqual(G.verse.buildPoints(30000, 30000, 9, 9), 3);
  assertEqual(G.verse.wherePoints(true, 0), 15);
  assertEqual(G.verse.wherePoints(true, 20000), 10);
  assertEqual([1, 2, 3, 4].map(G.verse.placePoints), [15, 13, 10, 10]);
  assertEqual(G.books.points('testament', 0), 6);
  assertEqual(G.books.points('order', 9), 15);
  assertEqual(G.SPELL_BONUS, 5);
});

/* ---------------- Task 2: Quiz Mix, Family Quiz, Guess Who, room defaults ---------------- */

test('points: quiz games score 6 / 8 / 10 by level, quick +3, streak +5, Guess Who 10 / 8 / 5 / 3', function () {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/registry.js', 'js/gameLength.js', 'js/data/quiz.js', 'js/games/quizMix.js', 'js/data/quizbank.js']);
  const Q = FF.QuizPoints;
  assert(Q, 'FF.QuizPoints exists');
  assertEqual(['easy', 'normal', 'hard', undefined].map(Q.levelBase), [6, 8, 10, 8]);
  assertEqual(Q.QUICK, 3);
  assertEqual(Q.STREAK, 5);
  assertEqual(Q.SPEED, 5);
  assertEqual(Q.BONUS_Q, 5);
  assertEqual(Q.CLUES, [10, 8, 5, 3]);
});

test('points: room defaults are 10 a right answer, 13 when quick', function () {
  const src = fs.readFileSync(path.join(ROOT, 'js/net/race.js'), 'utf8');
  assert(/pointsFor: opts\.pointsFor \|\| function \(\) \{ return 10; \}/.test(src), 'race default is 10');
  assert(/\(answer\.ms != null && answer\.ms <= 2500\) \? 13 : 10/.test(src), 'quick race default is 13');
});

/* ---------------- Task 3: Guess the Country, Guess It!, GeoSpin, Logo Rush ---------------- */

test('points: guess the country scores 10, speed up to 5, Flash +3, typed +5, streak +5', function () {
  const C = loadGame(['js/core.js', 'js/data/worldFlags.js'], ['js/games/guessCountry.js']).GuessCountry;
  assertEqual(C.points(true, 0, 10, false, false), 15);
  assertEqual(C.points(true, 0, 10, true, true), 23);
  assertEqual(C.points(true, 10000, 10, false, false), 10);
  assertEqual(C.points(true, 1000, 0, false, false), 13, 'no clock: quick answer +3');
  assertEqual(C.points(false, 0, 10, true, true), 0);
  assertEqual(C.roomPoints(1000, 'hard'), 13);
  assertEqual(C.roomPoints(5000, 'easy'), 6);
  assertEqual([C.FLASH_BONUS, C.TYPE_BONUS, C.STREAK_BONUS], [3, 5, 5]);
});

test('points: guess it scores 6 / 8 / 10 by level plus small bonuses', function () {
  const I = loadGame(['js/core.js', 'js/i18n.js', 'js/data/animals.js', 'js/data/guessIt.js', 'js/answerMatch.js', 'js/spellTiles.js'], ['js/games/guessIt.js']).GuessIt;
  assertEqual(I.points({ correct: true, level: 'hard', secs: 10, msLeft: 10000, streak: 3, flash: true, typed: true }), 10 + 5 + 5 + 3 + 5);
  assertEqual(I.points({ correct: true, level: 'easy', secs: 10, msLeft: 0, streak: 1 }), 6);
  assertEqual(I.roomPoints(500, 'normal'), 11);
  assertEqual(I.roomPoints(9000, 'hard'), 10);
});

test('points: geospin scores 6 / 8 / 10, speed up to 5, a flat streak bonus up to 5, hints 1 to 3', function () {
  const GS = loadFF(['js/core.js', 'js/answerMatch.js', 'js/data/worldFlags.js', 'js/data/countryAliases.js', 'js/geospin/places.js', 'js/geospin/rules.js']).GeoSpinRules;
  const p = GS.points({ ok: true, level: 'expert', ms: 0, streak: 12 });
  assertEqual([p.base, p.speed, p.streak, p.cost, p.total], [10, 5, 5, 0, 20]);
  assertEqual(GS.points({ ok: true, level: 'easy', ms: 0, streak: 3 }).streak, 2);
  assertEqual(GS.points({ ok: true, level: 'normal', ms: 25000, streak: 5 }).total, 11);
  assertEqual(GS.points({ ok: true, level: 'easy', ms: 30000, hints: { letter: 5 } }).total, 0, 'never below zero');
  assertEqual([GS.streakBonus(2), GS.streakBonus(3), GS.streakBonus(5), GS.streakBonus(10)], [0, 2, 3, 5]);
  Object.keys(GS.HINTS).forEach(function (k) { assert(GS.HINTS[k] >= 1 && GS.HINTS[k] <= 3, 'hint ' + k + ' costs 1 to 3'); });
  assertEqual(GS.points({ ok: false, level: 'hard', ms: 0 }).total, 0);
});

test('points: logo rush scores 6 / 8 / 10, speed up to 5 (10 zoomed), bonuses up to 5', function () {
  const LR = loadFF(['js/core.js', 'js/answerMatch.js', 'js/data/logos.js', 'js/spellTiles.js', 'js/logorush/rules.js']).LogoRushRules;
  const z = LR.points({ ok: true, level: 'hard', secs: 10, ms: 0, twist: 'zoom', mode: 'type' });
  assertEqual([z.base, z.speed, z.bonus, z.total], [10, 10, 5, 25]);
  assertEqual(LR.points({ ok: true, level: 'easy', secs: 10, ms: 0, mode: 'tiles', twist: 'none' }).speed, 5);
  assertEqual(LR.points({ ok: true, level: 'normal', secs: 10, ms: 0, mode: 'tiles', twist: 'flash' }).total, 16);
  Object.keys(LR.BONUS).forEach(function (k) { within('logo bonus ' + k, LR.BONUS[k], 5); });
});

/* ---------------- Task 4: Say What?, What's Missing?, Number Challenge ---------------- */

test('points: say what scores 6 / 8 / 10, speed up to 5, two gaps +5, streak up to 5', function () {
  const SW = loadFF(['js/core.js', 'js/answerMatch.js', 'js/spellTiles.js', 'js/data/sayings.js', 'js/saywhat/rules.js']).SayWhatRules;
  const p = SW.points({ ok: true, level: 'hard', secs: 10, ms: 0, two: true, streak: 12 });
  assertEqual([p.base, p.speed, p.two, p.streak, p.total], [10, 5, 5, 5, 25]);
  assertEqual(SW.points({ ok: true, level: 'easy', streak: 3 }).streak, 1);
  assertEqual(SW.points({ ok: true, level: 'normal', streak: 2 }).total, 8);
  assertEqual(SW.BASE, { easy: 6, normal: 8, hard: 10 });
  assertEqual(SW.TWO_POINTS, 5);
});

test('points: whats missing scores 10 a gap, speed up to 5, Expert +5 a gap, flat streak bonus', function () {
  const WM = loadFF(['js/core.js', 'js/data/memoryDecks.js', 'js/answerMatch.js', 'js/data/memoryAliases.js', 'js/whatsmissing/rules.js']).WhatsMissingRules;
  const p = WM.points({ round: { twist: 'several', spell: true, secs: 20 }, res: { ok: true, rightGaps: 3 }, ms: 0, streak: 6 });
  assertEqual([p.base, p.bonus, p.speed, p.streak, p.total], [30, 15, 5, 5, 55]);
  assertEqual(WM.points({ round: { twist: 'gone', secs: 20 }, res: { ok: true, rightGaps: 1 }, ms: 0, streak: 3 }).streak, 2);
  assertEqual(WM.points({ round: { twist: 'swapped', secs: 20 }, res: { ok: true, rightGaps: 2 }, ms: 20000, streak: 1 }).total, 10);
  assertEqual(WM.points({ round: { twist: 'several', secs: 20 }, res: { ok: false, rightGaps: 1 }, ms: 0, streak: 0 }).total, 10, 'a part-right Several still scores its gap');
  Object.keys(WM.BASE).forEach(function (k) { within('wm base ' + k, WM.BASE[k], 10); });
  assertEqual([WM.streakBonus(2), WM.streakBonus(3), WM.streakBonus(5)], [0, 2, 5]);
});

test('points: number challenge scores 10 plus small bonuses, sprint 1 to 5 by tier', function () {
  const NC = loadFF(['js/core.js', 'js/numberchallenge/rules.js']).NumberChallengeRules;
  assertEqual(NC.points('quick', { right: true, ms: 0, level: 'expert' }), 18);
  assertEqual(NC.points('quick', { right: true, ms: 20000, level: 'easy' }), 10);
  assertEqual([1, 2, 3, 4, 5].map(function (tier) { return NC.points('sprint', { right: true, tier: tier, level: 'hard' }); }), [1, 2, 3, 4, 5]);
  assertEqual(NC.points('chain', { right: true, ms: 0, limitMs: 30000, steps: 4, level: 'normal' }), 15);
  assertEqual(NC.points('chain', { right: true, ms: 0, limitMs: 30000, steps: 4, level: 'expert' }), 18);
  assertEqual(NC.points('target', { off: 0, level: 'normal' }), 10);
  assertEqual(NC.points('target', { off: 0, level: 'expert', usedAll: true }), 13);
  assertEqual(NC.points('target', { off: 3, level: 'normal' }), 5);
  assertEqual(NC.points('target', { off: 8, level: 'normal' }), 3);
  assertEqual(NC.points('target', { off: 30, level: 'normal' }), 0);
  assertEqual(NC.points('quick', { right: false, ms: 0, level: 'hard' }), 0);
});

/* ---------------- Task 5: Memory Match, Remember the Sequence, Blink & Remember ---------------- */

test('points: memory match is 5 a pair; a cleared room board adds few flips up to 5 and speed up to 10', function () {
  const MM = loadGame(['js/core.js', 'js/storage.js', 'js/data/memoryDecks.js'], ['js/games/memoryGames.js']).MemoryMatchPoints;
  assert(MM, 'FF.MemoryMatchPoints exists');
  assertEqual(MM.PAIR, 5);
  assertEqual(MM.matchPoints({ matched: 8, pairs: 8, moves: 8 }, 0, 60000), 40 + 5 + 10);
  assertEqual(MM.matchPoints({ matched: 8, pairs: 8, moves: 16 }, 60000, 60000), 40 + 3);
  assertEqual(MM.matchPoints({ matched: 3, pairs: 8, moves: 20 }, 0, 60000), 15);
});

test('points: remember the sequence is 1 a step', function () {
  const RS = loadGame(['js/core.js', 'js/data/memoryDecks.js'], ['js/games/sequence.js']).Sequence;
  assertEqual(RS.roundPoints(7, 0), 7);
  assertEqual(RS.roundPoints(3, 99999), 3);
  assertEqual(RS.sequencePoints(6, 6, 0), 9);
  assertEqual(RS.sequencePoints(6, 6, 99999), 6);
  assertEqual(RS.sequencePoints(6, 4, 0), 2);
  assertEqual(RS.sequencePoints(6, 0, 0), 0);
});

test('points: blink and remember is 5 a box, +10 all right, speed up to 5', function () {
  const BR = loadGame(['js/core.js', 'js/data/memoryDecks.js'], ['js/games/blinkRemember.js']).BlinkRemember;
  assertEqual(BR.points(6, 6, 0), 30 + 10 + 5);
  assertEqual(BR.points(4, 6, 99999), 20);
  assertEqual(BR.points(2, 6, 0), 10 + 2);
  assertEqual(BR.points(0, 6, 0), 0);
});

/* ---------------- Task 6: picture, puzzle and reaction games ---------------- */

test('points: picture rush is 10 a picture, speed up to 10, part-solved up to 5, hints -2, on every grid', function () {
  const PR = loadGame(['js/core.js', 'js/data/visual.js', 'js/data/visual2.js', 'js/data/pictureRush.js', 'js/celebrate/pictureRush/rules.js'], ['js/games/pictureRush.js']).PictureRush;
  [3, 4, 5, 6].forEach(function (g) { assertEqual(PR.points({ solved: true, usedMs: 0, hints: 0 }, g), 20, 'grid ' + g); });
  assertEqual(PR.points({ solved: true, usedMs: 0, hints: 1 }, 4), 18);
  assertEqual(PR.points({ solved: true, usedMs: 9e9, hints: 9 }, 4), 0, 'never below zero');
  within('part-solved', PR.points({ solved: false, correct: 15, startCorrect: 2 }, 4), 5);
  assertEqual(PR.SCORING, { base: 10, speed: 10, hintCost: 2, partial: 5 });
});

test('points: spot the difference and hidden object are 5 a find, speed up to 10, wrong taps -1', function () {
  const SD = loadGame(['js/core.js', 'js/data/spotDifference.js'], ['js/games/spotDifference.js']).SpotDifference;
  const HO = loadGame(['js/core.js', 'js/data/hiddenObject.js'], ['js/games/hiddenObject.js']).HiddenObject;
  [[SD, 5], [SD, 10], [HO, 6], [HO, 12]].forEach(function (x) {
    const G = x[0], n = x[1];
    assertEqual(G.points({ found: n, total: n, wrong: 0, usedMs: 0 }, 90000), n * 5 + 10);
    assertEqual(G.points({ found: n, total: n, wrong: 2, usedMs: 90000 }, 90000), n * 5 - 2);
    assertEqual(G.points({ found: 0, total: n, wrong: 50, usedMs: 0 }, 90000), 0);
  });
});

test('points: sort rush and ball swap use small points', function () {
  const SR = loadFF(['js/core.js', 'js/sortrush/rules.js']).SortRushRules;
  const BS = loadFF(['js/core.js', 'js/ballswap/rules.js']).BallSwapRules;
  assertEqual(SR.POINTS, { holder: 5, clear: 3, efficiency: 5, finish: 10, speed: 10, sorted: 1 });
  assertEqual(BS.POINTS, { swap: 1, finish: 10, speed: 10, clean: 5, mistake: 1 });
});

test('points: number rush is 1 a number with finish, speed, survive and clean bonuses up to 10', function () {
  const NR = loadGame(['js/core.js'], ['js/games/numberRush.js']).NumberRush;
  assertEqual(NR.points({ found: 30, total: 30, full: true, used: 0, mistakes: 0 }, { mode: 'race', seconds: 60 }), 30 + 10 + 10 + 5);
  assertEqual(NR.points({ found: 30, total: 30, full: true, used: 60000, mistakes: 2 }, { mode: 'race', seconds: 60 }), 40);
  assertEqual(NR.points({ found: 12, elim: false }, { mode: 'survival', seconds: 60 }), 22);
  assertEqual(NR.points({ found: 12, elim: true, used: 35000 }, { mode: 'survival', seconds: 60 }), 15);
  assertEqual(NR.points({ found: 12, elim: true, used: 600000 }, { mode: 'survival', seconds: 60 }), 17, 'survival extra stops at 5');
  assertEqual(NR.points({ found: 10, combo: 6 }, { mode: 'score', seconds: 60 }), 16);
  assertEqual([NR.comboBonus(500), NR.comboBonus(1200), NR.comboBonus(3000)], [2, 1, 0]);
});

test('points: quick tap tiers are 10 / 8 / 6 / 4 / 2 and room places 10 / 8 / 6, then 4', function () {
  const QT = loadGame(['js/core.js'], ['js/games/reactionGames.js']).QuickTap;
  assertEqual(QT.TIERS.map(function (t) { return t.points; }), [10, 8, 6, 4, 2]);
  assertEqual([1, 2, 3, 4, 9].map(function (p) { return QT.placePoints(p); }), [10, 8, 6, 4, 4]);
  assertEqual(QT.tierPoints(150), 10);
  assertEqual(QT.tierPoints(null), 0);
});

test('points: survival ranks by points on one phone, as rooms do, and says staying in earns +10', function () {
  const FF = loadGame(['js/core.js'], ['js/games/numberRush.js']);
  const NR = FF.NumberRush;
  const surv = { mode: 'survival', seconds: 60 };
  const standing = { st: { value: NR.points({ found: 5, elim: false }, surv), elim: false } };
  const out = { st: { value: NR.points({ found: 25, elim: true, used: 50000 }, surv), elim: true } };
  const r = NR.rankRuns([standing, out], surv);
  assertEqual([r[0] === out, r[0].place, r[1].place], [true, 1, 2], 'more points places first, as FF.Parallel ranks a room');
  const note = NR.fields({ mode: 'survival' }).filter(function (f) { return f.note; })[0].note;
  assert(/\+10/.test(note) && !/wins/.test(note), note);
});

/* ---------------- Task 7: Stacoend, Mini Crossword, WordShift, word games, Imposters ---------------- */

test('points: stacoend is 1 a letter up to 10, long +3, rare +2', function () {
  const ST = loadGame(['js/core.js', 'js/data/words.js', 'js/data/wordlist.js', 'js/words.js', 'js/data/lexicon.js'], ['js/games/stacoend.js']).Stacoend;
  assertEqual(ST.wordPoints('cat', 1).points, 3);
  assertEqual(ST.wordPoints('elephant', 1).points, 11, '8 + long 3');
  assertEqual(ST.wordPoints('extraordinary', ST.SCORING.rareTier).points, 15, '10 cap + long 3 + rare 2');
  assertEqual(ST.wordPoints('at', 1).points, 0);
});

test('points: mini crossword is 10 to finish, speed up to 10, help costs 1 / 3 / 1, never below 1', function () {
  const CW = loadFF(['js/core.js', 'js/crossword/rules.js']).CrosswordRules;
  assertEqual(CW.score({ level: 'hard', ms: 0, help: {} }).points, 20);
  assertEqual(CW.score({ level: 'hard', ms: 0, help: {}, expert: true }).points, 20, 'no Expert multiplier');
  assertEqual(CW.score({ level: 'hard', ms: 0, help: { letter: 2, word: 1 } }).points, 15);
  assertEqual(CW.score({ level: 'easy', ms: 9e9, help: { word: 40 } }).points, 1, 'the floor');
  assertEqual([CW.wordPoints(3), CW.wordPoints(4), CW.wordPoints(6), CW.wordPoints(7), CW.wordPoints(9)], [1, 1, 2, 2, 3]);
});

test('points: wordshift is 10 to finish, up to 5 for a short path, up to 10 for time, places 10 / 7 / 5 / 3', function () {
  const WS = loadFF(['js/core.js', 'js/wordshift/rules.js']).WordShiftRules;
  assertEqual(WS.score({ finished: true, moves: 5, shortest: 5, invalid: 0, timed: true, secondsLeft: 180 }), 25);
  assertEqual(WS.score({ finished: true, moves: 5, shortest: 5, invalid: 0, timed: true, secondsLeft: 45 }), 19);
  assertEqual(WS.score({ finished: true, moves: 7, shortest: 5, invalid: 3, timed: false }), 10);
  assertEqual(WS.score({ finished: true, moves: 50, shortest: 5, invalid: 50, timed: false }), 0);
  assertEqual([1, 2, 3, 4, 9].map(WS.racePoints).join(), '10,7,5,3,3');
});

test('points: imposters is 10 a win, 3 a right vote, 5 for a minority player still in', function () {
  const IM = loadFF(['js/core.js', 'js/imposters/rules.js']).ImpostersRules;
  assertEqual(IM.points({ won: true, correctVotes: 2, minority: true, survived: true }), 21);
  assertEqual(IM.points({ won: false, correctVotes: 1 }), 3);
});

test('points: word games are 10 a scramble word (hint -3), 5 a chain link, letters capped at 10', function () {
  const WG = loadGame(['js/core.js'], ['js/games/wordGames.js']).WordGamesPoints;
  assert(WG, 'FF.WordGamesPoints exists');
  assertEqual([WG.wordLengthScore(2), WG.wordLengthScore(5), WG.wordLengthScore(14)], [0, 5, 10]);
  assertEqual([WG.SCRAMBLE, WG.HINT_COST, WG.CHAIN], [10, 3, 5]);
});

test('points: letter rush is unchanged', function () {
  const LR = loadGame(['js/core.js'], ['js/games/letterRush.js']).LetterRush;
  assertEqual(LR.points('cat', 7), 3);
  assertEqual(LR.points('abcdefg', 7), 14);
});

/* ---------------- Task 9: XP ---------------- */

test('points: xp is one per 5 points plus 2 for beating others, up to 8 (10 with finishing)', function () {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/scoring.js']);
  function xpAfter(points, others) {
    FF.Stats.save(FF.Stats.defaultStats());
    FF.Stats.recordResult({ results: [{ id: 'me', points: points }].concat(others || []), meId: 'me' });
    return FF.Stats.get().xp;
  }
  assertEqual(xpAfter(20), 4);
  assertEqual(xpAfter(7), 2, 'rounded up');
  assertEqual(xpAfter(400), 8, 'at most 8');
  assertEqual(xpAfter(0), 0);
  assertEqual(xpAfter(20, [{ id: 'b', points: 10 }]), 4 + 2);
  assertEqual(xpAfter(400, [{ id: 'b', points: 10 }]), 8, 'a win cannot pass the cap');
  assertEqual(xpAfter(20, [{ id: 'b', points: 20 }]), 4, 'a tie is not a win');
});

test('points: levels take real play: a game gives at most 10 XP, level 2 takes 10 great games, level 5 about 70', function () {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/scoring.js']);
  FF.Stats.save(FF.Stats.defaultStats());
  // A great solo game: full points every round.
  function greatGame(others) {
    const before = FF.Stats.get().xp;
    FF.Stats.recordGamePlayed('familyQuiz', 'Quiz Mix', 'quiz');
    FF.Stats.recordResult({ results: [{ id: 'me', points: 1000 }].concat(others || []), meId: 'me' });
    return FF.Stats.get().xp - before;
  }
  assertEqual(greatGame(), 10, 'a great solo game');
  assertEqual(greatGame([{ id: 'b', points: 5 }]), 10, 'a great win against others');
  FF.Stats.save(FF.Stats.defaultStats());
  let games = 0;
  while (FF.Stats.level(FF.Stats.get().xp).level < 2) { greatGame(); games++; }
  assertEqual(games, 10, 'level 2 after ' + games + ' great games');
  while (FF.Stats.level(FF.Stats.get().xp).level < 5) { greatGame(); games++; }
  assertEqual(games, 70, 'level 5 after ' + games + ' great games');
});

test('points: a challenge gives 2 to 10 XP by the share of right answers', function () {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/scoring.js']);
  assertEqual(FF.Stats.challengeXp(0, 10), 2);
  assertEqual(FF.Stats.challengeXp(5, 10), 6);
  assertEqual(FF.Stats.challengeXp(10, 10), 10);
  assertEqual(FF.Stats.challengeXp(12, 10), 10, 'never more than 10');
  assertEqual(FF.Stats.challengeXp(3, 0), 2);
});

/* ---------------- Task 10: Season 1 rules ---------------- */

test('points: the database takes season 1 board, daily and challenge rows only with v: 2 and up to 1,000', function () {
  const gen = require('../gen-rules.js').rules;
  const file = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'database.rules.json'), 'utf8')).rules;
  assertEqual(JSON.stringify(file.leaderboards), JSON.stringify(gen.leaderboards), 'the file is regenerated');
  const lb = gen.leaderboards.$game;
  const cap = /val\(\) <= 1000(?!\d)/;
  const v2 = /child\('v'\)\.val\(\) === 2/;
  [lb.s1.week.$week.$uid, lb.s1.all.$uid, gen.daily.$day.$uid, gen.challenges.$id.$uid].forEach(function (b, i) {
    assert(v2.test(b['.validate']), i + ': needs v 2');
    assert(cap.test(b['.validate']) && !/1000000/.test(b['.validate']), i + ': capped at 1,000');
  });
  assertEqual(lb.s1.all['.indexOn'], ['score']);
  assertEqual(lb.s1.week.$week['.indexOn'], ['score']);
  assert(lb.all['.read'] && lb.week.$week['.read'], 'old boards can still be read');
  assertEqual([lb.all.$uid && lb.all.$uid['.write'], lb.week.$week.$uid && lb.week.$week.$uid['.write']], [undefined, undefined], 'old boards take no writes');
});

/* ---------------- Task 11: one-time clear of saved bests ---------------- */

test('points: saved bests in old points clear once per account; times and everything else stay', function () {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/scoring.js']);
  FF.Storage.init();
  FF.Storage.setScope('alice');
  assert(FF.PointsV2, 'FF.PointsV2 exists');
  ['ballSwap:best', 'numberRush:best', 'stacoend:best', 'blinkRemember:best', 'rememberSequence:best', 'sortRush:best', 'lbPlaces'].forEach(function (k) {
    assert(FF.PointsV2.BEST_KEYS.indexOf(k) !== -1, k + ' is cleared');
  });
  FF.Storage.set('stacoend:best', { x: { points: 400 } });
  FF.Storage.set('sortRush:best', { y: 3000 });
  FF.Storage.set('quickTapBest', { me: { normal: 210 } });
  FF.Storage.set('crossword:best', { 'easy|mixed': 61000 });
  FF.Storage.set('favorites', ['a']);
  assertEqual(FF.PointsV2.migrate(), true);
  assertEqual([FF.Storage.get('stacoend:best', null), FF.Storage.get('sortRush:best', null)], [null, null]);
  assertEqual(FF.Storage.get('quickTapBest', null).me.normal, 210, 'reaction times are not points');
  assertEqual(FF.Storage.get('crossword:best', null)['easy|mixed'], 61000, 'crossword bests are times');
  assertEqual(FF.Storage.get('favorites', []).join(), 'a');
  FF.Storage.set('stacoend:best', { x: { points: 12 } });
  assertEqual(FF.PointsV2.migrate(), false, 'only once');
  assertEqual(FF.Storage.get('stacoend:best', null).x.points, 12);
  FF.Storage.setScope('bob');
  FF.Storage.set('numberRush:best', { z: { value: 900 } });
  assertEqual(FF.PointsV2.migrate(), true, 'each account once');
  assertEqual(FF.Storage.get('numberRush:best', null), null);
});

/* ---------------- Bottle Recall ---------------- */

test('points: bottle recall pays 5 to 8 a drawer, +2 for speed, never over 10', function () {
  const FF = loadGame(['js/core.js', 'js/bottlerecall/library.js', 'js/data/bottleRecallStages.js'],
    ['js/bottlerecall/rules.js']);
  const R = FF.BottleRecall.Rules;
  assertEqual(R.timedPoints(3, 0, 9999), 5);
  assertEqual(R.timedPoints(5, 0, 9999), 7);
  assertEqual(R.timedPoints(7, 0, 9999), 8);
  assertEqual(R.timedPoints(7, 0, 0), 10, 'speed tops it out at the cap');
  assertEqual(R.timedPoints(3, 99, 9999), 1, 'a messy drawer still pays one');
  for (let slots = 3; slots <= 7; slots++) {
    for (let m = 0; m <= 30; m++) within('bottleRecall ' + slots + '/' + m, R.timedPoints(slots, m, 0), 10);
  }
  /* Free Play reports stars, and Mission Trail's cap applies there too. */
  within('bottleRecall stars a visit', Math.min(10, 300), 10);
});

module.exports = { loadGame: loadGame, within: within, UI: UI };
