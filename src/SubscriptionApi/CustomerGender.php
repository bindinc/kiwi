<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

enum CustomerGender: string
{
    case Male = 'M';
    case Female = 'V';
    case Other = 'O';

    public static function fromAddressType(mixed $type): ?self
    {
        if (!is_array($type)) {
            return null;
        }

        foreach (['rId', 'name'] as $field) {
            $value = $type[$field] ?? null;
            if (!is_string($value)) {
                continue;
            }

            $gender = match (strtoupper(trim($value))) {
                'HEER', 'M', 'MAN' => self::Male,
                'V', 'MEVROUW', 'VROUW' => self::Female,
                'O', 'ANDERS', 'ONBEKEND', 'HEER/MEVROUW', 'HEER, MEVROUW' => self::Other,
                default => null,
            };
            if (null !== $gender) {
                return $gender;
            }
        }

        return null;
    }

    public function addressTypeId(): string
    {
        return match ($this) {
            self::Male => 'HEER',
            self::Female, self::Other => $this->value,
        };
    }
}
