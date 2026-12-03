<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Config\ClientSecretsLoader;
use App\SubscriptionApi\PersonSearchClient;
use App\Webabo\HupApiConfigProvider;
use App\Webabo\WebaboAccessTokenProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\Exception\TransportException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class PersonSearchClientTest extends TestCase
{
    private ?string $previousClientSecretsPath = null;
    private ?string $tempDir = null;

    protected function tearDown(): void
    {
        if (null !== $this->previousClientSecretsPath && '' !== $this->previousClientSecretsPath) {
            putenv(sprintf('KIWI_CLIENT_SECRETS_PATH=%s', $this->previousClientSecretsPath));
        } else {
            putenv('KIWI_CLIENT_SECRETS_PATH');
        }

        if (null !== $this->tempDir && is_dir($this->tempDir)) {
            array_map('unlink', glob($this->tempDir.'/*') ?: []);
            rmdir($this->tempDir);
        }

        parent::tearDown();
    }

    public function testLegacyAddressCorrectionCannotBypassWriteActivation(): void
    {
        $this->writeClientSecretsFile(['username' => 'demo-user', 'password' => '<password>',
            'ppa_base_url' => 'https://example.invalid/subscription']);
        $http = new MockHttpClient(function () {
            self::fail('A disabled mutation must not access credentials or upstream.');
        });
        $config = new HupApiConfigProvider(new ClientSecretsLoader($this->tempDir));
        $client = new PersonSearchClient($config, new WebaboAccessTokenProvider($config, $http), $http);
        $this->expectException(\App\Http\ApiProblemException::class);
        $this->expectExceptionMessage('Address writes require verified atomic upstream version control.');
        $client->updateMainAddress('123', 'demo', []);
    }

    public function testSearchUsesPpaBaseUrlAndBearerToken(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
            'ppa_base_url' => 'https://example.invalid/subscription',
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'search-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'content' => [
                    [
                        'personId' => '12345',
                        'firstName' => 'Jane',
                        'name' => 'Jane Doe',
                    ],
                ],
                'pageNumber' => 0,
                'pageSize' => 10,
                'totalElements' => 1,
                'totalPages' => 1,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $payload = $client->search([
            'page' => 0,
            'pagesize' => 10,
            'name' => ' Jane Doe ',
            'email' => '',
        ]);

        self::assertSame('12345', $payload['content'][0]['personId'] ?? null);
        self::assertCount(2, $requests);
        self::assertSame(
            'https://example.invalid/subscription/public/personsearch?page=0&pagesize=10&name=Jane+Doe',
            $requests[1]['url'],
        );
        self::assertStringContainsString(
            'Bearer search-token',
            $requests[1]['options']['normalized_headers']['authorization'][0] ?? '',
        );
    }

    public function testSearchUsesRequestedNamedCredential(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFileWithNamedCredentials([
            'mkg' => [
                'username' => 'mkg-user',
                'password' => 'mkg-password',
            ],
            'tvz' => [
                'username' => 'tvz-user',
                'password' => 'tvz-password',
            ],
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'tvz-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'content' => [],
                'pageNumber' => 0,
                'pageSize' => 10,
                'totalElements' => 0,
                'totalPages' => 0,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $client->search(['name' => 'Jansen'], 'tvz');

        self::assertCount(2, $requests);
        $body = $this->parseRequestBody($requests[0]['options']['body']);

        self::assertSame('tvz-user', $body['username'] ?? null);
        self::assertStringContainsString(
            'Bearer tvz-token',
            $requests[1]['options']['normalized_headers']['authorization'][0] ?? '',
        );
    }

    public function testGetPersonUsesPpaBaseUrlAndBearerToken(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
            'ppa_base_url' => 'https://example.invalid/subscription',
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'detail-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'rId' => '12345',
                'lastName' => 'Doe',
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $payload = $client->getPerson('12345');

        self::assertSame('12345', $payload['rId'] ?? null);
        self::assertCount(2, $requests);
        self::assertSame(
            'https://example.invalid/subscription/public/persons/12345',
            $requests[1]['url'],
        );
        self::assertStringContainsString(
            'Bearer detail-token',
            $requests[1]['options']['normalized_headers']['authorization'][0] ?? '',
        );
    }

    public function testPreferencesReadAllPagesForTheSelectedCustomerAndCredential(): void
    {
        $path = $this->writeClientSecretsFileWithNamedCredentials([
            'first' => ['username' => 'first-user', 'password' => '<fixture>'],
            'selected' => ['username' => 'selected-user', 'password' => '<fixture>'],
        ]);
        $attribute = ['rId' => '5007', 'additionalItems' => [['values' => ['Optin' => 'N']]]];
        $http = new MockHttpClient(function (string $method, string $url, array $options) use ($attribute) {
            self::assertStringStartsWith('https://example.invalid/', $url);
            if (str_ends_with($url, '/token')) {
                self::assertSame('selected-user', $this->parseRequestBody($options['body'])['username']);
                return new MockResponse(json_encode(['access_token' => 'fixture', 'expires_in' => 3600]));
            }
            self::assertSame('GET', $method);
            self::assertSame('/subscription/public/persons/verified-id/additionaldata', parse_url($url, PHP_URL_PATH));
            parse_str(parse_url($url, PHP_URL_QUERY), $params);
            // AbelT rejects larger pages for this endpoint with HTTP 400.
            if (($params['pagesize'] ?? null) !== '10') {
                return new MockResponse('{}', ['http_code' => 400]);
            }
            $page = (int) $params['page'];
            return new MockResponse(json_encode(['pageNumber' => $page, 'totalPages' => 2,
                'content' => $page === 0 ? [['rId' => 'other', 'additionalItems' => []]] : [$attribute]]));
        });

        $preferences = $this->createClient($http, dirname($path))->getMarketingPreferences('verified-id', 'selected');
        self::assertSame(['phone' => null, 'email' => null, 'post' => false], $preferences);
        self::assertSame(3, $http->getRequestsCount());
    }

    public function testGetOrdersUsesCustomerPersonIdQueryAndBearerToken(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
            'ppa_base_url' => 'https://example.invalid/subscription',
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'orders-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'content' => [
                    [
                        'rId' => '9001',
                        'orderNumber' => 'SO-9001',
                    ],
                ],
                'pageNumber' => 0,
                'pageSize' => 500,
                'totalElements' => 1,
                'totalPages' => 1,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $payload = $client->getOrders('12345');

        self::assertSame('9001', $payload['content'][0]['rId'] ?? null);
        self::assertCount(2, $requests);
        self::assertSame(
            'https://example.invalid/subscription/public/orders?page=0&pagesize=500&customerPersonId=12345',
            $requests[1]['url'],
        );
        self::assertStringContainsString(
            'Bearer orders-token',
            $requests[1]['options']['normalized_headers']['authorization'][0] ?? '',
        );
    }

    public function testOrderHistoryChecksOwnerBeforeLoadingMemos(): void
    {
        $path = $this->writeClientSecretsFileWithNamedCredentials(['demo' => ['username' => 'demo', 'password' => 'test']]);
        $http = new MockHttpClient([
            new MockResponse('{"access_token":"fixture","expires_in":3600}'),
            new MockResponse('{"rId":"11","customer":{"rId":"other"}}'),
        ]);
        $client = $this->createClient($http, dirname($path));

        $this->expectException(\App\SubscriptionApi\SubscriptionApiResponseException::class);
        try {
            $client->getOrderHistory('selected', 'demo', '11', 'complaints', 0);
        } finally {
            self::assertSame(2, $http->getRequestsCount());
        }
    }

    public function testComplaintHistoryReturnsPagedNotesForTheSelectedOrder(): void
    {
        $path = $this->writeClientSecretsFileWithNamedCredentials(['demo' => ['username' => 'demo', 'password' => 'test']]);
        $list = new MockResponse('{"content":[{"startDate":"2026-11-01","reason":{"description":"Damaged"},"memo":{"text":"Replacement requested"}}],"totalPages":3}');
        $http = new MockHttpClient([
            new MockResponse('{"access_token":"fixture","expires_in":3600}'),
            new MockResponse('{"rId":"11","customer":{"rId":"selected"}}'),
            $list,
        ]);

        $history = $this->createClient($http, dirname($path))->getOrderHistory('selected', 'demo', '11', 'complaints', 1);

        self::assertSame('Replacement requested', $history['items'][0]['memo']);
        self::assertSame('Damaged', $history['items'][0]['label']);
        self::assertTrue($history['hasMore']);
        self::assertStringEndsWith('/orders/11/complaints?page=1&pagesize=20', $list->getRequestUrl());
    }

    public function testComplaintHistoryDisplaysCodesWithTheirSourceOrCatalogDescriptions(): void
    {
        $path = $this->writeClientSecretsFileWithNamedCredentials(['demo' => ['username' => 'demo', 'password' => 'test']]);
        $entries = [
            ['complaintType' => ['name' => 'NB']],
            ['complaintType' => ['name' => 'MA', 'description' => 'MA']],
            ['reason' => ['description' => 'MG']],
            ['complaintType' => ['name' => 'BG'], 'reason' => ['description' => 'Beschadigde gids']],
            ['complaintType' => ['name' => 'NB', 'description' => 'Bronomschrijving'], 'reason' => ['description' => 'Bezorging']],
            ['complaintType' => ['name' => 'ZZ']],
            ['reason' => ['name' => 'XY', 'description' => 'Historische reden']],
            [],
        ];
        $http = new MockHttpClient([
            new MockResponse('{"access_token":"fixture","expires_in":3600}'),
            new MockResponse('{"rId":"11","customer":{"rId":"selected"}}'),
            new MockResponse(json_encode(['content' => $entries], JSON_THROW_ON_ERROR)),
        ]);

        $history = $this->createClient($http, dirname($path))->getOrderHistory('selected', 'demo', '11', 'complaints', 0);

        self::assertSame([
            'NB · Niet ontvangen', 'MA · Misdruk adres', 'MG · Misdruk gids', 'BG · Beschadigde gids',
            'NB · Bronomschrijving · Bezorging', 'ZZ', 'XY · Historische reden', null,
        ], array_column($history['items'], 'label'));
    }

    public function testUnauthorizedSearchRetriesWithFreshToken(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
            'ppa_base_url' => 'https://example.invalid/subscription',
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'first-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse('[]', ['http_code' => 401]),
            new MockResponse((string) json_encode([
                'access_token' => 'second-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse((string) json_encode([
                'content' => [],
                'pageNumber' => 0,
                'pageSize' => 10,
                'totalElements' => 0,
                'totalPages' => 0,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $client->search(['name' => 'Doe']);

        self::assertCount(4, $requests);
        self::assertStringContainsString(
            'Bearer first-token',
            $requests[1]['options']['normalized_headers']['authorization'][0] ?? '',
        );
        self::assertStringContainsString(
            'Bearer second-token',
            $requests[3]['options']['normalized_headers']['authorization'][0] ?? '',
        );
    }

    public function testSearchFailsFastWhenPpaBaseUrlIsMissing(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
        ]);
        $httpClient = new MockHttpClient();
        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('ppa_base_url ontbreekt');

        $client->search(['name' => 'Doe']);
    }

    public function testSearchWrapsTransportFailures(): void
    {
        $clientSecretsPath = $this->writeClientSecretsFile([
            'username' => 'demo-user',
            'password' => 'demo-password',
            'ppa_base_url' => 'https://example.invalid/subscription',
        ]);
        $requests = [];
        $responses = [
            new MockResponse((string) json_encode([
                'access_token' => 'search-token',
                'expires_in' => 3600,
            ], JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            if ('GET' === $method) {
                throw new TransportException('connection timeout');
            }

            return array_shift($responses);
        });

        $client = $this->createClient($httpClient, dirname($clientSecretsPath));

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('transportfout');

        try {
            $client->search(['name' => 'Doe']);
        } finally {
            self::assertCount(2, $requests);
        }
    }

    private function createClient(MockHttpClient $httpClient, string $projectDir): PersonSearchClient
    {
        $configProvider = new HupApiConfigProvider(new ClientSecretsLoader($projectDir));
        $tokenProvider = new WebaboAccessTokenProvider($configProvider, $httpClient);

        return new PersonSearchClient($configProvider, $tokenProvider, $httpClient);
    }

    /**
     * @return array<string, string>
     */
    private function parseRequestBody(mixed $body): array
    {
        if (!\is_string($body)) {
            return [];
        }

        parse_str($body, $parsedBody);

        return \is_array($parsedBody) ? $parsedBody : [];
    }

    /**
     * @param array<string, mixed> $overrides
     */
    private function writeClientSecretsFile(array $overrides): string
    {
        $this->previousClientSecretsPath = getenv('KIWI_CLIENT_SECRETS_PATH') ?: null;
        $this->tempDir = sys_get_temp_dir().'/kiwi-personsearch-'.bin2hex(random_bytes(4));
        mkdir($this->tempDir, 0777, true);

        $path = $this->tempDir.'/client_secrets.json';
        $payload = [
            'hup' => array_merge([
                'hup_oidc_auth' => 'https://example.invalid/auth',
                'hup_oidc_token' => 'https://example.invalid/token',
                'webabo_base_url' => 'https://example.invalid/webabo-rest',
            ], $overrides),
        ];

        file_put_contents($path, (string) json_encode($payload, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
        putenv(sprintf('KIWI_CLIENT_SECRETS_PATH=%s', $path));

        return $path;
    }

    /**
     * @param array<string, array<string, mixed>> $credentials
     */
    private function writeClientSecretsFileWithNamedCredentials(array $credentials): string
    {
        $this->previousClientSecretsPath = getenv('KIWI_CLIENT_SECRETS_PATH') ?: null;
        $this->tempDir = sys_get_temp_dir().'/kiwi-personsearch-'.bin2hex(random_bytes(4));
        mkdir($this->tempDir, 0777, true);

        $path = $this->tempDir.'/client_secrets.json';
        $payload = [
            'hup' => [
                'credentials' => $credentials,
                'hup_oidc_auth' => 'https://example.invalid/auth',
                'hup_oidc_token' => 'https://example.invalid/token',
                'webabo_base_url' => 'https://example.invalid/webabo-rest',
                'ppa_base_url' => 'https://example.invalid/subscription',
            ],
        ];

        file_put_contents($path, (string) json_encode($payload, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
        putenv(sprintf('KIWI_CLIENT_SECRETS_PATH=%s', $path));

        return $path;
    }
}
