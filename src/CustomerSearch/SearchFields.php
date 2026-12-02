<?php

declare(strict_types=1);

namespace App\CustomerSearch;

final class SearchFields
{
    /** @return array{0: string, 1: string} */
    public static function splitName(string $value): array
    {
        [$surname, $firstName] = array_pad(explode(',', $value, 2), 2, '');

        return [trim($surname), trim($firstName)];
    }

    public static function matchesName(string $given, string $surname, string $query): bool
    {
        $surname = mb_strtolower(trim($surname));
        $given = mb_strtolower(trim($given));
        $query = mb_strtolower(trim($query));
        if (str_contains($query, ',')) {
            [$last, $first] = self::splitName($query);

            return str_contains($surname, $last) && str_contains($given, $first);
        }

        return str_contains(trim($given.' '.$surname), $query);
    }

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
