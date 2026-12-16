<?php
declare(strict_types=1);

namespace PlayMona;

/**
 * Which payment providers a player may use. Zimbabwe pays with Linkwa (local mobile money);
 * everyone else gets Nardopay first and may pick Linkwa. Admins may pick either anywhere, so
 * Nardopay can be tested from Zimbabwe. The country is Cloudflare's CF-IPCountry.
 */
class PayRouting
{
    public const PROVIDERS = ['linkwa', 'nardopay'];
    private const SETTING = 'payment_providers';
    /** Nardopay stays off for players until an admin has tested it with a real payment. */
    private const DEFAULTS = ['linkwa' => true, 'nardopay' => false];

    /**
     * $enabled: the admin switches. $configured: whether the server has settings for each.
     * Returns ['country' => 'KE'|null, 'options' => [...], 'default' => first option or null].
     */
    public static function options(?string $country, bool $isAdmin, array $enabled, array $configured): array
    {
        $country = strtoupper(trim((string) $country));
        // XX = unknown, T1 = Tor (Cloudflare's own codes).
        $country = preg_match('/^[A-Z]{2}$/', $country) && !in_array($country, ['XX', 'T1'], true) ? $country : null;
        $order = $country === 'ZW' ? ['linkwa', 'nardopay'] : ['nardopay', 'linkwa'];
        $options = [];
        foreach ($order as $p) {
            if (empty($configured[$p])) continue;
            if ($isAdmin || (!empty($enabled[$p]) && ($p === 'linkwa' || $country !== 'ZW'))) $options[] = $p;
        }
        return ['country' => $country, 'options' => $options, 'default' => $options[0] ?? null];
    }

    public static function loadSwitches(Db $db): array
    {
        try {
            $row = $db->one('SELECT value FROM settings WHERE name = ?', [self::SETTING]);
        } catch (\Throwable $e) {
            return self::DEFAULTS;
        }
        $saved = $row ? json_decode((string) $row['value'], true) : null;
        $out = self::DEFAULTS;
        foreach (self::PROVIDERS as $p) {
            if (is_array($saved) && array_key_exists($p, $saved)) $out[$p] = (bool) $saved[$p];
        }
        return $out;
    }

    /** Saves the switches named in $change (unknown names are ignored) and returns them all. */
    public static function saveSwitches(Db $db, array $change, string $adminUid): array
    {
        return $db->transaction(function (Db $db) use ($change, $adminUid) {
            $row = $db->one('SELECT value FROM settings WHERE name = ?' . $db->forUpdate(), [self::SETTING]);
            $now = self::loadSwitches($db);
            foreach (self::PROVIDERS as $p) {
                if (array_key_exists($p, $change)) $now[$p] = (bool) $change[$p];
            }
            $json = json_encode($now + ['updatedBy' => $adminUid, 'updatedAt' => nowMs()]);
            if ($row) $db->run('UPDATE settings SET value = ?, updated_at = ? WHERE name = ?', [$json, nowMs(), self::SETTING]);
            else $db->run('INSERT INTO settings (name, value, updated_at) VALUES (?, ?, ?)', [self::SETTING, $json, nowMs()]);
            return $now;
        });
    }
}
