<?php
/* Nardopay next to Linkwa (docs/superpowers/specs/2026-12-16-nardopay-payments-design.md). Run by test.php. */
declare(strict_types=1);

use PlayMona\AuthUser;
use PlayMona\PayRouting;

echo "\nNardopay\n";

/** Records what the Nardopay client sends and answers like the docs say. */
class RecordingHttp extends PlayMona\HttpClient
{
    public array $calls = [];
    public array $replies = [];   // queue of [status, data]
    public function request(string $method, string $url, array $headers = [], ?string $body = null, int $timeout = 20): array
    {
        $this->calls[] = ['method' => $method, 'url' => $url, 'headers' => $headers, 'body' => $body === null ? null : json_decode($body, true)];
        [$status, $data] = array_shift($this->replies) ?? [200, []];
        return [$status, $data, json_encode($data)];
    }
}

test('routing: Zimbabwe gets Linkwa only, others Nardopay first', function () {
    $on = ['linkwa' => true, 'nardopay' => true];
    $all = ['linkwa' => true, 'nardopay' => true];
    eq(['country' => 'ZW', 'options' => ['linkwa'], 'default' => 'linkwa'], PayRouting::options('ZW', false, $on, $all));
    eq(['country' => 'KE', 'options' => ['nardopay', 'linkwa'], 'default' => 'nardopay'], PayRouting::options('KE', false, $on, $all));
    eq(['country' => null, 'options' => ['nardopay', 'linkwa'], 'default' => 'nardopay'], PayRouting::options(null, false, $on, $all));
    eq(['country' => null, 'options' => ['nardopay', 'linkwa'], 'default' => 'nardopay'], PayRouting::options('XX', false, $on, $all), 'Cloudflare unknown');
    eq('zw', strtolower((string) PayRouting::options('zw', false, $on, $all)['country']), 'lower case is read');
    eq(['linkwa'], PayRouting::options('zw', false, $on, $all)['options']);
});
test('routing: admins get both anywhere; switched-off providers drop out for players only', function () {
    $all = ['linkwa' => true, 'nardopay' => true];
    $nardOff = ['linkwa' => true, 'nardopay' => false];
    eq(['linkwa', 'nardopay'], PayRouting::options('ZW', true, $nardOff, $all)['options'], 'admin in Zimbabwe');
    eq('linkwa', PayRouting::options('ZW', true, $nardOff, $all)['default']);
    eq(['nardopay', 'linkwa'], PayRouting::options('KE', true, $nardOff, $all)['options'], 'admin elsewhere');
    eq(['linkwa'], PayRouting::options('KE', false, $nardOff, $all)['options'], 'player, Nardopay off');
    eq(['options' => [], 'default' => null], array_intersect_key(PayRouting::options('ZW', false, ['linkwa' => false, 'nardopay' => true], $all), ['options' => 1, 'default' => 1]));
});
test('routing: a provider without server settings is never offered, even to admins', function () {
    $on = ['linkwa' => true, 'nardopay' => true];
    eq(['linkwa'], PayRouting::options('KE', true, $on, ['linkwa' => true, 'nardopay' => false])['options']);
    eq('linkwa', PayRouting::options('KE', false, $on, ['linkwa' => true, 'nardopay' => false])['default']);
});
test('provider switches: Linkwa on and Nardopay off until an admin changes them', function () {
    $w = world();
    eq(['linkwa' => true, 'nardopay' => false], PayRouting::loadSwitches($w['db']));
    eq(['linkwa' => true, 'nardopay' => true], PayRouting::saveSwitches($w['db'], ['nardopay' => true, 'other' => true], 'boss'));
    eq(['linkwa' => true, 'nardopay' => true], PayRouting::loadSwitches($w['db']));
    eq(['linkwa' => false, 'nardopay' => true], PayRouting::saveSwitches($w['db'], ['linkwa' => false], 'boss'));
});
test('nardopay client: a fixed-price payment link in the account currency', function () {
    $http = new RecordingHttp();
    $http->replies[] = [200, ['success' => true, 'link_id' => 'u1', 'link_code' => 'abc', 'url' => 'https://nardopay.com/p/abc?pay=1', 'currency' => 'USD']];
    $np = new PlayMona\Nardopay('https://np.test/functions/v1/', 'key1', $http);
    $link = $np->createLink(['name' => 'Plus week', 'id' => 'plus_week'], 299, 'USD', 'https://playmona.test/api/nardopay/webhook', 'https://playmona.test/a.jpg');
    eq(['link_code' => 'abc', 'currency' => 'USD'], $link);
    $c = $http->calls[0];
    eq('POST', $c['method']);
    eq('https://np.test/functions/v1/create-payment-link-api', $c['url']);
    eq(true, in_array('Authorization: Bearer key1', $c['headers'], true));
    eq('payment', $c['body']['link_type']);
    eq('Plus week', $c['body']['product_name']);
    eq('fixed', $c['body']['amount_mode']);
    eq(2.99, $c['body']['amount']);
    eq('USD', $c['body']['currency']);
    eq('https://playmona.test/api/nardopay/webhook', $c['body']['webhook_url']);
    eq('https://playmona.test/a.jpg', $c['body']['image_url']);
    eq(['product' => 'plus_week'], $c['body']['metadata']);
});
test('nardopay client: one checkout session per order, and reading it back', function () {
    $http = new RecordingHttp();
    $http->replies[] = [201, ['id' => 'cs_1', 'url' => 'https://nardopay.com/p/abc?pay=1&cs=cs_1', 'status' => 'open']];
    $http->replies[] = [200, ['id' => 'cs_1', 'status' => 'completed', 'transaction_id' => 't1']];
    $np = new PlayMona\Nardopay('https://np.test/functions/v1', 'key1', $http);
    $s = $np->createSession('abc', ['id' => 'o_1', 'uid' => 'alice'], 'a@example.com', 'Alice', 'https://playmona.test/ok', 'https://playmona.test/play');
    eq(['id' => 'cs_1', 'url' => 'https://nardopay.com/p/abc?pay=1&cs=cs_1'], $s);
    $b = $http->calls[0]['body'];
    eq('https://np.test/functions/v1/create-checkout-session', $http->calls[0]['url']);
    eq('abc', $b['link_code']);
    eq(['email' => 'a@example.com', 'name' => 'Alice'], $b['customer']);
    eq('o_1', $b['client_reference_id']);
    eq('alice', $b['customer_id']);
    eq(['order_id' => 'o_1'], $b['metadata']);
    eq('https://playmona.test/ok', $b['success_url']);
    eq('https://playmona.test/play', $b['cancel_url']);
    eq(true, $b['expires_in_minutes'] >= 30 && $b['expires_in_minutes'] <= 1440);
    eq('t1', $np->session('cs_1')['transaction_id']);
    eq('GET', $http->calls[1]['method']);
    eq('https://np.test/functions/v1/create-checkout-session?id=cs_1', $http->calls[1]['url']);
});
test('nardopay client: errors say what Nardopay said', function () {
    $http = new RecordingHttp();
    $http->replies[] = [403, ['error' => 'ACCOUNT_ON_HOLD', 'message' => 'Account on hold']];
    $np = new PlayMona\Nardopay('https://np.test/functions/v1', 'key1', $http);
    try {
        $np->createSession('abc', ['id' => 'o_1', 'uid' => 'u'], 'a@example.com', null, 'https://x.test/ok', 'https://x.test/');
        throw new Exception('expected an error');
    } catch (RuntimeException $e) {
        eq(true, str_contains($e->getMessage(), '(403)') && str_contains($e->getMessage(), 'ACCOUNT_ON_HOLD'), $e->getMessage());
    }
});

/** Nardopay as the docs describe it, in memory. */
class FakeNardopay implements PlayMona\NardopayGateway
{
    public string $currency = 'USD';
    public array $links = [];      // link_code => [product, cents, webhook, image]
    public array $sessions = [];   // cs id => reply (plus what was sent)
    public bool $down = false;
    public array $deadLinks = [];   // link_code => HTTP status Nardopay answers with
    private int $n = 0;

    public function createLink(array $product, int $cents, string $currency, string $webhookUrl, ?string $imageUrl): array
    {
        if ($this->down) throw new RuntimeException('nardopay down');
        $code = 'L' . (++$this->n);
        $this->links[$code] = ['product' => $product['id'], 'cents' => $cents, 'webhook' => $webhookUrl, 'image' => $imageUrl];
        return ['link_code' => $code, 'currency' => $this->currency];
    }

    public function createSession(string $linkCode, array $order, string $email, ?string $name, string $successUrl, string $cancelUrl): array
    {
        if ($this->down) throw new RuntimeException('nardopay down');
        if (isset($this->deadLinks[$linkCode])) throw new PlayMona\NardopayError($this->deadLinks[$linkCode], 'LINK_INACTIVE');
        $id = 'cs_' . (++$this->n);
        $this->sessions[$id] = ['id' => $id, 'status' => 'open', 'link_code' => $linkCode, 'client_reference_id' => $order['id'],
            'sent' => compact('email', 'name', 'successUrl', 'cancelUrl')];
        return ['id' => $id, 'url' => 'https://nardopay.test/p/' . $linkCode . '?pay=1&cs=' . $id];
    }

    public function session(string $id): array
    {
        if ($this->down) throw new RuntimeException('nardopay down');
        if (!isset($this->sessions[$id])) throw new RuntimeException('Nardopay GET /create-checkout-session failed (404) NOT_FOUND');
        $s = $this->sessions[$id];
        unset($s['sent']);
        return $s;
    }

    public function pay(string $id, string $tx = 'tx1'): void
    {
        $this->sessions[$id]['status'] = 'completed';
        $this->sessions[$id]['transaction_id'] = $tx;
    }
}

/** world() with Nardopay plugged into Payments. */
function npWorld(): array
{
    $w = world();
    $w['np'] = new FakeNardopay();
    $w['pay'] = new PlayMona\Payments($w['db'], $w['store'], $w['app']->catalog(), $w['gw'], 'https://playmona.test', $w['np']);
    return $w;
}

function npEvent(array $over = []): string
{
    return json_encode(array_merge([
        'event' => 'payment.completed', 'transaction_id' => 'tx-9', 'reference' => 'NP-9', 'amount' => 1.0, 'currency' => 'USD',
        'status' => 'completed', 'checkout_session_id' => 'cs_2', 'client_reference_id' => null, 'customer_id' => 'alice',
    ], $over));
}

test('nardopay checkout: one link per plan and price, a session per order', function () use ($alice) {
    $w = npWorld();
    $a = $w['pay']->checkout($alice, 'plus_week', 'https://www.playmona.test', 'Alice A', 'nardopay');
    $b = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    eq(1, count($w['np']->links), 'the link is reused');
    eq(['product' => 'plus_week', 'cents' => 100, 'webhook' => 'https://playmona.test/api/nardopay/webhook', 'image' => $w['np']->links['L1']['image']], $w['np']->links['L1']);
    eq('https://nardopay.test/p/L1?pay=1&cs=cs_2', $a['checkoutUrl']);
    $order = $w['pay']->order($a['order']);
    eq('nardopay', $order['provider']);
    eq('live', $order['mode']);
    eq('cs_2', $order['link_id']);
    eq(['email' => 'a@example.com', 'name' => 'Alice A', 'successUrl' => 'https://www.playmona.test/api/checkout/return?order=' . $a['order'], 'cancelUrl' => 'https://www.playmona.test/play'], $w['np']->sessions['cs_2']['sent']);
    eq($b['order'], $w['np']->sessions['cs_3']['client_reference_id']);
    $w['app']->catalog()->savePlan($w['db'], 'plus_week', ['cents' => 150], 'boss');
    $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    eq(2, count($w['np']->links), 'a new price makes a new link');
    eq('nardopay', PlayMona\Payments::publicOrder($order)['provider']);
});
test('nardopay checkout refuses a link in another currency and tells admins why', function () use ($alice) {
    $w = npWorld();
    $w['np']->currency = 'KES';
    throwsHttp(502, fn () => $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay'));
    $o = $w['db']->one('SELECT * FROM orders');
    eq('failed', $o['status']);
    eq(true, str_contains((string) $w['pay']->problem($o['id']), 'KES'), (string) $w['pay']->problem($o['id']));
    eq([], $w['np']->sessions, 'no checkout was made');
    $w['np']->currency = 'USD';
    $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    eq(1, count($w['np']->sessions), 'a fixed account works at once (the KES link was not kept)');
});
test('nardopay checkout needs an email and a configured Nardopay', function () use ($alice) {
    $w = npWorld();
    throwsHttp(400, fn () => $w['pay']->checkout(new AuthUser('bob', 'password', null, 'Bob'), 'plus_week', null, null, 'nardopay'));
    eq(0, (int) $w['db']->one('SELECT COUNT(*) AS n FROM orders')['n']);
    throwsHttp(400, fn () => world()['pay']->checkout($alice, 'plus_week', null, null, 'nardopay'));
    throwsHttp(400, fn () => $w['pay']->checkout($alice, 'plus_week', null, null, 'paypal'));
});
test('nardopay return page: credits once when the session has a transaction', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    eq('pending', $w['pay']->confirmReturn($o, '', ''));
    $w['np']->pay('cs_2', 'tx-1');
    eq('paid', $w['pay']->confirmReturn($o, '', ''));
    eq('paid', $w['pay']->confirmReturn($o, '', ''));
    $order = $w['pay']->order($o);
    eq('return', $order['paid_via']);
    eq('np:tx-1', $order['payment_reference']);
    eq(true, str_starts_with((string) $order['invoice_no'], 'PM-'), 'Nardopay is real money');
    eq(1, (int) $w['db']->one('SELECT COUNT(*) AS n FROM grants')['n']);
});
test('nardopay return page: an expired session is failed, Nardopay down is pending', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['np']->down = true;
    eq('pending', $w['pay']->confirmReturn($o, '', ''));
    $w['np']->down = false;
    $w['np']->sessions['cs_2']['status'] = 'expired';
    eq('failed', $w['pay']->confirmReturn($o, '', ''));
    eq('failed', $w['pay']->order($o)['status']);
});
test('nardopay webhook: bad signature 401, good one credits once', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $body = npEvent(['client_reference_id' => $o]);
    eq(401, $w['pay']->nardopayWebhook($body, 'nope', 'npsec'));
    eq(401, $w['pay']->nardopayWebhook($body, hash_hmac('sha256', $body, 'npsec'), ''));
    $sig = hash_hmac('sha256', $body, 'npsec');
    eq(200, $w['pay']->nardopayWebhook($body, $sig, 'npsec'));
    eq(200, $w['pay']->nardopayWebhook($body, strtoupper($sig), 'npsec'));
    eq('paid', $w['pay']->order($o)['status']);
    eq('webhook', $w['pay']->order($o)['paid_via']);
    eq('np:tx-9', $w['pay']->order($o)['payment_reference']);
    eq(1, (int) $w['db']->one('SELECT COUNT(*) AS n FROM grants')['n']);
});
test('nardopay webhook: wrong session, amount, currency, status or provider credit nothing', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $lw = $w['pay']->checkout($alice, 'plus_week')['order'];
    foreach ([
        ['client_reference_id' => $o, 'checkout_session_id' => 'cs_99'],
        ['client_reference_id' => $o, 'amount' => 0.5],
        ['client_reference_id' => $o, 'currency' => 'KES'],
        ['client_reference_id' => $o, 'status' => 'failed', 'event' => 'payment.failed'],
        ['client_reference_id' => $lw, 'checkout_session_id' => 'link1'],
        ['client_reference_id' => 'o_nothing'],
    ] as $over) {
        $body = npEvent($over);
        eq(200, $w['pay']->nardopayWebhook($body, hash_hmac('sha256', $body, 'npsec'), 'npsec'));
    }
    eq(0, (int) $w['db']->one("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'")['n']);
    eq('FAILED', $w['pay']->order($o)['last_status']);
});
test('the Linkwa webhook and statement never credit a Nardopay order', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['db']->run("UPDATE orders SET link_id = 'link7' WHERE id = ?", [$o]);
    $body = json_encode(['status' => 'PAID', 'reference' => 'PAY-1', 'amount' => 1.0, 'currency' => 'USD', 'external_payment_link_id' => 'link7']);
    eq(200, $w['pay']->webhook($body, hash_hmac('sha256', $body, 'whsec'), 'whsec'));
    $w['gw']->statement = [['id' => 'x1', 'link_id' => 'link7', 'amount' => 1.0, 'currency' => 'USD']];
    eq(0, $w['pay']->reconcile());
    eq('pending', $w['pay']->order($o)['status']);
});
test('cron reads pending Nardopay sessions and credits the paid ones', function () use ($alice) {
    $w = npWorld();
    $a = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $b = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $old = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['db']->run('UPDATE orders SET created_at = ?', [PlayMona\nowMs() - 120000]);
    $w['db']->run('UPDATE orders SET created_at = ? WHERE id = ?', [PlayMona\nowMs() - 2 * 86400000, $old]);
    $w['np']->pay('cs_2', 'tx-a');
    $w['np']->pay('cs_4', 'tx-old');
    eq(1, $w['pay']->reconcileNardopay());
    eq('paid', $w['pay']->order($a)['status']);
    eq('check', $w['pay']->order($a)['paid_via']);
    eq('pending', $w['pay']->order($b)['status']);
    eq('pending', $w['pay']->order($old)['status'], 'sessions older than a day are left');
    eq(0, $w['pay']->reconcileNardopay());
});

/** The whole API with Nardopay set up on the server. */
function npRoutes(): array
{
    $np = new FakeNardopay();
    $w = world(true, ['nardopay' => $np]);
    $w['np'] = $np;
    return $w;
}

test('catalog tells Zimbabwe Linkwa and others Nardopay once it is switched on', function () {
    $w = npRoutes();
    $pay = fn (?string $cc) => $w['routes']->handle(req('GET', '/catalog', ['headers' => $cc ? ['cf-ipcountry' => $cc] : []]))->body['pay'];
    eq(['country' => 'KE', 'options' => ['linkwa'], 'default' => 'linkwa'], $pay('KE'), 'Nardopay is off at first');
    PayRouting::saveSwitches($w['db'], ['nardopay' => true], 'boss');
    eq(['country' => 'ZW', 'options' => ['linkwa'], 'default' => 'linkwa'], $pay('ZW'));
    eq(['country' => 'KE', 'options' => ['nardopay', 'linkwa'], 'default' => 'nardopay'], $pay('KE'));
    eq(['nardopay', 'linkwa'], $pay(null)['options']);
    eq(['linkwa'], world()['routes']->handle(req('GET', '/catalog', ['headers' => ['cf-ipcountry' => 'KE']]))->body['pay']['options'], 'no Nardopay settings');
    eq(true, count($w['routes']->handle(req('GET', '/catalog'))->body['items']) > 0, 'items still there');
});
test('checkout: the player\'s country decides; a hand-made request cannot get around it', function () {
    $w = npRoutes();
    PayRouting::saveSwitches($w['db'], ['nardopay' => true], 'boss');
    $buy = fn (string $cc, array $body, string $sub = 'user1') => $w['routes']->handle(req('POST', '/checkout', [
        'token' => idToken(['sub' => $sub, 'email' => 'p@example.com']), 'headers' => ['cf-ipcountry' => $cc], 'json' => $body,
    ]));
    $ke = $buy('KE', ['product' => 'plus_week']);
    eq(200, $ke->status);
    eq(true, str_starts_with($ke->body['checkoutUrl'], 'https://nardopay.test/'), 'Nardopay by default outside Zimbabwe');
    eq(true, str_starts_with($buy('KE', ['product' => 'plus_week', 'provider' => 'linkwa'])->body['checkoutUrl'], 'https://sandbox.test/'), 'Linkwa if chosen');
    eq(true, str_starts_with($buy('ZW', ['product' => 'plus_week'])->body['checkoutUrl'], 'https://sandbox.test/'), 'Linkwa in Zimbabwe');
    $n = (int) $w['db']->one('SELECT COUNT(*) AS n FROM orders')['n'];
    eq(403, $buy('ZW', ['product' => 'plus_week', 'provider' => 'nardopay'])->status);
    eq(400, $buy('KE', ['product' => 'plus_week', 'provider' => 'paypal'])->status);
    eq($n, (int) $w['db']->one('SELECT COUNT(*) AS n FROM orders')['n'], 'no order saved');
    $w['rtdb']->data['admins/boss'] = true;
    eq(200, $buy('ZW', ['product' => 'plus_week', 'provider' => 'nardopay'], 'boss')->status, 'admins may test Nardopay from Zimbabwe');
});
test('checkout: Nardopay switched off still works for admins; nothing on means unavailable', function () {
    $w = npRoutes();
    $w['rtdb']->data['admins/boss'] = true;
    $buy = fn (string $sub, array $body) => $w['routes']->handle(req('POST', '/checkout', [
        'token' => idToken(['sub' => $sub, 'email' => 'p@example.com']), 'headers' => ['cf-ipcountry' => 'KE'], 'json' => $body,
    ]));
    eq(403, $buy('user1', ['product' => 'plus_week', 'provider' => 'nardopay'])->status);
    eq(200, $buy('boss', ['product' => 'plus_week', 'provider' => 'nardopay'])->status);
    PayRouting::saveSwitches($w['db'], ['linkwa' => false], 'boss');
    $off = $buy('user1', ['product' => 'plus_week']);
    eq(503, $off->status);
    eq('no-provider', $off->body['error']);
});
test('the Nardopay webhook route checks the X-NardoPay-Signature header', function () use ($alice) {
    $w = npRoutes();
    $o = $w['app']->payments()->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $body = npEvent(['client_reference_id' => $o]);
    eq(401, $w['routes']->handle(req('POST', '/nardopay/webhook', ['raw' => $body, 'headers' => ['x-nardopay-signature' => 'bad']]))->status);
    eq(200, $w['routes']->handle(req('POST', '/nardopay/webhook', ['raw' => $body, 'headers' => ['x-nardopay-signature' => hash_hmac('sha256', $body, 'npsec')]]))->status);
    eq('paid', $w['app']->payments()->order($o)['status']);
});
test('admin provider switches: admins only, and they say which providers the server has', function () {
    $w = npRoutes();
    $w['rtdb']->data['admins/boss'] = true;
    eq(403, $w['routes']->handle(req('GET', '/admin/providers', ['token' => idToken()]))->status);
    eq(403, $w['routes']->handle(req('POST', '/admin/providers', ['token' => idToken(), 'json' => ['nardopay' => true]]))->status);
    $got = $w['routes']->handle(req('GET', '/admin/providers', ['token' => idToken(['sub' => 'boss'])]))->body;
    eq(['switches' => ['linkwa' => true, 'nardopay' => false], 'configured' => ['linkwa' => true, 'nardopay' => true]], $got);
    $saved = $w['routes']->handle(req('POST', '/admin/providers', ['token' => idToken(['sub' => 'boss']), 'json' => ['nardopay' => true]]))->body;
    eq(['linkwa' => true, 'nardopay' => true], $saved['switches']);
    $plain = world();
    $plain['rtdb']->data['admins/boss'] = true;
    eq(['linkwa' => true, 'nardopay' => false], $plain['routes']->handle(req('GET', '/admin/providers', ['token' => idToken(['sub' => 'boss'])]))->body['configured'], 'no Nardopay settings');
});

echo "\nNardopay review fixes\n";

test('a session with a transaction but a failed status is not paid', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['np']->sessions['cs_2']['transaction_id'] = 'tx-declined';
    $w['np']->sessions['cs_2']['status'] = 'failed';
    eq('failed', $w['pay']->confirmReturn($o, '', ''));
    eq(0, (int) $w['db']->one('SELECT COUNT(*) AS n FROM grants')['n']);
    $w['np']->sessions['cs_2']['status'] = 'completed';
    $w['np']->sessions['cs_2']['currency'] = 'KES';
    eq('failed', $w['pay']->confirmReturn($o, '', ''), 'a currency alone is checked too');
    eq(0, (int) $w['db']->one('SELECT COUNT(*) AS n FROM grants')['n']);
});
test('expired checkouts are marked failed and the cron only reads recent ones', function () use ($alice) {
    $w = npWorld();
    $a = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $b = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['db']->run('UPDATE orders SET created_at = ? WHERE id = ?', [PlayMona\nowMs() - 600000, $a]);
    $w['db']->run('UPDATE orders SET created_at = ? WHERE id = ?', [PlayMona\nowMs() - 4 * 3600000, $b]);
    $w['np']->sessions['cs_2']['status'] = 'expired';
    $w['np']->pay('cs_3', 'tx-late');
    eq(0, $w['pay']->reconcileNardopay());
    eq('failed', $w['pay']->order($a)['status']);
    eq('EXPIRED', $w['pay']->order($a)['last_status']);
    eq('pending', $w['pay']->order($b)['status'], 'older than a session can live: left to the webhook');
    $body = npEvent(['client_reference_id' => $a, 'checkout_session_id' => 'cs_2', 'transaction_id' => 'tx-a']);
    eq(200, $w['pay']->nardopayWebhook($body, hash_hmac('sha256', $body, 'npsec'), 'npsec'));
    eq('paid', $w['pay']->order($a)['status'], 'a late webhook still credits a failed order');
});
test('a Nardopay checkout closed after an hour is still credited if the session is paid', function () use ($alice) {
    $w = npWorld();
    $o = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay')['order'];
    $w['db']->run('UPDATE orders SET created_at = ? WHERE id = ?', [PlayMona\nowMs() - 90 * 60000, $o]);
    eq(1, PlayMona\Payments::expireStale($w['db']));
    eq('failed', $w['pay']->order($o)['status']);
    eq(0, $w['pay']->reconcileNardopay(), 'not paid yet');
    eq('TIMED_OUT', $w['pay']->order($o)['last_status'], 'still open on Nardopay: keep asking');
    $w['np']->pay($w['pay']->order($o)['link_id'], 'tx-late');
    eq(1, $w['pay']->reconcileNardopay());
    eq('paid', $w['pay']->order($o)['status']);
});
test('a Nardopay link deactivated in the dashboard is replaced once', function () use ($alice) {
    $w = npWorld();
    $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    $w['np']->deadLinks['L1'] = 409;
    $out = $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    eq(2, count($w['np']->links), 'a new link was made');
    eq(true, str_contains($out['checkoutUrl'], '/p/L'), $out['checkoutUrl']);
    $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay');
    eq(2, count($w['np']->links), 'and kept');
    $w['np']->down = true;
    throwsHttp(502, fn () => $w['pay']->checkout($alice, 'plus_week', null, null, 'nardopay'));
});
test('the return page finds the order when the provider adds its own query', function () {
    $w = npRoutes();
    $o = 'o_' . str_repeat('a', 24);
    $res = $w['routes']->handle(req('GET', '/checkout/return', ['query' => ['order' => $o . '?session_id=cs_1']]));
    eq('/play?payment=failed&order=' . $o, $res->location);
});
