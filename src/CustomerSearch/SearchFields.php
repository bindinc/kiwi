<?php

declare(strict_types=1);

namespace App\CustomerSearch;

final class SearchFields
{
    public static function matchesHouseNumber(string $house, string $query): bool
    {
        $house = strtoupper(trim($house));
        $query = strtoupper(trim($query));
        if ('' === $query || $house === $query) {
            return true;
        }

        // Match additions after the complete numeric part (12A or 12-1, but not 120).
        return ctype_digit($query) && preg_match('/^[0-9]+/', $house, $parts) && $parts[0] === $query;
    }

    public static function phoneDigits(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';

        return preg_replace('/^(?:0031|31)([1-9][0-9]{8})$/D', '0$1', $digits) ?? $digits;
    }

    /** @return list<string> */
    public static function phoneQueries(string $phone): array
    {
        $number = self::phoneDigits($phone);
        if (!preg_match('/^0[1-9][0-9]{8}$/D', $number)) {
            return [$phone];
        }

        $subscriber = substr($number, 1);

        return [$number, '+31'.$subscriber, '0031'.$subscriber];
    }
}
