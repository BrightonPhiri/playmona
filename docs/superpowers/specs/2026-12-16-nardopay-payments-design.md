# Nardopay next to Linkwa, picked by country

Approved by Brighton on 2026-12-16.

## Why

PlayMona only takes payments through Linkwa, which suits Zimbabwe (EcoCash, InnBucks, OneMoney, Omari,
SmileCash, Visa, Mastercard). Players elsewhere need a provider that sells across Africa and beyond.
Nardopay is that provider: hosted checkout with cards, mobile money and bank methods per market.

## What players get

- **Zimbabwe** (Cloudflare's `CF-IPCountry` is `ZW`): Linkwa only, exactly as today.
- **Every other country**, and when the country is unknown: Nardopay first, with a small
  "Pay with Linkwa instead" link. The choice is remembered on the device.
- **Admins** can pick either one anywhere, so Brighton can test Nardopay from Zimbabwe.

## Goals, non-goals, anti-goals

- Goal: a non-Zimbabwean player buys a Plus pass or a game with Nardopay and gets it once, the same way
  a Linkwa buyer does today (invoice, history, admin Finances).
- Non-goal: prices in other currencies. Everything stays in US dollars.
- Non-goal: Nardopay subscriptions. Plus stays a prepaid pass.
- Anti-goal: a player paying the wrong amount. If the Nardopay account currency is not USD, checkout
  refuses and the admin sees why, instead of charging $4.99 as 4.99 KES.
- Anti-goal: crediting twice, or crediting on a browser redirect alone.

## Facts from the Nardopay docs (read 2026-12-16)

- API base `https://mczqwqsvumfsneoknlep.supabase.co/functions/v1`, `Authorization: Bearer <key>`.
  There is no sandbox server; `simulate-checkout` records a test payment but sends no webhook.
- `POST /create-payment-link-api` makes a link (`link_type: payment`, `product_name`, `amount_mode: fixed`,
  `amount`, `image_url`, `webhook_url`, `metadata`). The price is in the **account currency**; the request
  `currency` is only a fallback (default KES). The reply has `link_code`, `url`, `currency`.
- `POST /create-checkout-session` makes a single-use checkout for one buyer from a fixed-price link:
  `link_code`, `customer {email, name}`, `client_reference_id` (our order id), `customer_id` (uid),
  `metadata`, `success_url`, `cancel_url`, `expires_in_minutes` (30–1440). Reply: `id` (`cs_…`), `url`.
- `GET /create-checkout-session?id=cs_…` reads it; once paid it includes `transaction_id`.
- Webhook: `X-NardoPay-Signature` = hex HMAC-SHA256 of the raw body with the signing secret.
  `payment.completed` / `payment.failed` carry `transaction_id`, `amount`, `currency`, `status`,
  `checkout_session_id`, `client_reference_id`, `customer_id`, `metadata`. Up to four tries.
- No list of transactions, no balance, no idempotency key.

## Approaches considered

1. **One reused link per plan + one checkout session per order (chosen).** Sessions give each order its
   own address, carry our order id into the webhook, prefill the buyer, and can be read back to check
   payment, which gives the same three confirmations Linkwa has (return page, webhook, cron).
2. A new payment link per order. Simpler, but links cannot be read back (no status call), so a missed
   webhook would leave the order stuck, and the Nardopay dashboard fills with one link per purchase.
3. The Nardopay widget in the page. Needs a link code anyway, and the callback is not proof of payment;
   it adds an iframe to the app for no gain over the hosted page.

## Design

Server (PHP, `api/`):

- `api/lib/Nardopay.php`: `NardopayGateway` interface + `Nardopay` client: `createLink`, `createSession`,
  `session`. Tests use a fake.
- `orders.provider` column (`linkwa` | `nardopay`, NULL = linkwa for old orders). The session id goes in
  `link_id`, its address in `checkout_url`.
- Reused links are kept in the `settings` table (`nardopay_links`), keyed by product, price and currency,
  so a price change makes a new link. A link whose currency is not the order currency is refused
  (checkout fails with "Nardopay account currency is KES, not USD", shown to admins as "Why it failed").
- `PayRouting` decides the options: country `ZW` -> `[linkwa]`; otherwise `[nardopay, linkwa]`.
  Admins get both. A provider switched off or not configured drops out; if nothing is left, checkout says
  payments are unavailable.
- Admin switches in the `settings` table (`payment_providers`): Linkwa on by default, **Nardopay off by
  default** (admins can still use it), so it can be tested with a real small payment before players see it.
- `POST /api/checkout` takes `provider`; the server checks it is allowed for the player's country.
  `GET /api/catalog` adds `pay: {country, options, default}` for the Plus page.
- Confirmation, all through `Payments::markPaid` (credits once):
  - return page `/api/checkout/return?order=…` reads the session; paid when it has a `transaction_id`.
  - `POST /api/nardopay/webhook` checks the signature, matches `client_reference_id` + session id to the
    order, checks amount and currency.
  - cron reads sessions of Nardopay orders still pending (younger than a day, at most 40 per run).
- Nardopay orders are `live` mode (there is no sandbox), so they get PM- invoice numbers.

App:

- Plus page: a "Paying with Nardopay · Pay with Linkwa instead" line above the plans when there is a
  choice; the "How paying works" line names the chosen provider's methods. Game unlock buttons use the
  same choice.
- Admin Finances: a "Payment providers" card with the two switches and whether each is configured;
  order details show the provider; wording no longer says Linkwa only.
- Privacy, terms and refunds pages name Nardopay next to Linkwa.

Config (`config.php`): `nardopay => [api_base, api_key, signing_secret]`. Webhook address to set on
Nardopay: `https://playmona.com/api/nardopay/webhook`.

## Left to the builder

- Exact copy for the choice line and admin card.
- How many cron session reads per run (40 is the starting cap).

## Before going live (Brighton)

1. Set the Nardopay account currency to **USD**.
2. Create an API key and copy the webhook signing secret into the server `config.php`.
3. Buy the cheapest plan once as an admin with Nardopay, check it is credited, then switch Nardopay on.
