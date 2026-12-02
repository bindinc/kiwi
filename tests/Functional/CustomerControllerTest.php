<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Config\ClientSecretsLoader;
use App\SubscriptionApi\AggregatedPersonSearchService;
use App\SubscriptionApi\MultiCredentialPersonSearchService;
use App\SubscriptionApi\PersonDetailService;
use App\SubscriptionApi\PersonSearchClient;
use App\SubscriptionApi\PersonSearchResultNormalizer;
use App\SubscriptionApi\SubscriptionOrderNormalizer;
use App\SubscriptionApi\SubscriptionSummaryService;
use App\Webabo\HupApiConfigProvider;
use App\Webabo\WebaboAccessTokenProvider;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class CustomerControllerTest extends WebTestCase
{
    use AuthenticatedClientTrait;

    private ?string $previousClientSecretsPath = null;
    private ?string $tempDir = null;

    protected function tearDown(): void
    {
        static::ensureKernelShutdown();

        if (null !== $this->previousClientSecretsPath && '' !== $this->previousClientSecretsPath) {
            putenv(sprintf('KIWI_CLIENT_SECRETS_PATH=%s', $this->previousClientSecretsPath));
        } else {
            putenv('KIWI_CLIENT_SECRETS_PATH');
        }

        if (null !== $this->tempDir && is_dir($this->tempDir)) {
            array_map('unlink', glob($this->tempDir.'/*') ?: []);
            rmdir($this->tempDir);
        }

        $this->previousClientSecretsPath = null;
        $this->tempDir = null;

        parent::tearDown();
    }

    public function testReadCustomersUsesSubscriptionApiAdapterWithScopedQueryParameters(): void
    {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'title' => 'TV Krant',
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'client' => 'HMC',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [
            $this->createTokenResponse('search-token'),
            $this->createSearchResponse([
                [
                    'personId' => '11860448',
                    'firstName' => 'Jane',
                    'name' => 'van Dijk',
                    'street' => 'Teststraat',
                    'houseNo' => '12',
                    'postCode' => '1217AA',
                    'city' => 'Hilversum',
                    'eMail' => ['jane@example.org'],
                    'phone' => ['0612345678'],
                    'divisionId' => '14',
                ],
            ]),
        ];

        $responses[] = $this->createSearchResponse([]);
        $responses[] = $this->createSearchResponse([]);
        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            AggregatedPersonSearchService::class,
            $this->createAggregatedPersonSearchService($httpClient),
        );

        $client->request(
            'GET',
            '/api/v1/persons?page=1&pageSize=10&sortBy=postal&name=Jane%20van%20Dijk&email=jane%40example.org&divisionIds=14&mandants=hmc'
        );

        self::assertResponseIsSuccessful();
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);

        self::assertSame(1, $payload['page']);
        self::assertSame(10, $payload['pageSize']);
        self::assertSame(1, $payload['total']);
        self::assertSame('11860448', $payload['items'][0]['personId']);
        self::assertSame('Jane', $payload['items'][0]['firstName']);
        self::assertSame('van', $payload['items'][0]['middleName']);
        self::assertSame('Dijk', $payload['items'][0]['lastName']);
        self::assertSame('tvk', $payload['items'][0]['credentialKey']);
        self::assertSame('HMC', $payload['items'][0]['mandant']);
        self::assertSame('14', $payload['items'][0]['divisionId']);
        self::assertSame('subscription-api', $payload['items'][0]['sourceSystem']);

        self::assertCount(4, $requests);
        self::assertSame('POST', $requests[0]['method']);
        self::assertSame('https://example.invalid/token', $requests[0]['url']);
        self::assertSame(
            'https://example.invalid/subscription/public/personsearch?page=0&pagesize=10&name=van+Dijk&email=jane%40example.org&divisionid=14&firstname=Jane',
            $requests[1]['url'],
        );

        $auditEvent = $this->readAuditEventForResponse($client->getResponse()->headers->get('X-Kiwi-Request-Id'));
        self::assertSame('CUSTOMER_SEARCH_PERFORMED', $auditEvent['action']);
        self::assertSame('success', $auditEvent['result']);
        self::assertSame('test-tenant:test-user', $auditEvent['actor_identifier']);
        self::assertContains('name', $auditEvent['metadata']['filterFields']);
        self::assertContains('email', $auditEvent['metadata']['filterFields']);
        self::assertStringNotContainsString('Jane van Dijk', json_encode($auditEvent['metadata'], \JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString('jane@example.org', json_encode($auditEvent['metadata'], \JSON_THROW_ON_ERROR));
    }

    /** @dataProvider customerNumberSearchCases */
    public function testReadCustomersByCustomerNumberAlone(string $number, array $content, array $expectedIds): void
    {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [$this->createTokenResponse('search-token'), $this->createSearchResponse($content)];
        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            AggregatedPersonSearchService::class,
            $this->createAggregatedPersonSearchService($httpClient),
        );

        $client->request('GET', '/api/v1/persons', ['customerNumber' => $number]);

        self::assertResponseIsSuccessful();
        parse_str(parse_url($requests[1]['url'], PHP_URL_QUERY), $query);
        self::assertSame($number, $query['personid'] ?? null);
        self::assertSame('14', $query['divisionid'] ?? null);

        $payload = json_decode($client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame(count($expectedIds), $payload['total']);
        self::assertSame($expectedIds, array_column($payload['items'], 'personId'));
    }

    public static function customerNumberSearchCases(): array
    {
        return [
            'customer number differs from internal ID' => ['001234', [['personId' => '907', 'divisionId' => '14']], ['907']],
            'unknown customer number' => ['009999', [], []],
        ];
    }

    /** @dataProvider abelSearchCases */
    public function testAbelSearchFields(array $filters, array $expectedIds, int $status = 200): void
    {
        $this->useSubscriptionApiClientSecrets([
            'test' => ['username' => 'reader', 'password' => 'fixture', 'client_search' => 'yes', 'divisionid' => '14'],
        ]);
        $people = [
            ['personId' => '1', 'firstName' => 'Anna', 'initials' => 'A.M.', 'name' => 'Van Dijk', 'postCode' => '1234AB', 'houseNo' => '12A', 'phone' => ['+31 6 00000000']],
            ['personId' => '2', 'firstName' => 'Bert', 'initials' => 'B.', 'name' => 'Van Dijk', 'postCode' => '1234AB', 'houseNo' => '12B'],
            ['personId' => '3', 'firstName' => 'Cora', 'name' => 'Voorbeeld', 'postCode' => '1234AB', 'houseNo' => '120'],
        ];
        if (isset($filters['name'])) {
            $people[] = ['personId' => '4', 'firstName' => '', 'initials' => 'C.T.', 'name' => 'Dijk'];
            $people[] = ['personId' => '5', 'firstName' => '', 'initials' => 'C.T.', 'name' => 'Dijk'];
        }
        $phoneQueries = [];
        $http = new MockHttpClient(function (string $method, string $url) use ($people, &$phoneQueries, $status, $filters) {
            self::assertSame(200, $status, 'Unsupported filters must fail before contacting Abel.');
            if ('POST' === $method) {
                return $this->createTokenResponse('test-token');
            }
            if (preg_match('~/public/persons/([45])$~', $url, $parts)) {
                return new MockResponse(json_encode([
                    'rId' => $parts[1], 'surName' => '4' === $parts[1] ? 'van' : 'ten',
                ], JSON_THROW_ON_ERROR));
            }
            parse_str(parse_url($url, PHP_URL_QUERY), $query);
            self::assertSame('14', $query['divisionid']);
            if (isset($query['phone'])) {
                $phoneQueries[] = $query['phone'];
                return $this->createSearchResponse(in_array($query['phone'], ['+31600000000', '0031600000000'], true) ? [$people[0]] : []);
            }
            $matches = array_filter($people, static function (array $person) use ($query): bool {
                return (!isset($query['name']) || 0 === strcasecmp($person['name'], $query['name']))
                    && (!isset($query['firstname']) || $person['firstName'] === $query['firstname'])
                    && (!isset($query['initials']) || ($person['initials'] ?? '') === $query['initials'])
                    && (!isset($query['houseno']) || str_starts_with($person['houseNo'], $query['houseno']));
            });
            return $this->createSearchResponse(array_values($matches));
        });
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(AggregatedPersonSearchService::class, $this->createAggregatedPersonSearchService($http));
        $client->request('GET', '/api/v1/persons', $filters);
        self::assertResponseStatusCodeSame($status);
        $payload = json_decode($client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        if (400 === $status) {
            self::assertSame('unsupported_customer_search_filter', $payload['error']['code']);
            return;
        }

        foreach ($payload['items'] as $item) {
            if ('4' === $item['personId']) {
                self::assertSame('C.T.', $item['initials']);
                self::assertSame('van', $item['middleName']);
            }
        }
        if (isset($filters['phone'])) {
            self::assertCount(3, array_unique($phoneQueries));
        }
        self::assertEqualsCanonicalizing($expectedIds, array_column($payload['items'], 'personId'));
    }

    public static function abelSearchCases(): array
    {
        return [
            'surname' => [['name' => 'Van Dijk'], ['1', '2', '4']],
            'surname and given name' => [['name' => 'Van Dijk, Anna'], ['1']],
            'natural name order' => [['name' => 'Anna van Dijk'], ['1']],
            'formatted initials' => [['name' => 'C.T. van Dijk'], ['4']],
            'spaced initials' => [['name' => 'C. T. van Dijk'], ['4']],
            'compact initials in surname-first order' => [['name' => 'van Dijk, CT'], ['4']],
            'different insertion' => [['name' => 'C.T. de Dijk'], []],
            'unknown initials' => [['name' => 'X.Y. van Dijk'], []],
            'unknown name' => [['name' => 'Van Dijk, Alice'], []],
            'base number includes additions and excludes 120' => [['postalCode' => '1234AB', 'houseNumber' => '12'], ['1', '2']],
            'specific addition' => [['houseNumber' => '12A'], ['1']],
            'unknown addition' => [['houseNumber' => '12Z'], []],
            'national phone' => [['phone' => '0600000000'], ['1']],
            'international phone' => [['phone' => '+31 6 00000000'], ['1']],
            'international dial prefix' => [['phone' => '0031 6 00000000'], ['1']],
            'unknown phone' => [['phone' => '0600000001'], []],
            'unsupported IBAN' => [['iban' => 'NL00TEST'], [], 400],
            'unsupported birth date' => [['birthDate' => '2000-01-01', 'name' => 'Van Dijk'], [], 400],
        ];
    }

    public function testReadCustomersReturnsServiceUnavailableWhenSubscriptionSearchFails(): void
    {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'title' => 'TV Krant',
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'client' => 'HMC',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [
            $this->createTokenResponse('search-token'),
            new MockResponse('upstream broken', ['http_code' => 500]),
        ];

        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            AggregatedPersonSearchService::class,
            $this->createAggregatedPersonSearchService($httpClient),
        );

        $client->request('GET', '/api/v1/persons?name=broken');

        self::assertResponseStatusCodeSame(503);
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('customer_search_unavailable', $payload['error']['code']);
        self::assertCount(2, $requests);
    }

    public function testReadSubscriptionSummariesReturnsCurrentOrderStatus(): void
    {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'title' => 'TV Krant',
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'client' => 'HMC',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [
            $this->createTokenResponse('summary-token'),
            new MockResponse((string) json_encode([
                'content' => [
                    [
                        'rId' => '9001',
                        'activeTo' => '2099-01-01',
                        'orderItem' => ['product' => ['name' => 'Mikrogids']],
                    ],
                ],
            ], \JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];
        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            SubscriptionSummaryService::class,
            $this->createSubscriptionSummaryService($httpClient),
        );

        $client->request(
            'POST',
            '/api/v1/persons/subscription-summaries',
            server: ['CONTENT_TYPE' => 'application/json'],
            content: (string) json_encode([
                'persons' => [
                    ['personId' => '11860448', 'credentialKey' => 'tvk'],
                    ['personId' => '11860448', 'credentialKey' => 'tvk'],
                ],
            ], \JSON_THROW_ON_ERROR),
        );

        self::assertResponseIsSuccessful();
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertCount(1, $payload['items']);
        self::assertSame('loaded', $payload['items'][0]['state']);
        self::assertSame(1, $payload['items'][0]['activeCount']);
        self::assertSame([['magazine' => 'Mikrogids']], $payload['items'][0]['activeSubscriptions']);
        self::assertCount(2, $requests);
    }

    public function testReadSubscriptionSummariesRejectsMoreThanTwentyUniquePersons(): void
    {
        $client = $this->createAuthenticatedClient();
        $persons = [];
        for ($personId = 1; $personId <= 21; ++$personId) {
            $persons[] = ['personId' => (string) $personId, 'credentialKey' => 'tvk'];
        }

        $client->request(
            'POST',
            '/api/v1/persons/subscription-summaries',
            server: ['CONTENT_TYPE' => 'application/json'],
            content: (string) json_encode(['persons' => $persons], \JSON_THROW_ON_ERROR),
        );

        self::assertResponseStatusCodeSame(400);
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('invalid_payload', $payload['error']['code']);
    }

    public function testReadCustomerUsesSubscriptionApiDetailAdapterAndHydratesOrders(): void
    {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'title' => 'TV Krant',
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'client' => 'HMC',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [
            $this->createTokenResponse('detail-token'),
            new MockResponse((string) json_encode([
                'rId' => '11860448',
                'personNumber' => '41929371',
                'division' => ['rId' => '14'],
                'firstName' => 'Wiesje',
                'surName' => 'van',
                'lastName' => 'Meeringa',
                'initials' => 'W',
                'addressType' => ['name' => 'Mevrouw'],
                'contacts' => [
                    'addresses' => [
                        [
                            'address' => [
                                'street' => 'Dorpsstraat',
                                'postCode' => '1217AA',
                                'city' => 'Hilversum',
                                'housenumber' => [
                                    'housenumber' => '10',
                                ],
                            ],
                        ],
                    ],
                    'emails' => [
                        ['emailAddress' => 'wiesje@example.nl'],
                    ],
                    'phones' => [
                        ['number' => '0612345678'],
                    ],
                ],
                'payments' => [
                    'ibanItems' => [
                        [
                        'iban' => 'NL91ABNA0417164300',
                    ],
                    ],
                ],
                'references' => [
                    [
                        'origin' => 'PPA',
                        'identifier' => 'REF-11860448',
                    ],
                ],
            ], \JSON_THROW_ON_ERROR), ['http_code' => 200]),
            new MockResponse(json_encode(['address' => ['street' => 'Dorpsstraat', 'postCode' => '1217AA',
                'city' => 'Hilversum', 'housenumber' => ['housenumber' => '10']]])),
            new MockResponse((string) json_encode([
                'content' => [
                    [
                        'rId' => '9001',
                        'orderNumber' => 'SO-9001',
                        'orderStartDate' => '2024-01-01',
                        'orderEndDate' => '2999-12-31',
                        'activeFrom' => '2024-01-01',
                        'activeTo' => '2999-12-31',
                        'termination' => ['terminationDate' => '2024-06-30'],
                        'division' => ['rId' => '14'],
                        'orderItem' => [
                            'product' => [
                                'name' => 'Mikrogids',
                            ],
                        ],
                    ],
                ],
                'pageNumber' => 0,
                'pageSize' => 500,
                'totalElements' => 1,
                'totalPages' => 1,
            ], \JSON_THROW_ON_ERROR), ['http_code' => 200]),
        ];

        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            PersonDetailService::class,
            $this->createPersonDetailService($httpClient),
        );

        $client->request(
            'GET',
            '/api/v1/persons/11860448?credentialKey=tvk&sourceSystem=subscription-api',
            server: [
                'HTTP_X_KIWI_WORKFLOW_SESSION_ID' => 'workflow-profile-audit',
                'HTTP_X_KIWI_CONTEXT_GENERATION' => '7',
                'HTTP_X_KIWI_CUSTOMER_PERSON_ID' => '11860448',
                'HTTP_X_KIWI_CUSTOMER_CREDENTIAL_KEY' => 'tvk',
                'HTTP_X_KIWI_CUSTOMER_SOURCE_SYSTEM' => 'subscription-api',
                'HTTP_X_KIWI_CUSTOMER_DIVISION_ID' => '14',
                'HTTP_X_KIWI_CUSTOMER_MANDANT' => 'HMC',
            ],
        );

        self::assertResponseIsSuccessful();
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);

        self::assertSame('11860448', $payload['personId']);
        self::assertSame('41929371', $payload['personNumber']);
        self::assertSame('Wiesje', $payload['firstName']);
        self::assertSame('van', $payload['middleName']);
        self::assertSame('Meeringa', $payload['lastName']);
        self::assertSame('Mevr.', $payload['salutation']);
        self::assertSame('1217AA', $payload['postalCode']);
        self::assertSame('10', $payload['houseNumber']);
        self::assertSame('Dorpsstraat 10', $payload['address']);
        self::assertSame('wiesje@example.nl', $payload['email']);
        self::assertSame('0612345678', $payload['phone']);
        self::assertSame('tvk', $payload['credentialKey']);
        self::assertSame('HMC', $payload['mandant']);
        self::assertSame('14', $payload['divisionId']);
        self::assertSame('subscription-api', $payload['sourceSystem']);
        self::assertTrue($payload['editing']['roleCanWrite']);
        self::assertFalse($payload['editing']['operations']['bank.delete']['enabled']);
        self::assertSame('upstream_concurrency_unverified', $payload['editing']['operations']['person.update']['reason']);
        self::assertSame('NL91ABNA0417164300', $payload['iban']);
        self::assertSame([['origin' => 'PPA', 'identifier' => 'REF-11860448']], $payload['references']);
        self::assertCount(1, $payload['subscriptions']);
        self::assertSame('SO-9001', $payload['subscriptions'][0]['orderNumber']);
        self::assertSame('Mikrogids', $payload['subscriptions'][0]['magazine']);
        self::assertSame('cancelled', $payload['subscriptions'][0]['status']);
        self::assertSame('2024-06-30', $payload['subscriptions'][0]['endDate']);
        self::assertSame('2024-06-30', $payload['subscriptions'][0]['lastEdition']);

        self::assertCount(4, $requests);
        self::assertSame(
            'https://example.invalid/subscription/public/persons/11860448',
            $requests[1]['url'],
        );
        self::assertSame(
            'https://example.invalid/subscription/public/orders?page=0&pagesize=500&customerPersonId=11860448',
            $requests[3]['url'],
        );

        $requestId = $client->getResponse()->headers->get('X-Kiwi-Request-Id');
        $auditEvent = $this->readAuditEventForResponse($requestId);
        self::assertSame('CUSTOMER_PROFILE_OPENED', $auditEvent['action']);
        self::assertSame('success', $auditEvent['result']);
        self::assertSame('workflow-profile-audit', $auditEvent['workflow_session_id']);
        self::assertSame(7, (int) $auditEvent['context_generation']);
        self::assertSame([
            'personId' => '11860448',
            'credentialKey' => 'tvk',
            'sourceSystem' => 'subscription-api',
            'divisionId' => '14',
            'mandant' => 'HMC',
        ], $auditEvent['customer_reference']);
        self::assertSame(1, $this->countAuditEventsForRequest($requestId));
    }

    /**
     * @dataProvider provideSubscriptionDetailFailureCases
     */
    public function testReadCustomerMapsSubscriptionDetailErrors(
        int $upstreamStatusCode,
        int $expectedStatusCode,
        string $expectedErrorCode,
    ): void {
        $this->useSubscriptionApiClientSecrets([
            'tvk' => [
                'title' => 'TV Krant',
                'username' => 'tvk-user',
                'password' => 'tvk-password',
                'client_search' => 'yes',
                'client' => 'HMC',
                'divisionid' => '14',
            ],
        ]);

        $requests = [];
        $responses = [
            $this->createTokenResponse('detail-token'),
            new MockResponse('[]', ['http_code' => $upstreamStatusCode]),
        ];

        $httpClient = $this->createMockHttpClient($requests, $responses);
        $client = $this->createAuthenticatedClient();
        static::getContainer()->set(
            PersonDetailService::class,
            $this->createPersonDetailService($httpClient),
        );

        $client->request('GET', '/api/v1/persons/11860448?credentialKey=tvk&sourceSystem=subscription-api');

        self::assertResponseStatusCodeSame($expectedStatusCode);
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame($expectedErrorCode, $payload['error']['code']);
    }

    /**
     * @return iterable<string, array{upstreamStatusCode:int, expectedStatusCode:int, expectedErrorCode:string}>
     */
    public static function provideSubscriptionDetailFailureCases(): iterable
    {
        yield 'not found' => [
            'upstreamStatusCode' => 404,
            'expectedStatusCode' => 404,
            'expectedErrorCode' => 'customer_not_found',
        ];

        yield 'invalid request' => [
            'upstreamStatusCode' => 400,
            'expectedStatusCode' => 400,
            'expectedErrorCode' => 'invalid_customer_lookup',
        ];

        yield 'upstream unavailable' => [
            'upstreamStatusCode' => 500,
            'expectedStatusCode' => 503,
            'expectedErrorCode' => 'customer_detail_unavailable',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function readAuditEventForResponse(?string $requestId): array
    {
        self::assertNotNull($requestId);

        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        $connection = $entityManager->getConnection();
        $event = $connection->fetchAssociative(
            'SELECT actor_identifier, action, result, workflow_session_id, context_generation, customer_reference, metadata FROM customer_audit_events WHERE request_id = ?',
            [$requestId],
        );
        self::assertIsArray($event);

        foreach (['customer_reference', 'metadata'] as $jsonField) {
            if (\is_string($event[$jsonField])) {
                $event[$jsonField] = json_decode($event[$jsonField], true, flags: \JSON_THROW_ON_ERROR);
            }
        }

        return $event;
    }

    private function countAuditEventsForRequest(?string $requestId): int
    {
        self::assertNotNull($requestId);

        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        $connection = $entityManager->getConnection();

        return (int) $connection->fetchOne(
            'SELECT COUNT(*) FROM customer_audit_events WHERE request_id = ?',
            [$requestId],
        );
    }

    /**
     * @param array<string, array<string, string>> $credentials
     */
    private function useSubscriptionApiClientSecrets(array $credentials): void
    {
        $this->previousClientSecretsPath = getenv('KIWI_CLIENT_SECRETS_PATH') ?: null;
        $this->tempDir = sys_get_temp_dir().'/kiwi-functional-customer-controller-'.bin2hex(random_bytes(4));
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

        file_put_contents($path, (string) json_encode($payload, \JSON_PRETTY_PRINT | \JSON_THROW_ON_ERROR));
        putenv(sprintf('KIWI_CLIENT_SECRETS_PATH=%s', $path));
    }

    /**
     * @param array<int, array{method:string, url:string, options:array<string, mixed>}> $requests
     * @param list<MockResponse> $responses
     */
    private function createMockHttpClient(array &$requests, array &$responses): MockHttpClient
    {
        return new MockHttpClient(function (string $method, string $url, array $options) use (&$requests, &$responses) {
            $requests[] = compact('method', 'url', 'options');

            if ([] === $responses) {
                throw new \RuntimeException(sprintf('Unexpected upstream request for "%s".', $url));
            }

            return array_shift($responses);
        });
    }

    private function createAggregatedPersonSearchService(MockHttpClient $httpClient): AggregatedPersonSearchService
    {
        $configProvider = new HupApiConfigProvider(new ClientSecretsLoader(dirname(__DIR__, 2)));
        $tokenProvider = new WebaboAccessTokenProvider($configProvider, $httpClient);
        $personSearchClient = new PersonSearchClient($configProvider, $tokenProvider, $httpClient);
        $multiCredentialSearchService = new MultiCredentialPersonSearchService($configProvider, $personSearchClient);

        return new AggregatedPersonSearchService(
            $configProvider,
            $multiCredentialSearchService,
            new PersonSearchResultNormalizer(),
            $personSearchClient,
        );
    }

    private function createPersonDetailService(MockHttpClient $httpClient): PersonDetailService
    {
        $configProvider = new HupApiConfigProvider(new ClientSecretsLoader(dirname(__DIR__, 2)));
        $tokenProvider = new WebaboAccessTokenProvider($configProvider, $httpClient);
        $personSearchClient = new PersonSearchClient($configProvider, $tokenProvider, $httpClient);

        return new PersonDetailService(
            $configProvider,
            $personSearchClient,
            new PersonSearchResultNormalizer(),
            new SubscriptionOrderNormalizer(),
        );
    }

    private function createSubscriptionSummaryService(MockHttpClient $httpClient): SubscriptionSummaryService
    {
        $configProvider = new HupApiConfigProvider(new ClientSecretsLoader(dirname(__DIR__, 2)));
        $tokenProvider = new WebaboAccessTokenProvider($configProvider, $httpClient);
        $personSearchClient = new PersonSearchClient($configProvider, $tokenProvider, $httpClient);

        return new SubscriptionSummaryService(
            $configProvider,
            $personSearchClient,
            new SubscriptionOrderNormalizer(),
        );
    }

    /**
     * @param list<array<string, mixed>> $content
     */
    private function createSearchResponse(array $content): MockResponse
    {
        return new MockResponse((string) json_encode([
            'content' => $content,
            'pageNumber' => 0,
            'pageSize' => count($content),
            'totalElements' => count($content),
            'totalPages' => 1,
        ], \JSON_THROW_ON_ERROR), ['http_code' => 200]);
    }

    private function createTokenResponse(string $accessToken): MockResponse
    {
        return new MockResponse((string) json_encode([
            'access_token' => $accessToken,
            'expires_in' => 3600,
        ], \JSON_THROW_ON_ERROR), ['http_code' => 200]);
    }
}
