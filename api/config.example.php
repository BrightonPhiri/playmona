<?php
/*
 * PlayMona API settings. Copy this file and fill it in:
 *   - On the server: /home/user/web/playmona.com/private/config.php (outside the web root)
 *   - On your computer: api/config.local.php (git ignores it)
 * Never commit the filled-in copy.
 */
return [
    // The public address of the site, no trailing slash.
    'site_url' => 'https://playmona.com',

    'db' => [
        // Server: 'mysql:host=localhost;dbname=user_playmona;charset=utf8mb4'
        // Local tests: 'sqlite:' . __DIR__ . '/../tools/api/local.sqlite'
        'dsn' => 'mysql:host=localhost;dbname=user_playmona;charset=utf8mb4',
        'user' => 'user_playmona',
        'password' => '',
    ],

    'firebase' => [
        'project_id' => 'play-mona',
        'database_url' => 'https://play-mona-default-rtdb.firebaseio.com',
        // Firebase console > Project settings > Service accounts > Generate new private key.
        'service_account' => '/home/user/web/playmona.com/private/firebase-service-account.json',
    ],

    'linkwa' => [
        // Sandbox while testing; the live address once real payments start.
        'api_base' => 'https://sandbox.linkwa.co.zw/api/v1/third-party', // live: https://linkwa.co.zw/api/v1/third-party
        'api_key' => '',
        // Webhook signing secret from the Linkwa dashboard (webhook URL: https://playmona.com/api/linkwa/webhook).
        'signing_secret' => '',
    ],

    // Nardopay: what players outside Zimbabwe pay with (Zimbabwe keeps Linkwa; see
    // api/lib/PayRouting.php). There is no sandbox: every key takes real money.
    //
    // Setting it up:
    //   1. Nardopay dashboard: set your account (profile) currency to USD. Nardopay prices links
    //      in the account currency (KES if none is set), so with any other currency checkouts
    //      are refused and Finances shows why.
    //   2. Dashboard > Developer Tools > API Keys: create a key and paste it into api_key. It is
    //      shown only once, so copy it straight away.
    //   3. Dashboard > Developer Tools > Webhooks: set the webhook URL to
    //      https://playmona.com/api/nardopay/webhook and paste the signing secret into
    //      signing_secret. (The secret is not the API key.)
    //   4. Admin > Finances > Payment providers: Nardopay shows as set up. Test it with one real
    //      purchase as an admin, then switch it on for players.
    //
    // Leave api_key empty and Nardopay is never offered (Linkwa only). Filled in, it looks like:
    //   'nardopay' => [
    //       'api_base' => 'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1',
    //       'api_key' => '<the API key from step 2>',
    //       'signing_secret' => '<the signing secret from step 3>',
    //   ],
    'nardopay' => [
        // Nardopay's API address (from its docs). Only change it if Nardopay announces a new one.
        'api_base' => 'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1',
        'api_key' => '',
        'signing_secret' => '',
    ],

    // Who the invoices are from. address and tax_id are optional (leave them out to hide them).
    'business' => [
        'name' => 'PlayMona',
        'site' => 'playmona.com',
        'email' => 'support@playmona.com',
        // 'address' => '',
        // 'tax_id' => '',
    ],
    // Dates on invoices are shown in this time zone.
    'timezone' => 'Africa/Harare',

    // Players Engine runner (api/crew/runner.js). Quick Match starts it when it needs it.
    'crew' => [
        // Any long random string (e.g. `openssl rand -hex 32`). The runner sends it back to /api/internal/crew/*.
        'runner_secret' => '',
        // Full path to Node 18 or later if `node` is not on the web server's PATH.
        'node_path' => 'node',
        // Where the runner keeps its lock, config and log (not in the web root).
        // 'state_dir' => '/home/user/web/playmona.com/private/crew',
    ],

    // AI providers are added in the admin portal (AI). Their keys are encrypted with this key:
    // 32 random bytes, base64 (php -r 'echo base64_encode(random_bytes(32));').
    'ai' => [
        'secret_key' => '',
    ],

    // Games sold one at a time: id => name, price in cents and (optional) a picture for
    // Linkwa's payment page. Plus plan prices are set in the admin portal (Finances).
    'premium_games' => [
        // 'imposters' => ['name' => 'Imposters', 'cents' => 199, 'image' => '/assets/images/covers/imposters.webp'],
    ],
];
