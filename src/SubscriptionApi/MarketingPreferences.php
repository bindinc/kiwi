<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Http\ApiProblemException;

final class MarketingPreferences
{
    private const CHANNELS = ['5005' => 'phone', '5006' => 'email', '5007' => 'post'];

    /** Only unambiguous, currently effective Optin values represent a known preference. */
    public static function forDate(array $attributes, string $today): array
    {
        $choices = [];
        foreach ($attributes as $attribute) {
            $id = $attribute['rId'] ?? null;
            $channel = is_string($id) || is_int($id) ? (self::CHANNELS[$id] ?? null) : null;
            if (null === $channel) continue;
            $items = $attribute['additionalItems'] ?? null;
            if (!is_array($items)) {
                $choices[$channel]['unknown'] = true;
                continue;
            }
            foreach ($items as $item) {
                $start = $item['startDate'] ?? null;
                $end = $item['endDate'] ?? null;
                $inverted = is_string($start) && is_string($end) && $start > $end;
                if ($inverted || !self::validBoundary($start) || !self::validBoundary($end)) {
                    $choices[$channel]['unknown'] = true;
                    continue;
                }
                if ((null !== $start && $start > $today) || (null !== $end && $end < $today)) continue;

                $choice = match ($item['values']['Optin'] ?? null) {
                    'Y' => 'yes',
                    'N' => 'no',
                    default => 'unknown',
                };
                $choices[$channel][$choice] = true;
            }
        }

        $preferences = [];
        foreach (self::CHANNELS as $channel) {
            $values = array_keys($choices[$channel] ?? []);
            $preferences[$channel] = match ($values) {
                ['yes'] => true,
                ['no'] => false,
                default => null,
            };
        }
        return $preferences;
    }

    public static function today(): string
    {
        return (new \DateTimeImmutable('today', new \DateTimeZone('Europe/Amsterdam')))->format('Y-m-d');
    }

    public static function attributeId(string $channel): string
    {
        $attributeId = array_search($channel, self::CHANNELS, true);
        if (false === $attributeId) {
            throw new ApiProblemException(422, 'invalid_marketing_channel', 'Select a supported marketing channel');
        }
        return (string) $attributeId;
    }

    public static function writeDefinition(array $attributes, string $channel, string $preference): array
    {
        $attributeId = self::attributeId($channel);
        $today = self::today();
        $activeItems = [];
        $nextStart = null;
        $matchingAttributes = 0;
        foreach ($attributes as $attribute) {
            if ((string) ($attribute['rId'] ?? '') !== $attributeId) continue;
            $matchingAttributes++;
            $items = $attribute['additionalItems'] ?? [];
            if ($matchingAttributes > 1 || !is_array($items)) {
                throw self::ambiguousPeriod();
            }
            foreach ($items as $item) {
                $start = $item['startDate'] ?? null;
                $end = $item['endDate'] ?? null;
                if (!self::validBoundary($start) || !self::validBoundary($end) || (null !== $start && null !== $end && $start > $end)) {
                    throw self::ambiguousPeriod();
                }
                if (null !== $start && $start > $today) {
                    $nextStart = null === $nextStart ? $start : min($nextStart, $start);
                } elseif (null === $end || $end >= $today) {
                    $activeItems[] = $item;
                }
            }
        }
        if (count($activeItems) > 1) {
            throw self::ambiguousPeriod();
        }

        $value = match ($preference) { 'yes' => 'Y', 'no' => 'N', '' => '' };
        $item = $activeItems[0] ?? null;
        if (null === $item) {
            $payload = ['startDate' => $today, 'values' => ['Optin' => $value]];
            if (null !== $nextStart) {
                $payload['endDate'] = (new \DateTimeImmutable($nextStart))->modify('-1 day')->format('Y-m-d');
            }
            return ['method' => 'POST', 'suffix' => $attributeId, 'contentType' => 'application/json', 'payload' => $payload];
        }

        $itemNo = $item['itemNo'] ?? null;
        if (!is_int($itemNo) || $itemNo < 0 || !is_array($item['values'] ?? null)) {
            throw self::ambiguousPeriod();
        }
        $payload = ['itemNo' => $itemNo, 'values' => array_replace($item['values'], ['Optin' => $value])];
        foreach (['startDate', 'endDate'] as $boundary) {
            if (isset($item[$boundary])) $payload[$boundary] = $item[$boundary];
        }
        return ['method' => 'PATCH', 'suffix' => $attributeId.'/'.$itemNo, 'contentType' => 'application/merge-patch+json', 'payload' => $payload];
    }

    private static function ambiguousPeriod(): ApiProblemException
    {
        return new ApiProblemException(409, 'marketing_period_unverified', 'The current preference period could not be established');
    }

    public static function validBoundary(mixed $value): bool
    {
        if (null === $value) return true;
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $date)) return false;
        return checkdate((int) $date[2], (int) $date[3], (int) $date[1]);
    }
}
