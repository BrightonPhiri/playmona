<?php
declare(strict_types=1);

namespace PlayMona;

/** Nardopay answered with an error status (e.g. 404 LINK_NOT_FOUND, 409 LINK_INACTIVE). */
class NardopayError extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

/** What the payment code needs from Nardopay. The tests swap in a fake. */
interface NardopayGateway
{
    /**
     * A reusable fixed-price payment link for one product. Nardopay prices it in the account's
     * own currency, so the caller must check the returned currency.
     * Returns ['link_code' => ..., 'currency' => ...].
     */
    public function createLink(array $product, int $cents, string $currency, string $webhookUrl, ?string $imageUrl): array;

    /** A single-use checkout for one order on that link. Returns ['id' => 'cs_…', 'url' => ...]. */
    public function createSession(string $linkCode, array $order, string $email, ?string $name, string $successUrl, string $cancelUrl): array;

    /** The checkout session as Nardopay sees it; has transaction_id once paid. */
    public function session(string $id): array;
}

/**
 * Nardopay API client. Docs: https://nardopay.com/docs (openapi.json). There is no sandbox:
 * every key takes real money, so orders made through it are 'live'.
 */
class Nardopay implements NardopayGateway
{
    public const DEFAULT_BASE = 'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1';
    private const SESSION_MINUTES = 120;

    public function __construct(
        private string $apiBase,
        private string $apiKey,
        private HttpClient $http = new HttpClient()
    ) {}

    public function createLink(array $product, int $cents, string $currency, string $webhookUrl, ?string $imageUrl): array
    {
        $body = [
            'link_type' => 'payment',
            'product_name' => (string) $product['name'],
            'amount_mode' => 'fixed',
            'amount' => round($cents / 100, 2),
            'currency' => $currency,
            'description' => 'PlayMona: ' . $product['name'],
            'webhook_url' => $webhookUrl,
            'metadata' => ['product' => (string) $product['id']],
        ];
        if ($imageUrl) $body['image_url'] = $imageUrl;
        $data = $this->call('POST', '/create-payment-link-api', $body);
        if (empty($data['link_code'])) throw new \RuntimeException('Nardopay did not return a link code.');
        return ['link_code' => (string) $data['link_code'], 'currency' => strtoupper((string) ($data['currency'] ?? ''))];
    }

    public function createSession(string $linkCode, array $order, string $email, ?string $name, string $successUrl, string $cancelUrl): array
    {
        $customer = ['email' => $email];
        if ($name !== null && trim($name) !== '') $customer['name'] = $name;
        $data = $this->call('POST', '/create-checkout-session', [
            'link_code' => $linkCode,
            'customer' => $customer,
            'client_reference_id' => (string) $order['id'],
            'customer_id' => (string) $order['uid'],
            'metadata' => ['order_id' => (string) $order['id']],
            'success_url' => $successUrl,
            'cancel_url' => $cancelUrl,
            'expires_in_minutes' => self::SESSION_MINUTES,
        ]);
        if (empty($data['id']) || empty($data['url'])) throw new \RuntimeException('Nardopay did not return a checkout address.');
        return ['id' => (string) $data['id'], 'url' => (string) $data['url']];
    }

    public function session(string $id): array
    {
        return $this->call('GET', '/create-checkout-session?id=' . rawurlencode($id));
    }

    private function call(string $method, string $path, ?array $body = null): array
    {
        [$status, $data] = $this->http->request(
            $method,
            rtrim($this->apiBase, '/') . $path,
            [
                'Authorization: Bearer ' . $this->apiKey,
                'Accept: application/json',
                'Content-Type: application/json',
            ],
            $body === null ? null : json_encode($body),
            30
        );
        if ($status < 200 || $status >= 300 || !is_array($data)) {
            $message = is_array($data) ? trim(($data['error'] ?? '') . ' ' . ($data['message'] ?? '')) : '';
            throw new NardopayError($status, "Nardopay $method " . strtok($path, '?') . " failed ($status) $message");
        }
        return $data;
    }
}
