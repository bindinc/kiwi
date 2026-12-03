<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\SubscriptionApi\MarketingPreferences;
use PHPUnit\Framework\TestCase;

final class MarketingPreferencesTest extends TestCase
{
    public function testCurrentValuesUseInclusiveDatesAndRemainIndependentPerChannel(): void
    {
        $today = '2026-12-03';
        $attributes = [
            ['rId' => '5005', 'additionalItems' => [
                ['endDate' => '2026-12-02', 'values' => ['Optin' => 'Y']],
                ['startDate' => $today, 'endDate' => $today, 'values' => ['Optin' => 'N']],
                ['startDate' => '2026-12-04', 'values' => ['Optin' => 'Y']],
            ]],
            ['rId' => '5006', 'additionalItems' => [['values' => ['Optin' => 'Y']]]],
            ['rId' => 'other', 'additionalItems' => [['values' => ['Optin' => 'Y']]]],
        ];

        self::assertSame(['phone' => false, 'email' => true, 'post' => null], MarketingPreferences::forDate($attributes, $today));
    }

    public function testAmbiguousInvalidAndUnrecognizedPreferencesRemainUnknown(): void
    {
        $attributes = [
            ['rId' => '5005', 'additionalItems' => [['values' => ['Optin' => 'Y']], ['values' => ['Optin' => 'N']]]],
            ['rId' => '5006', 'additionalItems' => [['startDate' => '2026-02-31', 'values' => ['Optin' => 'Y']]]],
            ['rId' => '5007', 'additionalItems' => [['values' => ['Optin' => '?']]]],
        ];
        self::assertSame(['phone' => null, 'email' => null, 'post' => null], MarketingPreferences::forDate($attributes, '2026-12-03'));
    }
}
