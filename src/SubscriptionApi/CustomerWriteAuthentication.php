<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Http\ApiProblemException;
use App\Webabo\AbelRoutingSettings;
use App\Webabo\WebaboAccessTokenProvider;

final readonly class CustomerWriteAuthentication
{
    public function __construct(
        private AbelRoutingSettings $routing,
        private WebaboAccessTokenProvider $webaboTokens,
    ) {
    }

    public function accessToken(string $credentialKey): string
    {
        return match ($this->routing->environments()['personal']) {
            'AbelT' => $this->webaboTokens->getAccessToken($credentialKey),
            'AbelO' => throw new ApiProblemException(
                503,
                'abelo_broker_unavailable',
                'AbelO customer writes require employee authorization through the AbelO broker.',
            ),
            default => throw new ApiProblemException(
                503,
                'source_authentication_unavailable',
                'No customer write authentication is configured for this source.',
            ),
        };
    }
}
