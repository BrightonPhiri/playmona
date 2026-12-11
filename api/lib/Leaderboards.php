<?php
declare(strict_types=1);

namespace PlayMona;

/**
 * Leaderboard jobs for cron.php (js/leaderboards.js does the rest):
 * - picks the daily challenge's game for today and tomorrow, ahead of time, so every phone
 *   agrees (dailyMeta/<day>/game); a game is not repeated within REPEAT_DAYS days
 * - writes the 10 most played games of the last 7 days (leaderboards/featured)
 *
 * Both are written with the service account. A device only picks a daily game itself when
 * this has not run, using the same rule.
 */
class Leaderboards
{
    /**
     * Games that can be on leaderboards: solo games except party and creative ones.
     * Must match FF.Leaderboards.eligible in js/leaderboards.js (a test compares them).
     */
    public const GAMES = [
        'bibleQuiz', 'bibleWhoAmI', 'bibleVerseRush', 'bibleBooks',
        'letterRush', 'memoryMatch', 'whatsMissing', 'rememberSequence', 'blinkRemember',
        'numberChallenge', 'numberRush',
        'pictureRush', 'spotDifference', 'hiddenObject', 'sortRush',
        'guessWho', 'familyQuiz',
        'quickTap',
        'guessIt', 'geoSpin', 'logoRush', 'sketchBack', 'sayWhat', 'wordShift',
        'bottleRecall',
        'wordScramble', 'stacoend', 'wordChain', 'miniCrossword',
    ];
    /**
     * Games the daily challenge may pick until the admin portal's Daily switch says otherwise
     * (config/games/<id>/daily): the ones the Content Studio makes videos of.
     * Must match DAILY_DEFAULT in js/gameConfig.js (a test compares them).
     */
    public const DAILY_DEFAULT = ['letterRush', 'geoSpin'];
    public const REPEAT_DAYS = 14;
    public const FEATURED = 10;

    public function __construct(private RealtimeDb $rtdb) {}

    /** Games on leaderboards right now: switched on, and not taken off them in the admin portal. */
    public function activeGames(?array $config = null): array
    {
        $games = is_array($config) ? $config : (array) ($this->rtdb->get('config/games') ?? []);
        return array_values(array_filter(self::GAMES, function ($id) use ($games) {
            $c = is_array($games[$id] ?? null) ? $games[$id] : [];
            return ($c['enabled'] ?? true) !== false && ($c['ranked'] ?? true) !== false;
        }));
    }

    /** Games the daily challenge may pick: active, with the Daily switch on. None on: every active game. */
    public function dailyGames(?array $config = null): array
    {
        $games = is_array($config) ? $config : (array) ($this->rtdb->get('config/games') ?? []);
        $active = $this->activeGames($games);
        $pool = array_values(array_filter($active, function ($id) use ($games) {
            $c = is_array($games[$id] ?? null) ? $games[$id] : [];
            return is_bool($c['daily'] ?? null) ? $c['daily'] : in_array($id, self::DAILY_DEFAULT, true);
        }));
        return $pool ?: $active;
    }

    /** Days back a game may not come again: two weeks, or fewer for a small pool (FF.Leaderboards.repeatDays). */
    public static function repeatDays(int $poolSize): int
    {
        return max(0, min(self::REPEAT_DAYS, $poolSize - 1));
    }

    /** The same pick as FF.Leaderboards.pickDaily: FNV-1a of "daily|<day>" over the sorted games not used lately. */
    public static function pickDaily(string $day, array $ids, array $recent): ?string
    {
        $all = $ids;
        sort($all, SORT_STRING);
        if (!$all) return null;
        $fresh = array_values(array_filter($all, fn ($id) => !in_array($id, $recent, true)));
        $pool = $fresh ?: $all;
        return $pool[self::fnv('daily|' . $day) % count($pool)];
    }

    public static function fnv(string $s): int
    {
        $h = 2166136261;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $h ^= ord($s[$i]);
            $h = ($h * 16777619) & 0xFFFFFFFF;
        }
        return $h;
    }

    /** Games used in the $days days (REPEAT_DAYS by default) before $day. */
    public static function recent(array $meta, string $day, ?int $days = null): array
    {
        $out = [];
        $t = strtotime($day . ' 00:00:00 UTC');
        for ($i = 1; $i <= ($days ?? self::REPEAT_DAYS); $i++) {
            $d = gmdate('Y-m-d', $t - $i * 86400);
            if (!empty($meta[$d]['game'])) $out[] = (string) $meta[$d]['game'];
        }
        return $out;
    }

    /**
     * Picks today's and tomorrow's game when they are missing. Tomorrow's is picked again when
     * its game has left the daily pool (nobody has played it yet; an admin's pick is kept).
     * Returns [day => game] for what it wrote.
     */
    public function scheduleDaily(int $nowMs): array
    {
        $meta = (array) ($this->rtdb->get('dailyMeta') ?? []);
        $ids = $this->dailyGames();
        $wrote = [];
        foreach ([0, 1] as $ahead) {
            $day = gmdate('Y-m-d', intdiv($nowMs, 1000) + $ahead * 86400);
            $saved = is_array($meta[$day] ?? null) ? $meta[$day] : [];
            if (!empty($saved['game'])) {
                $outside = $ahead === 1 && ($saved['by'] ?? '') !== 'admin' && !in_array($saved['game'], $ids, true);
                if (!$outside) continue;
                unset($meta[$day]);
            }
            $game = self::pickDaily($day, $ids, self::recent($meta, $day, self::repeatDays(count($ids))));
            if ($game === null) continue;
            $this->rtdb->set('dailyMeta/' . $day, ['game' => $game, 'by' => 'server', 't' => $nowMs]);
            $meta[$day] = ['game' => $game];
            $wrote[$day] = $game;
        }
        return $wrote;
    }

    /** The most played leaderboard games over the last 7 days (UTC), best first. */
    public function featured(int $nowMs): array
    {
        $ids = $this->activeGames();
        $plays = [];
        for ($i = 0; $i < 7; $i++) {
            $day = gmdate('Y-m-d', intdiv($nowMs, 1000) - $i * 86400);
            foreach ((array) ($this->rtdb->get('stats/days/' . $day . '/games') ?? []) as $id => $n) {
                if (in_array($id, $ids, true) && is_numeric($n)) $plays[$id] = ($plays[$id] ?? 0) + (int) $n;
            }
        }
        arsort($plays);
        return array_slice(array_keys($plays), 0, self::FEATURED);
    }

    /** Writes leaderboards/featured when it changed. Returns the list, or null when unchanged. */
    public function updateFeatured(int $nowMs): ?array
    {
        $list = $this->featured($nowMs);
        if (!$list) return null;
        $old = $this->rtdb->get('leaderboards/featured');
        if (is_array($old) && array_values($old) === $list) return null;
        $this->rtdb->set('leaderboards/featured', $list);
        return $list;
    }
}
