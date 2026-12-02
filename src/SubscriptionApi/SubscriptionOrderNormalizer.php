<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Webabo\HupApiCredential;

final class SubscriptionOrderNormalizer
{
    /**
     * @param array<string, mixed> $ordersPayload
     * @return list<array<string, mixed>>
     */
    public function normalizeOrders(array $ordersPayload, HupApiCredential $credential): array
    {
        $content = $ordersPayload['content'] ?? null;
        if (!\is_array($content)) {
            return [];
        }

        $normalizedSubscriptions = [];

        foreach ($content as $rawOrder) {
            if (!\is_array($rawOrder)) {
                continue;
            }

            $normalizedSubscriptions[] = $this->normalizeOrder($rawOrder, $credential);
        }

        return $normalizedSubscriptions;
    }

    /**
     * @param array<string, mixed> $rawOrder
     * @return array<string, mixed>
     */
    public function normalizeOrder(array $rawOrder, HupApiCredential $credential): array
    {
        $orderId = $this->normalizeNullableString($rawOrder['rId'] ?? null)
            ?? $this->normalizeNullableString($rawOrder['orderNumber'] ?? null)
            ?? '';
        $divisionId = $this->normalizeNullableString($rawOrder['division']['rId'] ?? null);
        $mandant = $credential->mandant ?? $divisionId ?? '';
        $startDate = $this->normalizeDateString($rawOrder['activeFrom'] ?? null)
            ?? $this->normalizeDateString($rawOrder['orderStartDate'] ?? null)
            ?? '';
        $activeTo = $this->normalizeDateString($rawOrder['activeTo'] ?? null);
        $orderEndDate = $this->normalizeDateString($rawOrder['orderEndDate'] ?? null);
        $terminationDate = $this->normalizeDateString($rawOrder['termination']['terminationDate'] ?? null);
        // An open-ended activity period must not hide an earlier order end or termination.
        $endDates = array_filter([$activeTo, $orderEndDate, $terminationDate]);
        $endDate = [] !== $endDates ? min($endDates) : null;
        $lastEdition = $endDate ?? $startDate;
        $status = $this->resolveSubscriptionStatus($endDate, null !== $terminationDate);

        return [
            'id' => $this->normalizeId($orderId),
            'orderId' => $orderId,
            'orderNumber' => $this->normalizeNullableString($rawOrder['orderNumber'] ?? null) ?? '',
            'magazine' => $this->normalizeNullableString($rawOrder['orderItem']['product']['name'] ?? null)
                ?? $this->normalizeNullableString($rawOrder['orderItem']['product']['description'] ?? null)
                ?? 'Onbekend magazine',
            'startDate' => $startDate,
            'endDate' => $endDate ?? '',
            'lastEdition' => $lastEdition,
            'status' => $status,
            'credentialKey' => $credential->name,
            'credentialTitle' => $credential->title ?? '',
            'mandant' => $mandant,
            'divisionId' => $divisionId,
            'sourceSystem' => 'subscription-api',
        ];
    }

    /** Detail-only fields. Search summaries retain their existing response and classification. */
    public function overview(array $order, HupApiCredential $credential, string $personId, string $personNumber): array
    {
        $subscription = $this->normalizeOrder($order, $credential);
        $item = $order['orderItem'] ?? [];
        $product = $item['product'] ?? [];
        $billing = $order['billing'] ?? [];
        $code = $this->normalizeNullableString($product['name'] ?? null);
        // Older responses also use name for the full publication title.
        $titleCode = $code && preg_match('/^[A-Z0-9_-]+$/D', $code) ? $code : null;
        $title = $this->normalizeNullableString($product['description'] ?? null) ?? ($titleCode ? null : $code);
        $payerId = $this->normalizeNullableString($billing['payer']['rId'] ?? null);

        $payerNumber = $this->normalizeNullableString($billing['payer']['personNumber'] ?? null);
        $isOwnAccount = null !== $payerId ? $payerId === $personId : (null !== $payerNumber && $payerNumber === $personNumber);
        $subscription['startDate'] = $this->normalizeDateString($order['orderStartDate'] ?? null) ?? $subscription['startDate'];
        $effectiveFrom = max($subscription['startDate'], $this->normalizeDateString($order['activeFrom'] ?? null) ?? '');
        if ('active' === $subscription['status']) {
            $today = (new \DateTimeImmutable('today', new \DateTimeZone('Europe/Amsterdam')))->format('Y-m-d');
            if ('' === $effectiveFrom) $subscription['status'] = 'unknown';
            if ($effectiveFrom > $today) $subscription['status'] = 'future';
        }

        return $subscription + [
            'periodStartDate' => $effectiveFrom,
            'titleCode' => $titleCode,
            'fullTitle' => $title,
            'kind' => $titleCode ? (\App\Service\SubscriptionStartDates::isMembership($titleCode) ? 'membership' : 'guide') : null,
            ...self::displayTerms($order),
            'priceGroup' => $billing['price']['name'] ?? null,
            'terminationReason' => $order['termination']['type']['name'] ?? null,
            'terminationReasonDescription' => $order['termination']['type']['description'] ?? null,
            'terminationDate' => $this->normalizeDateString($order['termination']['terminationDate'] ?? null),
            'payer' => $isOwnAccount ? 'self' : $payerNumber,
            'conversionType' => $item['conversion']['conversionType']['name'] ?? null,
            'conversionDate' => $this->normalizeDateString($item['conversion']['conversionDate'] ?? null),
            'sequelOrderId' => $this->normalizeNullableString($order['linkedOrders']['sequel']['id'] ?? null),
            'historyOrderId' => $this->normalizeNullableString($order['rId'] ?? null),
        ];
    }

    /** Display fields shared by the current order and its historical revisions. */
    public static function displayTerms(array $order): array
    {
        $item = $order['orderItem'] ?? [];
        $billing = $order['billing'] ?? [];
        $commitment = $item['commitment']['type'] ?? [];
        $calculation = $order['termination']['calculationType'] ?? [];

        return [
            'subscriptionType' => $item['subscriptionType']['name'] ?? null,
            'subscriptionTypeDescription' => $item['subscriptionType']['description'] ?? null,
            'paymentMethod' => $billing['paymentMethod']['name'] ?? null,
            'paymentMethodDescription' => $billing['paymentMethod']['description'] ?? null,
            'invoiceFrequency' => $billing['invoiceMethod']['name'] ?? null,
            'invoiceFrequencyDescription' => $billing['invoiceMethod']['description'] ?? null,
            'commitmentCode' => $commitment['name'] ?? null,
            'commitmentDescription' => $commitment['description'] ?? null,
            'terminationCalculation' => $calculation['name'] ?? null,
            'terminationCalculationDescription' => $calculation['description'] ?? null,
        ];
    }

    private function resolveSubscriptionStatus(?string $endDate, bool $hasTermination): string
    {
        if (null === $endDate) {
            return 'active';
        }

        $today = (new \DateTimeImmutable('today'))->format('Y-m-d');
        if ($endDate >= $today) {
            return 'active';
        }

        return $hasTermination ? 'cancelled' : 'ended';
    }

    private function normalizeNullableString(mixed $value): ?string
    {
        if (!\is_string($value)) {
            return null;
        }

        $normalized = trim($value);

        return '' !== $normalized ? $normalized : null;
    }

    private function normalizeDateString(mixed $value): ?string
    {
        $normalized = $this->normalizeNullableString($value);
        if (null === $normalized) {
            return null;
        }

        try {
            return (new \DateTimeImmutable($normalized))->format('Y-m-d');
        } catch (\Exception) {
            return null;
        }
    }

    /**
     * @return int|string
     */
    private function normalizeId(string $identifier): int|string
    {
        if (preg_match('/^\d+$/', $identifier)) {
            return (int) $identifier;
        }

        return $identifier;
    }
}
