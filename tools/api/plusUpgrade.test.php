<?php
/* Plus is upgrade-only while it runs: the plan bought shows as active, shorter or equal plans
   cannot be bought, longer ones add their days on top. Run by test.php. */
declare(strict_types=1);

use PlayMona\AuthUser;

echo "\nPlus upgrades\n";

function paidPlan(array $w, AuthUser $user, string $product): void
{
    buy($w, $user, $product);
}

test('the current plan is the longest plan bought while Plus has kept running', function () use ($alice) {
    $w = world();
    eq(0, $w['store']->currentPlusDays('alice'), 'no Plus');
    paidPlan($w, $alice, 'plus_week');
    eq(7, $w['store']->currentPlusDays('alice'));
    paidPlan($w, $alice, 'plus_month');
    eq(30, $w['store']->currentPlusDays('alice'), 'upgraded');
});
test('a plan from a run that ended does not count; admin gifts are no plan', function () use ($alice) {
    $w = world();
    paidPlan($w, $alice, 'plus_month');
    $w['db']->run("UPDATE grants SET created_at = ? WHERE uid = 'alice'", [PlayMona\nowMs() - 40 * 86400000]);
    $w['db']->transaction(fn () => $w['store']->recompute('alice'));
    eq(0, $w['store']->currentPlusDays('alice'), 'the month ran out');
    paidPlan($w, $alice, 'plus_day');
    eq(1, $w['store']->currentPlusDays('alice'), 'a new run starts with the day');
    $w['db']->transaction(fn () => $w['store']->grant('alice', ['kind' => 'plus', 'days' => 365], 'admin', null, 'boss', 'gift'));
    eq(1, $w['store']->currentPlusDays('alice'), 'the gift adds time but is no plan');
});
test('checkout refuses the same or a shorter plan while Plus runs, and lets longer ones add on top', function () use ($alice) {
    $w = world();
    paidPlan($w, $alice, 'plus_week');
    $before = $w['store']->get('alice')['plusUntil'];
    throwsHttp(409, fn () => $w['pay']->checkout($alice, 'plus_week'));
    throwsHttp(409, fn () => $w['pay']->checkout($alice, 'plus_day'));
    eq(true, isset($w['pay']->checkout($alice, 'game_imposter')['order']), 'games are not plans');
    paidPlan($w, $alice, 'plus_month');
    $added = ($w['store']->get('alice')['plusUntil'] - $before) / 86400000;
    eq(true, abs($added - 30) < 0.01, 'the month is added on top of the week: ' . $added);
});
test('/me says which plan is active', function () {
    $w = world();
    eq(null, $w['routes']->handle(req('GET', '/me', ['token' => idToken()]))->body['plusPlan']);
    buy($w, new AuthUser('user1', 'password', 'p@example.com', 'P'), 'plus_month');
    $me = $w['routes']->handle(req('GET', '/me', ['token' => idToken()]))->body;
    eq('plus_month', $me['plusPlan']);
    eq(30, $me['plusPlanDays']);
});
