<?php

declare(strict_types=1);
namespace App\Tests\Unit;

use App\Http\ApiProblemException;
use App\SubscriptionApi\CustomerEditingSnapshot;
use App\Webabo\HupApiCredential;
use PHPUnit\Framework\TestCase;

final class CustomerEditingSnapshotTest extends TestCase
{
    public function testGenderUsesTheStructuredAddressTypeAndKeepsTheLetterSalutation(): void
    {
        $snapshot = new CustomerEditingSnapshot();
        foreach ([
            [['rId' => 'HEER', 'name' => 'heer'], 'M'],
            [['rId' => 'V', 'name' => 'mevrouw'], 'V'],
            [['rId' => 'O', 'name' => 'heer'], 'O'],
            [['rId' => 'legacy-id', 'name' => 'Mevrouw'], 'V'],
            [['rId' => 'BEDRIJF'], ''],
            [null, ''],
        ] as [$type, $expected]) {
            $model = $snapshot->build(['rId' => '123', 'addressType' => $type, 'salutation' => 'Beste heer']);
            $profile = $model['sections']['person'][0]['fields'];
            self::assertSame($expected, $profile['gender']);
            self::assertSame('Beste heer', $profile['salutation']);
        }
    }

    public function testAddressAndBankValidityOnlyUseActualSourceDates(): void
    {
        $snapshot = (new CustomerEditingSnapshot())->build([
            'rId' => '123',
            'contacts' => ['addresses' => [
                ['rId' => 'a1', 'startDate' => '2025-01-03', 'endDate' => '2027-01-02'],
                ['rId' => 'a2', 'startDate' => '2027-01-03'],
            ]],
            'payments' => ['ibanItems' => [
                ['rId' => 'b1', 'iban' => 'SYNTHETIC0001', 'validFrom' => '2025-02-01', 'validUntil' => '2025-02-31'],
            ]],
        ])['sections'];

        self::assertSame('2025-01-03', $snapshot['address'][0]['validFrom']);
        self::assertSame('2027-01-02', $snapshot['address'][0]['validUntil']);
        self::assertSame('2027-01-03', $snapshot['address'][1]['validFrom']);
        self::assertArrayNotHasKey('validUntil', $snapshot['address'][1]);
        self::assertSame('2025-02-01', $snapshot['bank'][0]['validFrom']);
        self::assertArrayNotHasKey('validUntil', $snapshot['bank'][0]);
    }

    public function testMissingIdsAreNeverInferredFromPositionAndBanksAreMasked(): void
    {
        $snapshot = (new CustomerEditingSnapshot())->build([
            'rId' => '123', 'firstName' => 'Alex', 'initials' => 'A.B.',
            'contacts' => ['emails' => [['getrId' => 'e1', 'emailAddress' => 'first@example.org'], ['emailAddress' => 'second@example.org']]],
            'payments' => ['ibanItems' => [['iban' => 'NL91ABNA0417164300']]],
        ]);
        self::assertCount(2, $snapshot['sections']['email']);
        self::assertSame('e1', $snapshot['sections']['email'][0]['id']);
        self::assertNull($snapshot['sections']['email'][1]['id']);
        self::assertNull($snapshot['sections']['bank'][0]['id']);
        self::assertFalse($snapshot['sections']['bank'][0]['deletionAllowed']);
        self::assertStringNotContainsString('NL91ABNA0417164300', json_encode($snapshot));
        self::assertNull($snapshot['version']);
        self::assertSame('Alex', $snapshot['sections']['person'][0]['fields']['firstName']);
        self::assertSame('A.B.', $snapshot['sections']['person'][0]['fields']['initials']);
    }
    /** @dataProvider invalidResources */
    public function testUnverifiedSubresourcesCannotBeChanged(array $person, string $action, string $id): void
    {
        $this->expectException(ApiProblemException::class);
        (new CustomerEditingSnapshot())->verifySubresource($person, $action, $id);
    }
    public static function invalidResources(): iterable
    {
        yield [['rId' => '123', 'contacts' => ['emails' => [['getrId' => 'other']]]], 'email.update', 'forged'];
        yield [['rId' => '123', 'contacts' => ['emails' => [['getrId' => 'duplicate'], ['getrId' => 'duplicate']]]], 'email.update', 'duplicate'];
        yield [['rId' => '123', 'payments' => ['ibanItems' => [['rId' => 'b1']]]], 'bank.delete', 'b1'];
    }
    public function testSourceDivisionAndPersonMustMatch(): void
    {
        $credential = new HupApiCredential('test', null, 'TEST', '14', true, null, null, null);
        $snapshot = new CustomerEditingSnapshot();
        $snapshot->verifyPerson(['rId' => '123', 'division' => ['rId' => '14']], '123', $credential);
        $this->expectException(ApiProblemException::class);
        $snapshot->verifyPerson(['rId' => '123', 'division' => ['rId' => '99']], '123', $credential);
    }
}
