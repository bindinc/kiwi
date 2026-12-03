<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Oidc\OidcConfiguration;
use App\Oidc\OidcServerMetadataProvider;
use App\Oidc\OidcTokenInspector;
use App\Service\TeamsPresenceGraphClient;
use App\Service\TeamsPresenceSyncService;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class TeamsPresenceSyncServiceTest extends TestCase
{
    private function createService(MockHttpClient $httpClient = new MockHttpClient()): TeamsPresenceSyncService
    {
        $configuration = new OidcConfiguration(dirname(__DIR__, 2));
        $serverMetadataProvider = new OidcServerMetadataProvider($httpClient, $configuration);
        $tokenInspector = new OidcTokenInspector($httpClient, $configuration, $serverMetadataProvider);

        return new TeamsPresenceSyncService(
            $tokenInspector,
            new TeamsPresenceGraphClient($httpClient),
            new NullLogger(),
        );
    }

    public function testCapabilityIsDisabledByDefault(): void
    {
        $service = $this->createService();
        $capability = $service->getSyncCapability([
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt(['iss' => 'https://login.microsoftonline.com/example/v2.0']),
                'access_token' => $this->makeJwt(['scp' => 'Presence.ReadWrite']),
            ],
        ], []);

        self::assertFalse($capability['enabled']);
        self::assertFalse($capability['can_read']);
        self::assertFalse($capability['can_write']);
        self::assertSame('feature_disabled', $capability['reason']);
    }

    public function testCapabilityRejectsNonMicrosoftIssuer(): void
    {
        $service = $this->createService();
        $capability = $service->getSyncCapability([
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt(['iss' => 'https://bdc.rtvmedia.org.local/kiwi-oidc/realms/kiwi-local']),
                'access_token' => $this->makeJwt(['scp' => 'Presence.ReadWrite']),
            ],
        ], ['TEAMS_PRESENCE_SYNC_ENABLED' => true]);

        self::assertFalse($capability['can_read']);
        self::assertFalse($capability['can_write']);
        self::assertSame('unsupported_identity_provider', $capability['reason']);
    }

    public function testCapabilityRequiresPresenceScope(): void
    {
        $service = $this->createService();
        $capability = $service->getSyncCapability([
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt(['iss' => 'https://login.microsoftonline.com/example/v2.0']),
                'access_token' => $this->makeJwt(['scp' => 'User.Read']),
            ],
        ], ['TEAMS_PRESENCE_SYNC_ENABLED' => true]);

        self::assertFalse($capability['can_read']);
        self::assertFalse($capability['can_write']);
        self::assertSame('missing_presence_scope', $capability['reason']);
    }

    public function testFetchPresenceMapsToReadyStatus(): void
    {
        $httpClient = new MockHttpClient([new MockResponse((string) json_encode([
            'availability' => 'Available',
            'activity' => 'Available',
        ], JSON_THROW_ON_ERROR), ['http_code' => 200])]);
        $service = $this->createService($httpClient);

        $result = $service->fetchTeamsPresenceStatus([
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt(['iss' => 'https://login.microsoftonline.com/example/v2.0']),
                'access_token' => $this->makeJwt(['scp' => 'Presence.Read']),
            ],
        ], ['TEAMS_PRESENCE_SYNC_ENABLED' => true]);

        self::assertTrue($result['attempted']);
        self::assertSame('ready', $result['status']);
        self::assertNull($result['reason']);
    }

    public function testSyncInCallUsesSessionPresence(): void
    {
        $httpClient = new MockHttpClient([
            new MockResponse('', ['http_code' => 200]),
            new MockResponse('', ['http_code' => 200]),
        ]);
        $service = $this->createService($httpClient);

        $result = $service->syncKiwiStatusToTeams('in_call', [
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt([
                    'iss' => 'https://login.microsoftonline.com/example/v2.0',
                    'oid' => '11111111-1111-1111-1111-111111111111',
                ]),
                'access_token' => $this->makeJwt(['scp' => 'Presence.ReadWrite']),
            ],
        ], [
            'TEAMS_PRESENCE_SYNC_ENABLED' => true,
            'OIDC_CLIENT_ID' => 'kiwi-client',
        ]);

        self::assertTrue($result['attempted']);
        self::assertTrue($result['synced']);
        self::assertSame('session', $result['mode']);
    }

    public function testSyncBusyKeepsPresenceSessionAliveBeforeSettingPreferredPresence(): void
    {
        $httpClient = new MockHttpClient([
            new MockResponse('', ['http_code' => 200]),
            new MockResponse('', ['http_code' => 200]),
        ]);
        $service = $this->createService($httpClient);

        $result = $service->syncKiwiStatusToTeams('busy', [
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt([
                    'iss' => 'https://login.microsoftonline.com/example/v2.0',
                    'oid' => '11111111-1111-1111-1111-111111111111',
                    'azp' => 'kiwi-client',
                ]),
                'access_token' => $this->makeJwt([
                    'scp' => 'Presence.ReadWrite',
                    'azp' => 'kiwi-client',
                ]),
            ],
        ], [
            'TEAMS_PRESENCE_SYNC_ENABLED' => true,
            'OIDC_CLIENT_ID' => 'kiwi-client',
        ]);

        self::assertTrue($result['attempted']);
        self::assertTrue($result['synced']);
        self::assertSame('preferred', $result['mode']);
        self::assertSame(200, $result['presence_session_status']);
    }

    public function testSyncReturnsGraphErrorDetailsWhenRequestFails(): void
    {
        $httpClient = new MockHttpClient([
            new MockResponse('', ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'error' => [
                    'code' => 'Authorization_RequestDenied',
                    'message' => 'Insufficient privileges to complete the operation.',
                    'innerError' => [
                        'request-id' => 'req-123',
                    ],
                ],
            ], JSON_THROW_ON_ERROR), ['http_code' => 403]),
        ]);
        $service = $this->createService($httpClient);

        $result = $service->syncKiwiStatusToTeams('busy', [
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt([
                    'iss' => 'https://login.microsoftonline.com/example/v2.0',
                    'oid' => '11111111-1111-1111-1111-111111111111',
                    'azp' => 'kiwi-client',
                ]),
                'access_token' => $this->makeJwt([
                    'scp' => 'Presence.ReadWrite',
                    'azp' => 'kiwi-client',
                ]),
            ],
        ], [
            'TEAMS_PRESENCE_SYNC_ENABLED' => true,
            'OIDC_CLIENT_ID' => 'kiwi-client',
        ]);

        self::assertTrue($result['attempted']);
        self::assertFalse($result['synced']);
        self::assertSame('request_failed', $result['reason']);
        self::assertSame(403, $result['status_code']);
        self::assertSame([
            'code' => 'Authorization_RequestDenied',
            'message' => 'Insufficient privileges to complete the operation.',
            'request_id' => 'req-123',
        ], $result['graph_error']);
        self::assertSame(200, $result['presence_session_status']);
    }

    public function testTimedStatusUsesSelectedDurationAndCapsTheTeamsSession(): void
    {
        $session = new MockResponse('', ['http_code' => 200]);
        $preferred = new MockResponse('', ['http_code' => 200]);
        $service = $this->createService(new MockHttpClient([$session, $preferred]));

        $result = $service->syncKiwiStatusToTeams(
            'busy',
            $this->teamsSession(),
            ['TEAMS_PRESENCE_SYNC_ENABLED' => true, 'OIDC_CLIENT_ID' => 'kiwi-client'],
            'PT8H',
        );

        self::assertTrue($result['synced']);
        self::assertSame('PT14400S', json_decode($session->getRequestOptions()['body'], true)['expirationDuration']);
        self::assertSame('PT8H', json_decode($preferred->getRequestOptions()['body'], true)['expirationDuration']);
    }

    public function testResetClearsPreferredPresenceAndAcceptsAnAlreadyClearedAppSession(): void
    {
        $preferred = new MockResponse('', ['http_code' => 200]);
        $session = new MockResponse('', ['http_code' => 404]);
        $service = $this->createService(new MockHttpClient([$preferred, $session]));

        $result = $service->syncKiwiStatusToTeams(
            'reset',
            $this->teamsSession(),
            ['TEAMS_PRESENCE_SYNC_ENABLED' => true, 'OIDC_CLIENT_ID' => 'kiwi-client'],
        );

        self::assertTrue($result['synced']);
        self::assertStringEndsWith('/clearUserPreferredPresence', $preferred->getRequestUrl());
        self::assertSame('{}', $preferred->getRequestOptions()['body']);
        self::assertStringEndsWith('/clearPresence', $session->getRequestUrl());
        self::assertSame(['sessionId' => 'kiwi-client'], json_decode($session->getRequestOptions()['body'], true));
    }

    private function teamsSession(): array
    {
        return [
            'oidc_auth_token' => [
                'expires' => time() + 60,
                'id_token' => $this->makeJwt([
                    'iss' => 'https://login.microsoftonline.com/example/v2.0',
                    'oid' => '11111111-1111-1111-1111-111111111111',
                ]),
                'access_token' => $this->makeJwt(['scp' => 'Presence.ReadWrite', 'azp' => 'kiwi-client']),
            ],
        ];
    }

    private function makeJwt(array $payload): string
    {
        $header = ['alg' => 'none', 'typ' => 'JWT'];
        $encode = static function (array $value): string {
            return rtrim(strtr(base64_encode((string) json_encode($value, JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
        };

        return sprintf('%s.%s.', $encode($header), $encode($payload));
    }
}
