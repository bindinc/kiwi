<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Webabo\HupApiConfigProvider;

final class PersonDetailService
{
    public function __construct(
        private readonly HupApiConfigProvider $configProvider,
        private readonly PersonSearchClient $personSearchClient,
        private readonly PersonSearchResultNormalizer $personSearchResultNormalizer,
        private readonly SubscriptionOrderNormalizer $subscriptionOrderNormalizer,
    ) {
    }

    /**
     * @return array<string, mixed>
     */
    public function getPerson(string|int $personId, string $credentialName, bool $loadMainAddress = false): array
    {
        $credential = $this->configProvider->getConfig()->getCredential($credentialName);
        $payload = $this->personSearchClient->getPerson($personId, $credential->name);
        if (isset($payload['rId']) && (string) $payload['rId'] !== (string) $personId) {
            throw new \RuntimeException('The source returned a different person');
        }
        if ($loadMainAddress) {
            try {
                $payload['contacts']['addresses'] = [$this->personSearchClient->getMainAddress((string) $personId, $credential->name)];
            } catch (\RuntimeException) {
                // A failed primary-address read must never validate an arbitrary secondary address.
                $payload['contacts']['addresses'] = [];
            }
        }
        $normalizedPerson = $this->personSearchResultNormalizer->normalizeDetailPerson($payload, $credential, (string) $personId);

        $normalizedPerson['subscriptions'] = [];
        $page = 0;
        try {
            do {
                $orders = $this->personSearchClient->getOrders($personId, $credential->name, $page);
                if (!is_array($orders['content'] ?? null) || ($orders['pageNumber'] ?? $page) !== $page) {
                    throw new \RuntimeException('Order page unavailable');
                }
                foreach ($orders['content'] as $order) {
                    if (!is_array($order) || (string) ($order['customer']['rId'] ?? $personId) !== (string) $personId) {
                        continue;
                    }
                    $normalizedPerson['subscriptions'][] = $this->subscriptionOrderNormalizer->overview(
                        $order, $credential, (string) $personId, $normalizedPerson['personNumber']
                    );
                }
                ++$page;
            } while ($page < ($orders['totalPages'] ?? 1) && [] !== $orders['content']);
            $normalizedPerson['ordersState'] = $page < ($orders['totalPages'] ?? 1) ? 'partial' : 'loaded';
        } catch (\RuntimeException) {
            $normalizedPerson['ordersState'] = $page > 0 ? 'partial' : 'unavailable';
        }

        return $normalizedPerson;
    }
}
