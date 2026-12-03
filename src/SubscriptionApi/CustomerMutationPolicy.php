<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Http\ApiProblemException;
use App\Security\BusinessAccess;
use App\Webabo\AbelRoutingSettings;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class CustomerMutationPolicy
{
    public const OPERATIONS = [
        'person.update' => ['PATCH', '/public/persons/{personid}', 'application/merge-patch+json'],
        'address.update' => ['PATCH', '/public/persons/{personid}/contacts/addresses/{rid}', 'application/merge-patch+json'],
        'email.update' => ['PATCH', '/public/persons/{personid}/contacts/emails/{rid}', 'application/merge-patch+json'],
        'phone.update' => ['PATCH', '/public/persons/{personid}/contacts/phones/{rid}', 'application/merge-patch+json'],
        'phone.create' => ['POST', '/public/persons/{personid}/contacts/phones', 'application/json'],
        'mobile.update' => ['PATCH', '/public/persons/{personid}/contacts/mobiles/{rid}', 'application/merge-patch+json'],
        'mobile.create' => ['POST', '/public/persons/{personid}/contacts/mobiles', 'application/json'],
        'marketing.update' => ['PATCH', '/public/persons/{personid}/additionaldata/{rid}', 'application/merge-patch+json'],
        'bank.create' => ['POST', '/public/persons/{personid}/payments/ibanitems', 'application/json'],
        'bank.update' => ['PATCH', '/public/persons/{personid}/payments/ibanitems/{rid}', 'application/json'],
        'bank.delete' => ['DELETE', '/public/persons/{personid}/payments/ibanitems/{rid}', null],
    ];

    public function __construct(
        private readonly BusinessAccess $access,
        private readonly AbelRoutingSettings $routing,
        #[Autowire('%env(bool:KIWI_HUP_PREVIEW)%')] private readonly bool $preview,
    ) {
    }

    /** @return array{roleCanWrite: bool, operations: array<string, array{enabled: bool, reason: string}>} */
    public function capabilities(): array
    {
        $context = $this->access->context();
        if (!$context->canRead()) {
            throw new ApiProblemException(403, 'forbidden', 'The current role cannot read business data');
        }

        $roleCanWrite = $context->canWrite();
        $previewWrites = $roleCanWrite && $this->isAbelTPreview();
        $operations = [];
        foreach (array_keys(self::OPERATIONS) as $operation) {
            $enabled = $previewWrites && 'bank.delete' !== $operation;
            $reason = $roleCanWrite ? 'upstream_concurrency_unverified' : 'write_forbidden';
            if ($previewWrites) {
                $reason = $enabled ? '' : 'bank_links_unverified';
            }
            $operations[$operation] = [
                'enabled' => $enabled,
                'reason' => $reason,
            ];
        }

        return ['roleCanWrite' => $roleCanWrite, 'operations' => $operations];
    }

    public function requireMutation(string $operation): void
    {
        $this->access->requireWrite();
        if (!isset(self::OPERATIONS[$operation])) {
            throw new ApiProblemException(400, 'unsupported_customer_operation', 'Unknown customer mutation');
        }

        if (!$this->isAbelTPreview()) {
            throw new ApiProblemException(409, 'upstream_concurrency_unverified', 'Customer writes are only available on Preview with AbelT selected');
        }
        if ('bank.delete' === $operation) {
            throw new ApiProblemException(409, 'bank_links_unverified', 'Bank deletion requires a guaranteed current-link check');
        }
    }

    private function isAbelTPreview(): bool
    {
        return $this->preview && 'AbelT' === $this->routing->environments()['personal'];
    }
}
