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

    public function testUpdatingAnExistingPreferenceKeepsOtherFieldsAndUsesItsSourceIdentity(): void
    {
        $attributes = [['rId' => '5006', 'additionalItems' => [
            ['itemNo' => 12, 'startDate' => '2025-01-01', 'values' => ['Optin' => 'N', 'Origin' => 'Abel']],
        ]]];

        $update = MarketingPreferences::writeDefinition($attributes, 'email', 'yes');
        self::assertSame('PATCH', $update['method']);
        self::assertSame('5006/12', $update['suffix']);
        self::assertSame(['itemNo' => 12, 'values' => ['Optin' => 'Y', 'Origin' => 'Abel'], 'startDate' => '2025-01-01'], $update['payload']);

        $clear = MarketingPreferences::writeDefinition($attributes, 'email', '');
        self::assertSame('', $clear['payload']['values']['Optin']);
    }

    public function testNewPreferenceEndsBeforeAnAlreadyScheduledPeriod(): void
    {
        $today = new \DateTimeImmutable(MarketingPreferences::today());
        $future = $today->modify('+3 days')->format('Y-m-d');
        $attributes = [['rId' => '5005', 'additionalItems' => [
            ['itemNo' => 15, 'startDate' => $future, 'values' => ['Optin' => 'Y']],
        ]]];

        $create = MarketingPreferences::writeDefinition($attributes, 'phone', 'no');
        self::assertSame('POST', $create['method']);
        self::assertSame('5005', $create['suffix']);
        self::assertSame([
            'startDate' => $today->format('Y-m-d'), 'values' => ['Optin' => 'N'],
            'endDate' => $today->modify('+2 days')->format('Y-m-d'),
        ], $create['payload']);
    }
}
