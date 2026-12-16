<?php
declare(strict_types=1);

namespace PlayMona;

/**
 * Orders and payments, through Linkwa or Nardopay (orders.provider; NULL = Linkwa).
 * A payment can be confirmed three ways: the player coming back (return page), the
 * provider's webhook, or the cron job (Linkwa's statement, or reading Nardopay sessions).
 * Any of them may happen, in any order, more than once. markPaid() makes sure the
 * player is credited exactly once.
 */
class Payments
{
    private const PAID = ['PAID', 'COMPLETED', 'COMPLETE', 'SUCCESS', 'SUCCESSFUL'];
    /** Nardopay sessions last two hours; the cron stops asking an hour after that. */
    private const NARDOPAY_CHECK_MS = 3 * 3600000;
    private const FAILED = ['FAILED', 'CANCELLED', 'CANCELED', 'EXPIRED', 'DECLINED'];
    private const MAX_ORDERS_PER_HOUR = 10;
    /** A checkout still unpaid this long after it started is closed as not completed. */
    public const PENDING_TIMEOUT_MS = 3600000;
    /** last_status of an order closed by expireStale(). A payment that still arrives credits it. */
    public const TIMED_OUT = 'TIMED_OUT';
    /** Settings row with the reusable Nardopay link for each product, price and currency. */
    private const NARDOPAY_LINKS = 'nardopay_links';
    /** Orders from before Nardopay have no provider: they are Linkwa's. */
    private const IS_LINKWA = "(provider IS NULL OR provider = 'linkwa')";

    public function __construct(
        private Db $db,
        private Store $store,
        private Catalog $catalog,
        private PaymentGateway $gateway,
        private string $siteUrl,
        private ?NardopayGateway $nardopay = null
    ) {}

    /**
     * Starts a purchase: saves the order and asks the provider for a checkout address.
     * The caller (Routes) has already checked the player may use $provider.
     * $origin is the address the player is on (already checked by Routes), so Linkwa
     * sends them back to the same one: sign-ins are kept per address (www or not).
     */
    public function checkout(AuthUser $user, string $productId, ?string $origin = null, ?string $buyerName = null, string $provider = 'linkwa'): array
    {
        if ($user->isAnonymous()) throw new HttpError(403, 'Create a free account to buy.', 'needs-account');
        if (!in_array($provider, PayRouting::PROVIDERS, true) || ($provider === 'nardopay' && !$this->nardopay)) {
            throw new HttpError(400, 'That way of paying is not available.', 'provider');
        }
        if ($provider === 'nardopay' && !$user->email) {
            throw new HttpError(400, 'Add an email address to your account to pay with Nardopay, or pay with Linkwa.', 'needs-email');
        }
        $product = $this->catalog->find($productId);
        if (!$product || !$product['enabled']) throw new HttpError(404, 'That item is not for sale.', 'no-product');
        if ($product['kind'] === 'plus') {
            $current = $this->store->currentPlusDays($user->uid);
            if ($current > 0 && (int) $product['days'] <= $current) {
                throw new HttpError(409, 'Your Plus plan is still running. Choose a longer plan to upgrade: its time is added on top.', 'plus-active');
            }
        }

        $recent = $this->db->one('SELECT COUNT(*) AS n FROM orders WHERE uid = ? AND created_at > ?', [$user->uid, nowMs() - 3600000]);
        if ((int) $recent['n'] >= self::MAX_ORDERS_PER_HOUR) {
            throw new HttpError(429, 'Too many checkouts. Please try again in an hour.', 'rate-limit');
        }

        $order = [
            'id' => newId('o'),
            'uid' => $user->uid,
            'product' => $productId,
            'amount_cents' => (int) $product['cents'],
            'currency' => $product['currency'],
        ];
        $name = trim((string) ($buyerName ?: $user->name));
        $this->db->run(
            'INSERT INTO orders (id, uid, product, amount_cents, currency, status, mode, provider, buyer_name, buyer_email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $order['id'], $order['uid'], $order['product'], $order['amount_cents'], $order['currency'], 'pending',
                $provider === 'nardopay' ? 'live' : $this->gateway->mode(),   // Nardopay has no sandbox
                $provider,
                $name !== '' ? mb_substr($name, 0, 80) : null,
                $user->email ? mb_substr($user->email, 0, 120) : null,
                nowMs(),
            ]
        );

        $base = rtrim($origin ?? $this->siteUrl, '/');
        $returnUrl = $base . '/api/checkout/return?order=' . $order['id'];
        $imageUrl = Catalog::imageUrl($product['image'] ?? null, $this->siteUrl);
        try {
            if ($provider === 'nardopay') {
                $item = $product + ['id' => $productId];
                $open = fn (string $code) => $this->nardopay->createSession($code, $order, (string) $user->email, $name !== '' ? $name : null, $returnUrl, $base . '/play');
                try {
                    $session = $open($this->nardopayLink($item, $order['amount_cents'], $order['currency'], $imageUrl));
                } catch (NardopayError $e) {
                    // The saved link was deleted or switched off in the Nardopay dashboard: make a new one, once.
                    if (!in_array($e->status, [404, 409], true)) throw $e;
                    $this->forgetNardopayLink($item['id'], $order['amount_cents'], $order['currency']);
                    $session = $open($this->nardopayLink($item, $order['amount_cents'], $order['currency'], $imageUrl));
                }
                $link = ['link_id' => $session['id'], 'short_url' => null, 'checkout_url' => $session['url']];
            } else {
                $link = $this->gateway->createLink($order, $product['name'], $returnUrl, $imageUrl);
            }
        } catch (\Throwable $e) {
            $this->db->run("UPDATE orders SET status = 'failed', last_status = 'LINK_ERROR' WHERE id = ?", [$order['id']]);
            $this->log($order['id'], 'checkout', 'link-error', ['error' => $e->getMessage()]);
            throw new HttpError(502, 'Payments are not available right now. Please try again soon.', 'gateway');
        }
        $this->db->run(
            'UPDATE orders SET link_id = ?, short_url = ?, checkout_url = ? WHERE id = ?',
            [$link['link_id'], $link['short_url'], $link['checkout_url'], $order['id']]
        );
        return ['order' => $order['id'], 'checkoutUrl' => $link['checkout_url']];
    }

    /**
     * The player is back from Linkwa: ?order=…&short_url=…&payment_reference=….
     * Nothing in the address is trusted; Linkwa is asked for the real status.
     * Returns 'paid', 'pending' or 'failed' for the redirect back to the app.
     */
    public function confirmReturn(string $orderId, string $shortUrl, string $reference): string
    {
        $order = $this->order($orderId);
        if (!$order) return 'failed';
        if ($order['status'] === 'paid') return 'paid';
        if (($order['provider'] ?? null) === 'nardopay') return $this->checkNardopay($order, 'return');
        if ($shortUrl === '' || $reference === '' || $order['short_url'] === null || !hash_equals((string) $order['short_url'], $shortUrl)) {
            $this->log($orderId, 'return', 'mismatch', ['short_url' => $shortUrl, 'reference' => $reference]);
            return 'pending';
        }
        try {
            $status = $this->gateway->status($shortUrl, $reference);
        } catch (\Throwable $e) {
            $this->log($orderId, 'return', 'status-error', ['error' => $e->getMessage()]);
            return 'pending'; // the webhook or cron job will finish it
        }
        $state = strtoupper((string) ($status['status'] ?? ''));
        $this->log($orderId, 'return', $state ?: 'unknown', $status);
        $this->db->run("UPDATE orders SET last_status = ? WHERE id = ? AND status <> 'paid'", [substr($state, 0, 32), $orderId]);

        if (in_array($state, self::PAID, true)) {
            if (!$this->amountMatches($order, $status['amount'] ?? null, $status['currency_code'] ?? null)) {
                $this->log($orderId, 'return', 'amount-mismatch', $status);
                return 'failed';
            }
            $this->markPaid($order, (string) ($status['payment_reference'] ?? $reference), 'return');
            return 'paid';
        }
        return in_array($state, self::FAILED, true) ? 'failed' : 'pending';
    }

    /**
     * Linkwa's payment.completed webhook. Returns the HTTP status to answer with:
     * 401 for a bad signature (Linkwa retries), 200 otherwise (so Linkwa stops retrying).
     */
    public function webhook(string $rawBody, ?string $signature, string $secret): int
    {
        $expected = hash_hmac('sha256', $rawBody, $secret);
        if ($secret === '' || !$signature || !hash_equals($expected, trim($signature))) {
            $this->log(null, 'webhook', 'bad-signature', null);
            return 401;
        }
        $event = json_decode($rawBody, true);
        if (!is_array($event)) return 400;

        $linkId = (string) ($event['external_payment_link_id'] ?? '');
        $order = $linkId !== '' ? $this->db->one('SELECT * FROM orders WHERE link_id = ? AND ' . self::IS_LINKWA, [$linkId]) : null;
        $state = strtoupper((string) ($event['status'] ?? ''));
        $this->log($order['id'] ?? null, 'webhook', $order ? ($state ?: 'unknown') : 'unknown-order', $event);
        if (!$order || !in_array($state, self::PAID, true)) return 200;

        if (!$this->amountMatches($order, $event['amount'] ?? null, $event['currency'] ?? null)) {
            $this->log($order['id'], 'webhook', 'amount-mismatch', $event);
            return 200;
        }
        $reference = (string) ($event['reference'] ?? $event['receipt_id'] ?? ('wh:' . $linkId));
        $this->markPaid($order, $reference, 'webhook');
        return 200;
    }

    /**
     * Cron fallback when there is no webhook and the player never came back:
     * matches Linkwa's recent incoming payments to unpaid orders (pending, or closed
     * after an hour by expireStale: the money may still come in).
     */
    public function reconcile(): int
    {
        $pending = $this->db->all(
            "SELECT * FROM orders WHERE status <> 'paid' AND link_id IS NOT NULL AND created_at > ? AND " . self::IS_LINKWA,
            [nowMs() - 3 * 86400000]
        );
        if (!$pending) return 0;
        $byLink = [];
        foreach ($pending as $order) $byLink[$order['link_id']] = $order;

        $credited = 0;
        foreach ($this->gateway->recentPayments(100) as $payment) {
            $order = $byLink[$payment['link_id']] ?? null;
            if (!$order || !$this->amountMatches($order, $payment['amount'], $payment['currency'])) continue;
            $this->log($order['id'], 'statement', 'PAID', $payment);
            if ($this->markPaid($order, 'stmt:' . $payment['id'], 'statement')) $credited++;
        }
        return $credited;
    }

    /**
     * Nardopay's signed webhook (X-NardoPay-Signature: hex HMAC-SHA256 of the raw body).
     * 401 for a bad signature so Nardopay retries; 200 otherwise.
     */
    public function nardopayWebhook(string $rawBody, ?string $signature, string $secret): int
    {
        $expected = hash_hmac('sha256', $rawBody, $secret);
        if ($secret === '' || !$signature || !hash_equals($expected, strtolower(trim($signature)))) {
            $this->log(null, 'np-webhook', 'bad-signature', null);
            return 401;
        }
        $event = json_decode($rawBody, true);
        if (!is_array($event)) return 400;

        $orderId = (string) ($event['client_reference_id'] ?? $event['metadata']['order_id'] ?? '');
        $order = $this->order($orderId);
        // Only one of our Nardopay orders, for the very session it was paid through.
        if ($order && (($order['provider'] ?? null) !== 'nardopay' || !hash_equals((string) $order['link_id'], (string) ($event['checkout_session_id'] ?? '')))) {
            $order = null;
        }
        $name = (string) ($event['event'] ?? '');
        $state = strtoupper((string) ($event['status'] ?? ''));
        $this->log($order['id'] ?? null, 'np-webhook', $order ? ($name ?: 'unknown') : 'unknown-order', $event);
        if (!$order) return 200;

        if ($name === 'payment.failed' || in_array($state, self::FAILED, true)) {
            $this->db->run("UPDATE orders SET last_status = 'FAILED' WHERE id = ? AND status <> 'paid'", [$order['id']]);
            return 200;
        }
        if ($name !== 'payment.completed' || !in_array($state, self::PAID, true) || empty($event['transaction_id'])) return 200;
        if (!$this->amountMatches($order, $event['amount'] ?? null, $event['currency'] ?? null)) {
            $this->log($order['id'], 'np-webhook', 'amount-mismatch', $event);
            return 200;
        }
        $this->markPaid($order, 'np:' . $event['transaction_id'], 'webhook');
        return 200;
    }

    /**
     * Cron: asks Nardopay about checkouts still pending, or closed by expireStale while the
     * session can still be paid (made over a minute ago, and no older than a session can live).
     * Returns how many were credited.
     */
    public function reconcileNardopay(int $max = 40): int
    {
        if (!$this->nardopay) return 0;
        $now = nowMs();
        $pending = $this->db->all(
            "SELECT * FROM orders WHERE (status = 'pending' OR last_status = ?) AND provider = 'nardopay' AND link_id IS NOT NULL AND created_at > ? AND created_at < ? ORDER BY created_at DESC LIMIT " . max(1, $max),
            [self::TIMED_OUT, $now - self::NARDOPAY_CHECK_MS, $now - 60000]
        );
        $credited = 0;
        foreach ($pending as $order) {
            if ($this->checkNardopay($order, 'check') === 'paid') $credited++;
        }
        return $credited;
    }

    /** Reads the order's Nardopay session: 'paid' (credited), 'failed' (expired or cancelled) or 'pending'. */
    private function checkNardopay(array $order, string $via): string
    {
        if (!$this->nardopay || !$order['link_id']) return 'pending';
        try {
            $session = $this->nardopay->session((string) $order['link_id']);
        } catch (\Throwable $e) {
            $this->log($order['id'], $via, 'status-error', ['error' => $e->getMessage()]);
            return 'pending';
        }
        $state = strtoupper((string) ($session['status'] ?? ''));
        $tx = (string) ($session['transaction_id'] ?? '');
        if (in_array($state, self::FAILED, true)) {
            // Expired or failed: stop asking. A late webhook can still credit it (markPaid takes any unpaid order).
            $this->db->run("UPDATE orders SET status = 'failed', last_status = ? WHERE id = ? AND status <> 'paid'", [substr($state, 0, 32), $order['id']]);
            $this->log($order['id'], $via, $state, $session);
            return 'failed';
        }
        // Paid needs a transaction, and a paid status when Nardopay gives one.
        if ($tx === '' || ($state !== '' && !in_array($state, self::PAID, true))) {
            if ($via === 'return') $this->log($order['id'], $via, $state ?: 'unknown', $session);
            return 'pending';
        }
        // The price comes from our own link; check it anyway when Nardopay says it.
        $currency = $session['currency'] ?? $order['currency'];
        if (strtoupper((string) $currency) !== strtoupper((string) $order['currency'])
            || (isset($session['amount']) && !$this->amountMatches($order, $session['amount'], $currency))) {
            $this->log($order['id'], $via, 'amount-mismatch', $session);
            return 'failed';
        }
        $this->log($order['id'], $via, 'PAID', $session);
        $this->markPaid($order, 'np:' . $tx, $via);
        return 'paid';
    }

    /**
     * The reusable Nardopay link for this product at this price, made once. Nardopay prices
     * links in the account currency, so a link in any other currency is refused (and not kept).
     */
    private function nardopayLink(array $product, int $cents, string $currency, ?string $imageUrl): string
    {
        $key = self::nardopayKey((string) $product['id'], $cents, $currency);
        $row = $this->db->one('SELECT value FROM settings WHERE name = ?', [self::NARDOPAY_LINKS]);
        $links = $row ? (json_decode((string) $row['value'], true) ?: []) : [];
        if (!empty($links[$key])) return (string) $links[$key];

        $link = $this->nardopay->createLink($product, $cents, $currency, rtrim($this->siteUrl, '/') . '/api/nardopay/webhook', $imageUrl);
        if ($link['currency'] !== strtoupper($currency)) {
            throw new \RuntimeException("The Nardopay account currency is {$link['currency']}, not $currency. Change it to $currency in the Nardopay dashboard (Settings).");
        }
        $this->db->transaction(function (Db $db) use ($key, $link) {
            $row = $db->one('SELECT value FROM settings WHERE name = ?' . $db->forUpdate(), [self::NARDOPAY_LINKS]);
            $all = $row ? (json_decode((string) $row['value'], true) ?: []) : [];
            $all[$key] = $link['link_code'];
            if ($row) $db->run('UPDATE settings SET value = ?, updated_at = ? WHERE name = ?', [json_encode($all), nowMs(), self::NARDOPAY_LINKS]);
            else $db->run('INSERT INTO settings (name, value, updated_at) VALUES (?, ?, ?)', [self::NARDOPAY_LINKS, json_encode($all), nowMs()]);
        });
        return $link['link_code'];
    }

    private static function nardopayKey(string $productId, int $cents, string $currency): string
    {
        return $productId . '|' . $cents . '|' . $currency;
    }

    private function forgetNardopayLink(string $productId, int $cents, string $currency): void
    {
        $key = self::nardopayKey($productId, $cents, $currency);
        $this->db->transaction(function (Db $db) use ($key) {
            $row = $db->one('SELECT value FROM settings WHERE name = ?' . $db->forUpdate(), [self::NARDOPAY_LINKS]);
            if (!$row) return;
            $all = json_decode((string) $row['value'], true) ?: [];
            unset($all[$key]);
            $db->run('UPDATE settings SET value = ?, updated_at = ? WHERE name = ?', [json_encode((object) $all), nowMs(), self::NARDOPAY_LINKS]);
        });
    }

    /** Marks the order paid and grants what was bought, once. Returns true if this call did it. */
    public function markPaid(array $order, string $reference, string $via): bool
    {
        $product = $this->catalog->find($order['product']);
        $done = $this->db->transaction(function (Db $db) use ($order, $reference, $via, $product) {
            // Only one caller can flip pending -> paid; everyone else changes 0 rows.
            $changed = $db->run(
                "UPDATE orders SET status = 'paid', paid_at = ?, payment_reference = ?, paid_via = ?, last_status = 'PAID' WHERE id = ? AND status <> 'paid'",
                [nowMs(), substr($reference, 0, 80), $via, $order['id']]
            );
            if ($changed !== 1) return false;
            $db->run('UPDATE orders SET invoice_no = ? WHERE id = ?', [$this->nextInvoiceNo($db, $order['mode'] ?? $this->gateway->mode()), $order['id']]);
            if (!$product) throw new \RuntimeException('Paid order ' . $order['id'] . ' has an unknown product.');
            $grant = $product['kind'] === 'plus'
                ? ['kind' => 'plus', 'days' => $product['days']]
                : ['kind' => 'game', 'game' => $product['game']];
            $this->store->grant($order['uid'], $grant, 'purchase', $order['id']);
            return true;
        });
        if ($done) $this->store->sync($order['uid']);
        return $done;
    }

    /**
     * The next invoice number, e.g. PM-2026-000001 (live) or TEST-2026-000001 (sandbox).
     * Each series counts up by one with no gaps. Runs inside markPaid's transaction,
     * so the counter row stays locked until the order is saved.
     */
    private function nextInvoiceNo(Db $db, ?string $mode): string
    {
        $prefix = $mode === 'live' ? 'PM' : 'TEST';
        $series = $prefix . '-' . gmdate('Y');
        if ($db->run('UPDATE counters SET value = value + 1 WHERE name = ?', [$series]) === 0) {
            $db->run('INSERT INTO counters (name, value) VALUES (?, 1)', [$series]);
        }
        $n = (int) $db->one('SELECT value FROM counters WHERE name = ?', [$series])['value'];
        return sprintf('%s-%06d', $series, $n);
    }

    /**
     * Fills in what older orders are missing: the mode (they were all made with the
     * current gateway) and invoice numbers for paid ones, in the order they were paid.
     * Safe to run again; cron.php runs it after migrate.
     */
    public function backfill(): int
    {
        $this->db->run('UPDATE orders SET mode = ? WHERE mode IS NULL', [$this->gateway->mode()]);
        $done = 0;
        foreach ($this->db->all("SELECT id, mode FROM orders WHERE status = 'paid' AND invoice_no IS NULL ORDER BY paid_at, id") as $o) {
            $this->db->transaction(function (Db $db) use ($o) {
                $db->run('UPDATE orders SET invoice_no = ? WHERE id = ? AND invoice_no IS NULL', [$this->nextInvoiceNo($db, $o['mode']), $o['id']]);
            });
            $done++;
        }
        return $done;
    }

    public function catalog(): Catalog { return $this->catalog; }

    public function order(string $id): ?array
    {
        if (!preg_match('/^o_[a-f0-9]{24}$/', $id)) return null;
        return $this->db->one('SELECT * FROM orders WHERE id = ?', [$id]);
    }

    /**
     * Closes checkouts still waiting for payment an hour after they started: the player
     * most likely gave up. They show as not completed. If the money arrives after all
     * (webhook, return page or the cron checks), markPaid still credits the order.
     * Returns how many were closed.
     */
    public static function expireStale(Db $db, ?int $now = null): int
    {
        $now ??= nowMs();
        return $db->run(
            "UPDATE orders SET status = 'failed', last_status = ? WHERE status = 'pending' AND created_at < ?",
            [self::TIMED_OUT, $now - self::PENDING_TIMEOUT_MS]
        );
    }

    /** Why the order did not go through (admins only), or null when nothing was saved. */
    public function problem(string $orderId): ?string
    {
        $order = $this->order($orderId);
        if ($order && ($order['last_status'] ?? null) === self::TIMED_OUT) {
            return 'No payment arrived within an hour of checkout, so it was closed. If the money still comes in, the order is credited.';
        }
        $event = $this->db->one(
            "SELECT payload FROM payment_events WHERE order_id = ? AND outcome = 'link-error' ORDER BY created_at DESC LIMIT 1",
            [$orderId]
        );
        if (!$event) return null;
        $payload = json_decode((string) $event['payload'], true);
        return is_array($payload) && isset($payload['error']) ? (string) $payload['error'] : null;
    }

    /** What the app may see about one of its own orders. */
    public static function publicOrder(array $order): array
    {
        return [
            'id' => $order['id'],
            'product' => $order['product'],
            'amount' => $order['amount_cents'] / 100,
            'amountCents' => (int) $order['amount_cents'],
            'currency' => $order['currency'],
            'provider' => ($order['provider'] ?? null) ?: 'linkwa',
            'status' => $order['status'],
            'test' => ($order['mode'] ?? 'sandbox') !== 'live',
            'invoiceNo' => $order['invoice_no'] ?? null,
            'createdAt' => (int) $order['created_at'],
            'paidAt' => $order['paid_at'] !== null ? (int) $order['paid_at'] : null,
        ];
    }

    private function amountMatches(array $order, mixed $amount, mixed $currency): bool
    {
        return is_numeric($amount)
            && abs((float) $amount * 100 - (int) $order['amount_cents']) < 0.5
            && strtoupper((string) $currency) === strtoupper((string) $order['currency']);
    }

    private function log(?string $orderId, string $source, string $outcome, mixed $payload): void
    {
        try {
            $this->db->run(
                'INSERT INTO payment_events (id, order_id, source, outcome, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                [newId('e'), $orderId, $source, substr($outcome, 0, 32), $payload === null ? null : substr((string) json_encode($payload), 0, 8000), nowMs()]
            );
        } catch (\Throwable $e) {
            error_log('PlayMona: could not log payment event: ' . $e->getMessage());
        }
    }
}
