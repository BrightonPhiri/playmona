<?php
/* Leaderboard cron jobs (api/lib/Leaderboards.php). Loaded by test.php (uses its harness). */
declare(strict_types=1);

use PlayMona\Leaderboards;

test('leaderboards: the daily game is picked ahead for today and tomorrow, once', function () {
    $db = new MemoryRtdb();
    $lb = new Leaderboards($db);
    $now = strtotime('2026-11-03 09:00:00 UTC') * 1000;
    $wrote = $lb->scheduleDaily($now);
    eq(['2026-11-03', '2026-11-04'], array_keys($wrote));
    eq('server', $db->get('dailyMeta/2026-11-03')['by']);
    eq(true, in_array($wrote['2026-11-03'], Leaderboards::GAMES, true));
    eq(true, $wrote['2026-11-03'] !== $wrote['2026-11-04'], 'tomorrow avoids today');
});

test('leaderboards: a day already picked (by a player or an admin) is left alone', function () {
    $db = new MemoryRtdb();
    $db->data['dailyMeta'] = ['2026-11-03' => ['game' => 'quickTap', 'by' => 'admin'], '2026-11-04' => ['game' => 'geoSpin', 'by' => 'device']];
    eq([], (new Leaderboards($db))->scheduleDaily(strtotime('2026-11-03 09:00:00 UTC') * 1000));
});

test('leaderboards: the daily pool is the Studio games until the admin Daily switch says otherwise', function () {
    $db = new MemoryRtdb();
    $lb = new Leaderboards($db);
    $pool = $lb->dailyGames();
    sort($pool);
    eq(['geoSpin', 'letterRush'], $pool);
    $db->data['config/games'] = ['letterRush' => ['daily' => false], 'guessIt' => ['daily' => true]];
    $pool = $lb->dailyGames();
    sort($pool);
    eq(['geoSpin', 'guessIt'], $pool, 'switched on and off in the admin portal');
    $db->data['config/games'] = ['letterRush' => ['daily' => false], 'geoSpin' => ['enabled' => false]];
    eq(count($lb->activeGames()), count($lb->dailyGames()), 'nothing on: every active game');
});

test('leaderboards: with two games the daily alternates, never twice in a row', function () {
    $db = new MemoryRtdb();
    $db->data['dailyMeta'] = [];   // so days nest under dailyMeta, as in Firebase
    $lb = new Leaderboards($db);
    $t = strtotime('2026-12-12 01:00:00 UTC');
    $prev = null;
    for ($i = 0; $i < 10; $i++) {
        $lb->scheduleDaily(($t + $i * 86400) * 1000);
        $g = $db->get('dailyMeta/' . gmdate('Y-m-d', $t + $i * 86400))['game'];
        eq(true, in_array($g, ['letterRush', 'geoSpin'], true), $g);
        eq(true, $g !== $prev, 'day ' . $i . ' repeats ' . $g);
        $prev = $g;
    }
    eq(13, Leaderboards::repeatDays(14));
    eq(14, Leaderboards::repeatDays(30));
    eq(0, Leaderboards::repeatDays(1));
});

test('leaderboards: tomorrow is picked again when its game left the pool; today and admin picks stay', function () {
    $db = new MemoryRtdb();
    $db->data['dailyMeta'] = ['2026-12-11' => ['game' => 'quickTap', 'by' => 'server'], '2026-12-12' => ['game' => 'guessIt', 'by' => 'server']];
    $wrote = (new Leaderboards($db))->scheduleDaily(strtotime('2026-12-11 09:00:00 UTC') * 1000);
    eq(['2026-12-12'], array_keys($wrote));
    eq(true, in_array($wrote['2026-12-12'], ['letterRush', 'geoSpin'], true));
    eq('quickTap', $db->get('dailyMeta/2026-12-11')['game'], 'today is never changed');
    $db->data['dailyMeta'] = ['2026-12-11' => ['game' => 'quickTap', 'by' => 'server'], '2026-12-12' => ['game' => 'guessIt', 'by' => 'admin']];
    eq([], (new Leaderboards($db))->scheduleDaily(strtotime('2026-12-11 09:00:00 UTC') * 1000), 'an admin pick is kept');
});

test('leaderboards: switched-off games and games off the leaderboards are never picked', function () {
    $db = new MemoryRtdb();
    $off = [];
    foreach (Leaderboards::GAMES as $i => $id) if ($id !== 'guessIt' && $id !== 'quickTap') $off[$id] = $i % 2 ? ['enabled' => false] : ['ranked' => false];
    $db->data['config/games'] = $off;
    $lb = new Leaderboards($db);
    $active = $lb->activeGames();
    sort($active);
    eq(['guessIt', 'quickTap'], $active);
    $wrote = array_values($lb->scheduleDaily(strtotime('2026-11-03 09:00:00 UTC') * 1000));
    sort($wrote);
    eq(['guessIt', 'quickTap'], $wrote, 'two days, the only two games, no repeat');
});

test('leaderboards: party and creative games are not on the server list', function () {
    foreach (['charades', 'imposters', 'wordFlow', 'ballSwap'] as $id) {
        eq(false, in_array($id, Leaderboards::GAMES, true), $id);
    }
});

test('leaderboards: featured is the 10 most played leaderboard games of the last 7 days', function () {
    $db = new MemoryRtdb();
    $now = strtotime('2026-11-03 09:00:00 UTC') * 1000;
    $db->data['stats/days/2026-11-03/games'] = ['quickTap' => 50, 'charades' => 999, 'guessIt' => 10];
    $db->data['stats/days/2026-10-30/games'] = ['guessIt' => 45, 'familyQuiz' => 30];
    $db->data['stats/days/2026-10-20/games'] = ['letterRush' => 500];   // older than a week
    $lb = new Leaderboards($db);
    eq(['guessIt', 'quickTap', 'familyQuiz'], $lb->featured($now));
    eq(['guessIt', 'quickTap', 'familyQuiz'], $lb->updateFeatured($now));
    eq(null, $lb->updateFeatured($now), 'unchanged: no write');
});
