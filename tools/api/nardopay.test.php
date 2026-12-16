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
