<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

final class MarketingPreferences
{
    private const CHANNELS = ['5005' => 'phone', '5006' => 'email', '5007' => 'post'];

    /** Only unambiguous, currently effective Optin values represent a known preference. */
    public static function forDate(array $attributes, string $today): array
    {
        $choices = [];
        foreach ($attributes as $attribute) {
            $id = $attribute['rId'] ?? null;
            $channel = is_string($id) ? (self::CHANNELS[$id] ?? null) : null;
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

    private static function validBoundary(mixed $value): bool
    {
        if (null === $value) return true;
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $date)) return false;
        return checkdate((int) $date[2], (int) $date[3], (int) $date[1]);
    }
}
