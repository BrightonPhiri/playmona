# Nardopay payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players outside Zimbabwe pay with Nardopay (Linkwa optional); Zimbabweans keep Linkwa; every order is credited once.

**Architecture:** A second gateway client (`Nardopay`) beside `Linkwa`; `Payments` takes both and branches on `orders.provider`. `PayRouting` turns the Cloudflare country, admin flag and provider switches into the allowed options. The Plus page asks `/api/catalog` for the options and sends the chosen `provider` with checkout.

**Tech Stack:** Dependency-free PHP 8.3 (`api/`), SQLite in tests / MariaDB live, vanilla ES5 (`js/`).

**Spec:** `docs/superpowers/specs/2026-12-16-nardopay-payments-design.md`

## Global Constraints

- Prices stay USD; a Nardopay link whose `currency` is not the order currency is refused.
- Nardopay API base default `https://mczqwqsvumfsneoknlep.supabase.co/functions/v1`; `Authorization: Bearer`.
- Country `ZW` -> Linkwa only; any other or missing country -> Nardopay first, Linkwa allowed. Admins: both.
- Switches: Linkwa on by default, Nardopay off by default (admins can still use it).
- Nardopay orders are mode `live`.
- No new dependencies; `php tools/api/test.php` stays all-green.

## Review Focus

- A ZW player posting `provider: nardopay` by hand -> 403, no order saved. (Task 3 test)
- Nardopay account in KES -> checkout fails 502, admin sees the currency reason. (Task 2 test)
- Webhook for a session of another order, or wrong amount -> nothing credited. (Task 2 test)
- Nardopay not configured (no `nardopay.api_key`) -> option absent even for admins, Linkwa still works. (Task 3 test)
- Linkwa webhook must not credit a Nardopay order sharing nothing but a link_id shape. (Task 2 test)

---

### Task 1: Nardopay client and PayRouting

**Files:** Create `api/lib/Nardopay.php`, `api/lib/PayRouting.php`; modify `api/lib/bootstrap.php` (class list), `api/config.example.php`; test `tools/api/test.php`.

**Interfaces – Produces:**
- `interface NardopayGateway { createLink(array $product, int $cents, string $currency, string $webhookUrl, ?string $imageUrl): array /* link_code, currency */; createSession(string $linkCode, array $order, string $email, ?string $name, string $successUrl, string $cancelUrl): array /* id, url */; session(string $id): array; }`
- `class Nardopay implements NardopayGateway` (`__construct(string $apiBase, string $apiKey, HttpClient $http = new HttpClient())`), errors as `RuntimeException("Nardopay … failed (status) message")`.
- `PayRouting::options(?string $country, bool $isAdmin, array $enabled /* linkwa,nardopay => bool */, array $configured): array` -> `['country'=>?string,'options'=>string[],'default'=>?string]`.
- `PayRouting::loadSwitches(Db): array`, `PayRouting::saveSwitches(Db, array, string $adminUid): array` (settings row `payment_providers`; defaults linkwa true, nardopay false).

- [ ] Tests: `routing: Zimbabwe gets Linkwa only, others Nardopay first, admins both, switched-off and unconfigured drop out`; `nardopay client sends the documented fields` (fake HttpClient asserts path `/create-checkout-session`, `client_reference_id`, `customer.email`, bearer header).
- [ ] Implement, run `php tools/api/test.php`, commit.

### Task 2: Payments with two providers

**Files:** Modify `api/lib/Payments.php`, `api/lib/Db.php` (`ALTER TABLE orders ADD COLUMN provider VARCHAR(12) NULL`), `api/cron.php`; test `tools/api/test.php` (`FakeNardopay`).

**Interfaces – Consumes:** Task 1. **Produces:**
- `Payments::__construct(..., PaymentGateway $gateway, string $siteUrl, ?NardopayGateway $nardopay = null)`
- `checkout(AuthUser, string $productId, ?string $origin, ?string $buyerName, string $provider = 'linkwa'): array`
- `confirmReturn(string $orderId, string $shortUrl, string $reference): string` (branches on provider)
- `nardopayWebhook(string $rawBody, ?string $signature, string $secret): int`
- `reconcileNardopay(int $max = 40): int`
- `publicOrder` adds `provider`.

- [ ] Tests: `nardopay checkout reuses one link per plan and price, makes a session per order`; `nardopay checkout refuses a link in another currency and says why`; `nardopay return page credits once when the session has a transaction`; `nardopay webhook: bad signature 401, good one credits, wrong order/amount/session credit nothing`; `cron reads pending nardopay sessions`; `the Linkwa webhook ignores nardopay orders`.
- [ ] Implement (link cache in settings `nardopay_links`, key `product|cents|currency`), run tests, commit.

### Task 3: Routes and config wiring

**Files:** Modify `api/lib/Routes.php`; test `tools/api/test.php`.

- [ ] `App::nardopay(): ?NardopayGateway` (null when `nardopay.api_key` empty), passed to `Payments`.
- [ ] `GET /catalog` adds `pay` from `PayRouting::options(cf-ipcountry, false, …)`.
- [ ] `POST /checkout` reads `provider` (default = routing default); refuses with 403 `provider` if not in options for (country, isAdmin).
- [ ] `POST /nardopay/webhook` (header `x-nardopay-signature`, secret `nardopay.signing_secret`).
- [ ] `GET|POST /admin/providers` (switches + configured flags).
- [ ] Tests: `catalog tells Zimbabwe Linkwa and Kenya Nardopay`; `checkout refuses Nardopay for Zimbabwe unless admin`; `admin provider switches: admins only`. Commit.

### Task 4: App and admin

**Files:** Modify `js/plus.js`, `js/admin/finance.js`, `js/admin/pages.js` (copy), `privacy.html`, `terms.html`, `refunds.html`.

- [ ] Plus page: choice line when `options.length > 1`, stored in `FF.Storage 'payProvider'`; `buy()` sends `provider`; how-to line per provider.
- [ ] Finances: "Payment providers" card (two switches, configured or not), order details show provider; Linkwa-only wording made general.
- [ ] Legal pages name Nardopay.
- [ ] Verify in the preview (admin Plus page shows the choice), commit.
