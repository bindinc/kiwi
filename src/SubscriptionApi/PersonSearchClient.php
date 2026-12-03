<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Webabo\HupApiConfigProvider;
use App\Webabo\WebaboAccessTokenProvider;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

final class PersonSearchClient
{
    // Webabo GET /complaints/reasons, verified across all ten configured profiles on 2026-12-03.
    private const COMPLAINT_REASONS = [
        'NB' => 'Niet ontvangen',
        'MA' => 'Misdruk adres',
        'MG' => 'Misdruk gids',
        'BG' => 'Beschadigde gids',
    ];

    public function __construct(
        private readonly HupApiConfigProvider $configProvider,
        private readonly WebaboAccessTokenProvider $accessTokenProvider,
        private readonly HttpClientInterface $httpClient,
    ) {
    }

    /**
     * @param array<string, scalar|null> $queryParameters
     * @return array<string, mixed>
     */
    public function search(array $queryParameters, ?string $credentialName = null): array
    {
        $credential = $this->configProvider->getConfig()->getCredential($credentialName);

        return $this->requestJson(
            $credential->name,
            $this->buildSearchUrl($this->normalizeQueryParameters($queryParameters)),
            'personsearch',
            false,
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function getPerson(string|int $personId, ?string $credentialName = null, ?string $validityDate = null): array
    {
        $credential = $this->configProvider->getConfig()->getCredential($credentialName);
        $url = $this->buildPersonUrl((string) $personId);
        if (null !== $validityDate) {
            $url .= '?'.http_build_query(['validitydate' => $validityDate]);
        }

        return $this->requestJson($credential->name, $url, 'person detail', false);
    }

    /**
     * @return array<string, mixed>
     */
    public function getOrders(string|int $customerPersonId, ?string $credentialName = null, int $page = 0): array
    {
        $credential = $this->configProvider->getConfig()->getCredential($credentialName);

        return $this->requestJson(
            $credential->name,
            $this->buildOrdersUrl((string) $customerPersonId, $page),
            'orders',
            false,
        );
    }

    /** Only expose order history after verifying its current customer with the same credential. */
    public function getOrderHistory(string $personId, string $credentialName, string $orderId, string $section, int $page): array
    {
        if (!in_array($section, ['revisions', 'complaints', 'intermissions'], true)) {
            throw new \InvalidArgumentException('Unknown order history section');
        }

        $base = rtrim($this->resolvePpaBaseUrl(), '/').'/public/orders/'.rawurlencode($orderId);
        $order = $this->requestJson($credentialName, $base, 'order detail', false);
        if (($order['rId'] ?? null) !== $orderId || ($order['customer']['rId'] ?? null) !== $personId) {
            throw new SubscriptionApiResponseException('Order not available for this customer', 404);
        }

        $result = $this->requestJson($credentialName, $base.'/'.$section.'?'.http_build_query(['page' => $page, 'pagesize' => 20]), 'order history', false);
        if (!is_array($result['content'] ?? null)) {
            throw new \RuntimeException('History list missing');
        }

        $items = [];
        foreach ($result['content'] as $entry) {
            if (!is_array($entry)) continue;
            if ('revisions' === $section) {
                if (($entry['customer']['rId'] ?? null) !== $personId) continue;
                $items[] = [
                    'start' => $entry['activeFrom'] ?? null, 'end' => $entry['activeTo'] ?? null,
                    'label' => $entry['orderItem']['product']['description'] ?? $entry['orderItem']['product']['name'] ?? null,
                    'type' => $entry['orderItem']['subscriptionType']['name'] ?? null,
                    ...SubscriptionOrderNormalizer::displayTerms($entry),
                    'priceGroup' => $entry['billing']['price']['name'] ?? null,
                ];
            } else {
                $complaint = 'complaints' === $section;
                $items[] = [
                    'start' => $entry['startDate'] ?? null, 'end' => $entry['endDate'] ?? null,
                    'label' => $complaint ? self::complaintLabel($entry)
                        : ($entry['intermissionType']['description'] ?? null),
                    'memo' => $complaint ? ($entry['memo']['text'] ?? null) : ($entry['memo'] ?? null),
                ];
            }
        }
        return ['items' => $items, 'hasMore' => $page + 1 < ($result['totalPages'] ?? 1)];
    }

    private static function complaintLabel(array $entry): ?string
    {
        $type = $entry['complaintType'] ?? [];
        $reason = $entry['reason'] ?? [];
        $code = trim($type['name'] ?? '');
        $description = trim($type['description'] ?? '');
        $category = trim($reason['description'] ?? '');

        if ('' === $code && '' === $description) {
            $code = trim($reason['name'] ?? '') ?: $category;
        }
        if ('' === $description || 0 === strcasecmp($description, $code)) {
            $description = self::COMPLAINT_REASONS[strtoupper($code)] ?? '';
        }

        $parts = [];
        foreach ([$code, $description, $category] as $part) {
            if ('' !== $part) {
                $parts[mb_strtolower($part)] ??= $part;
            }
        }

        return [] === $parts ? null : implode(' · ', $parts);
    }

    public function getMarketingPreferences(string $personId, string $credentialName): array
    {
        return MarketingPreferences::forDate($this->getAdditionalData($personId, $credentialName), MarketingPreferences::today());
    }

    public function getAdditionalData(string $personId, string $credentialName): array
    {
        $url = $this->buildPersonUrl($personId).'/additionaldata';
        $attributes = [];
        $page = 0;
        $totalPages = null;
        do {
            $query = http_build_query(['page' => $page, 'pagesize' => 10]);
            $result = $this->requestJson($credentialName, $url.'?'.$query, 'marketing preferences', false);
            $totalPages ??= $result['totalPages'] ?? null;
            $samePage = ($result['pageNumber'] ?? null) === $page && ($result['totalPages'] ?? null) === $totalPages;
            $entries = $result['content'] ?? null;
            $validEntries = is_array($entries) && array_is_list($entries);
            if (!$samePage || !is_int($totalPages) || $totalPages < 0 || !$validEntries) {
                throw new \RuntimeException('Incomplete additional data for marketing preferences.');
            }
            if ([] === $entries && $page + 1 < $totalPages) {
                throw new \RuntimeException('Missing page of additional data for marketing preferences.');
            }
            array_push($attributes, ...$entries);
            ++$page;
        } while ($page < $totalPages);

        return $attributes;
    }

    public function getMainAddress(string $personId, string $credentialName): array
    {
        return $this->requestJson($credentialName, $this->buildPersonUrl($personId).'/contacts/addresses/0', 'main address', false);
    }

    public function updateMainAddress(string $personId, string $credentialName, array $address): void
    {
        // This legacy path cannot bypass the protected writer's activation requirements.
        throw new \App\Http\ApiProblemException(409, 'upstream_concurrency_unverified',
            'Address writes require verified atomic upstream version control.');
    }

    private function buildPersonUrl(string $personId): string
    {
        $normalizedPersonId = trim($personId);
        if ('' === $normalizedPersonId) {
            throw new \RuntimeException('Subscription API person detail vereist een niet-lege personId.');
        }

        return sprintf(
            '%s/public/persons/%s',
            rtrim($this->resolvePpaBaseUrl(), '/'),
            rawurlencode($normalizedPersonId),
        );
    }

    private function buildOrdersUrl(string $customerPersonId, int $page): string
    {
        $normalizedCustomerPersonId = trim($customerPersonId);
        if ('' === $normalizedCustomerPersonId) {
            throw new \RuntimeException('Subscription API orders vereist een niet-lege customerPersonId.');
        }

        return sprintf(
            '%s/public/orders?%s',
            rtrim($this->resolvePpaBaseUrl(), '/'),
            http_build_query([
                'page' => $page,
                'pagesize' => 500,
                'customerPersonId' => $normalizedCustomerPersonId,
            ]),
        );
    }

    private function requestJson(string $credentialName, string $url, string $operationLabel, bool $isRetry, string $method = 'GET', ?array $body = null): array
    {
        $accessToken = $this->accessTokenProvider->getAccessToken($credentialName);

        try {
            $response = $this->httpClient->request($method, $url, [
                'headers' => [
                    'Accept' => 'application/json',
                    ...($body !== null ? ['Content-Type' => 'application/merge-patch+json'] : []),
                    'Authorization' => sprintf('Bearer %s', $accessToken),
                ],
                'timeout' => 15.0,
                'max_duration' => 15.0,
                'max_redirects' => 0,
                ...($body !== null ? ['json' => $body] : []),
            ]);
        } catch (TransportExceptionInterface $exception) {
            throw new SubscriptionApiResponseException(sprintf(
                'Subscription API %s voor credential "%s" mislukte door een transportfout.',
                $operationLabel,
                $credentialName,
            ), 0, $exception);
        }

        $statusCode = $response->getStatusCode();
        if (401 === $statusCode && !$isRetry) {
            $this->accessTokenProvider->invalidateCachedToken($credentialName);

            return $this->requestJson($credentialName, $url, $operationLabel, true, $method, $body);
        }

        $payload = json_decode($response->getContent(false), true);
        if (200 !== $statusCode || !\is_array($payload)) {
            throw new SubscriptionApiResponseException(sprintf(
                'Subscription API %s endpoint voor credential "%s" gaf een onbruikbaar antwoord terug (HTTP %d).',
                $operationLabel,
                $credentialName,
                $statusCode,
            ), $statusCode);
        }

        return $payload;
    }

    /**
     * @param array<string, scalar> $queryParameters
     */
    private function buildSearchUrl(array $queryParameters): string
    {
        $url = rtrim($this->resolvePpaBaseUrl(), '/').'/public/personsearch';

        if ([] === $queryParameters) {
            return $url;
        }

        return sprintf('%s?%s', $url, http_build_query($queryParameters));
    }

    private function resolvePpaBaseUrl(): string
    {
        $ppaBaseUrl = trim((string) ($this->configProvider->getConfig()->ppaBaseUrl ?? ''));
        if ('' === $ppaBaseUrl) {
            throw new \RuntimeException('Subscription API ppa_base_url ontbreekt in de client secrets configuratie.');
        }

        return $ppaBaseUrl;
    }

    /**
     * @param array<string, scalar|null> $queryParameters
     * @return array<string, scalar>
     */
    private function normalizeQueryParameters(array $queryParameters): array
    {
        $normalized = [];

        foreach ($queryParameters as $name => $value) {
            $normalizedName = trim((string) $name);
            if ('' === $normalizedName || null === $value) {
                continue;
            }

            if (\is_string($value)) {
                $trimmedValue = trim($value);
                if ('' === $trimmedValue) {
                    continue;
                }

                $normalized[$normalizedName] = $trimmedValue;
                continue;
            }

            if (\is_bool($value) || \is_int($value) || \is_float($value)) {
                $normalized[$normalizedName] = $value;
            }
        }

        return $normalized;
    }
}
