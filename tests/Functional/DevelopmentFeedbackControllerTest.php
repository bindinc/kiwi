<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Entity\DevelopmentFeedbackReport;
use App\Entity\DevelopmentFeedbackScreenshot;
use App\Service\DevelopmentFeedback\DevelopmentFeedbackSchemaManager;
use App\Service\DevelopmentFeedback\SignedScreenshotUrlGenerator;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;

final class DevelopmentFeedbackControllerTest extends WebTestCase
{
    use AuthenticatedClientTrait;

    private array $previousEnv = [];

    protected function setUp(): void
    {
        $this->previousEnv = [
            'CONTEXTUAL_FEEDBACK_ENABLED' => getenv('CONTEXTUAL_FEEDBACK_ENABLED') ?: null,
            'CONTEXTUAL_FEEDBACK_WEBHOOK_URL' => getenv('CONTEXTUAL_FEEDBACK_WEBHOOK_URL') ?: null,
            'CONTEXTUAL_FEEDBACK_ORIGINAL_DATA_WEBHOOK_URL' => getenv('CONTEXTUAL_FEEDBACK_ORIGINAL_DATA_WEBHOOK_URL') ?: null,
            'CONTEXTUAL_FEEDBACK_MAX_IMAGE_BYTES' => getenv('CONTEXTUAL_FEEDBACK_MAX_IMAGE_BYTES') ?: null,
        ];
        putenv('CONTEXTUAL_FEEDBACK_ENABLED=1');
        putenv('CONTEXTUAL_FEEDBACK_WEBHOOK_URL');
        putenv('CONTEXTUAL_FEEDBACK_ORIGINAL_DATA_WEBHOOK_URL');
        putenv('CONTEXTUAL_FEEDBACK_MAX_IMAGE_BYTES=3145728');
    }

    protected function tearDown(): void
    {
        try {
            $container = static::getContainer();
            if ($container->has(EntityManagerInterface::class)) {
                /** @var EntityManagerInterface $entityManager */
                $entityManager = $container->get(EntityManagerInterface::class);
                $entityManager->getConnection()->executeStatement('DROP TABLE IF EXISTS development_feedback_screenshots');
                $entityManager->getConnection()->executeStatement('DROP TABLE IF EXISTS development_feedback_reports');
                $entityManager->getConnection()->executeStatement('DROP TABLE IF EXISTS development_feedback_configuration');
                $entityManager->getConnection()->close();
            }
        } catch (\Throwable) {
        }

        foreach ($this->previousEnv as $name => $value) {
            null === $value ? putenv($name) : putenv($name.'='.$value);
        }

        parent::tearDown();
    }

    public function testSubmitRequiresAuthentication(): void
    {
        $client = static::createClient();
        $client->request('POST', '/api/v1/development-feedback');

        self::assertResponseStatusCodeSame(401);
    }

    public function testSettingsRequireAdministratorOrSupervisorRole(): void
    {
        $normalUser = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $normalUser->request('GET', '/api/v1/development-feedback/settings');
        self::assertResponseStatusCodeSame(403);

        self::ensureKernelShutdown();
        $administrator = $this->createAuthenticatedClient(['bink8s.app.kiwi.admin']);
        $administrator->request('GET', '/api/v1/development-feedback/settings');
        self::assertResponseIsSuccessful();

        self::ensureKernelShutdown();
        $supervisor = $this->createAuthenticatedClient(['bink8s.app.kiwi.supervisor']);
        $supervisor->request('GET', '/api/v1/development-feedback/settings');
        self::assertResponseIsSuccessful();
    }

    public function testAbelRoutingRequiresAdminAndRejectsUnknownEnvironments(): void
    {
        $path = '/api/v1/settings/abel';
        $supervisor = $this->createAuthenticatedClient(['bink8s.app.kiwi.supervisor']);
        $supervisor->request('GET', $path);
        self::assertResponseStatusCodeSame(403);
        $supervisor->jsonRequest('PUT', $path, ['personal' => 'AbelO', 'global' => 'AbelT']);
        self::assertResponseStatusCodeSame(403);

        self::ensureKernelShutdown();
        $admin = $this->createAuthenticatedClient(['bink8s.app.kiwi.admin']);
        $admin->request('GET', $path);
        self::assertResponseIsSuccessful();
        $original = json_decode($admin->getResponse()->getContent(), true, flags: JSON_THROW_ON_ERROR);
        $admin->jsonRequest('PUT', $path, ['personal' => 'unknown', 'global' => 'AbelT']);
        self::assertResponseStatusCodeSame(400);
        $admin->request('GET', $path);
        self::assertSame($original, json_decode($admin->getResponse()->getContent(), true, flags: JSON_THROW_ON_ERROR));
    }

    public function testAdministratorCanUpdateGlobalFeedbackAndTeamsSettings(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.admin']);

        $client->request('PUT', '/api/v1/development-feedback/settings', server: ['CONTENT_TYPE' => 'application/json'], content: json_encode([
            'feedbackEnabled' => false,
            'webhookUrl' => 'https://workflow.example/webhook',
            'originalDataWebhookUrl' => 'https://workflow.example/original-data',
            'publicBaseUrl' => 'https://bdc.rtvmedia.org/kiwi-preview',
            'imageTtlDays' => 14,
            'maxImageBytes' => 2097152,
        ], \JSON_THROW_ON_ERROR));

        self::assertResponseIsSuccessful();
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertFalse($payload['feedbackEnabled']);
        self::assertTrue($payload['teamsWebhookConfigured']);
        self::assertSame('database', $payload['teamsWebhookSource']);
        self::assertTrue($payload['originalDataWebhookConfigured']);
        self::assertSame('database', $payload['originalDataWebhookSource']);
        self::assertSame('https://bdc.rtvmedia.org/kiwi-preview', $payload['publicBaseUrl']);
        self::assertSame(14, $payload['imageTtlDays']);
        self::assertSame(2097152, $payload['maxImageBytes']);
        self::assertArrayNotHasKey('webhookUrl', $payload);
    }

    public function testSubmitRejectsNonPngScreenshot(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($this->validPayload(), \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile('not png', 'text/plain'),
            'originalScreenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(400);
        $payload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('invalid_screenshot', $payload['error']['code']);
    }

    public function testSubmitRejectsOversizedScreenshot(): void
    {
        putenv('CONTEXTUAL_FEEDBACK_MAX_IMAGE_BYTES=10');
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($this->validPayload(), \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
            'originalScreenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(413);
    }

    public function testSubmitRejectsUnsupportedTeamsScreenshotVariant(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $payload = $this->validPayload();
        $payload['teamsScreenshotVariant'] = 'both';

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($payload, \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
            'originalScreenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(400);
        $responsePayload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('invalid_payload', $responsePayload['error']['code']);
    }

    public function testSubmitStoresReportAndScreenshot(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($this->validPayload(), \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
            'originalScreenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(201);
        $responsePayload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('stored_with_warning', $responsePayload['status']);
        self::assertSame('not_configured', $responsePayload['teamsDeliveryStatus']);
        self::assertSame('pseudonymized', $responsePayload['teamsScreenshotVariant']);
        self::assertSame('skipped', $responsePayload['originalDataDeliveryStatus']);

        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        self::assertSame(1, (int) $entityManager->getConnection()->fetchOne('SELECT COUNT(*) FROM development_feedback_reports'));
        self::assertSame(2, (int) $entityManager->getConnection()->fetchOne('SELECT COUNT(*) FROM development_feedback_screenshots'));
        self::assertSame(1, (int) $entityManager->getConnection()->fetchOne("SELECT COUNT(*) FROM development_feedback_screenshots WHERE variant = 'pseudonymized'"));
        self::assertSame(1, (int) $entityManager->getConnection()->fetchOne("SELECT COUNT(*) FROM development_feedback_screenshots WHERE variant = 'original'"));
    }

    public function testSubmitStoresFeedbackWithoutScreenshot(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $payload = $this->validPayload();
        $payload['selectionKind'] = DevelopmentFeedbackReport::SELECTION_NONE;
        unset($payload['teamsScreenshotVariant'], $payload['selectedElement']);
        $payload['annotations'] = [];

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($payload, \JSON_THROW_ON_ERROR),
        ]);

        self::assertResponseStatusCodeSame(201);
        $responsePayload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('stored_with_warning', $responsePayload['status']);
        self::assertNull($responsePayload['teamsScreenshotVariant']);
        self::assertSame('not_configured', $responsePayload['teamsDeliveryStatus']);
        self::assertSame('skipped', $responsePayload['originalDataDeliveryStatus']);

        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        $report = $entityManager->getConnection()->fetchAssociative(
            'SELECT selection_kind, selected_element_tag, selected_element_rect_json FROM development_feedback_reports',
        );
        self::assertSame(DevelopmentFeedbackReport::SELECTION_NONE, $report['selection_kind']);
        self::assertNull($report['selected_element_tag']);
        self::assertNull($report['selected_element_rect_json']);
        self::assertSame(0, (int) $entityManager->getConnection()->fetchOne('SELECT COUNT(*) FROM development_feedback_screenshots'));
    }

    public function testSubmitRejectsASingleScreenshotVariant(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($this->validPayload(), \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(400);
        $responsePayload = json_decode((string) $client->getResponse()->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame('invalid_screenshot', $responsePayload['error']['code']);
    }

    public function testSubmitInfersAreaSelectionForLegacyScreenshotPayload(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $payload = $this->validPayload();
        unset($payload['selectionKind']);
        $payload['selectedElement']['tag'] = 'area';
        $payload['selectedElement']['label'] = 'Custom screenshot area';
        $payload['selectedElement']['selector'] = 'viewport-area';

        $client->request('POST', '/api/v1/development-feedback', [
            'payload' => json_encode($payload, \JSON_THROW_ON_ERROR),
        ], [
            'screenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
            'originalScreenshot' => $this->createUploadedFile($this->pngBytes(), 'image/png'),
        ]);

        self::assertResponseStatusCodeSame(201);
        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        self::assertSame(
            DevelopmentFeedbackReport::SELECTION_AREA,
            $entityManager->getConnection()->fetchOne('SELECT selection_kind FROM development_feedback_reports'),
        );
    }

    public function testScreenshotEndpointServesValidTokenAndRejectsInvalidOrExpiredTokens(): void
    {
        $client = static::createClient();
        $token = 'known-token';
        $this->persistScreenshotReport('dddddddd-dddd-4ddd-8ddd-dddddddddddd', $token, new \DateTimeImmutable('+1 day'));

        $client->request('GET', '/api/v1/development-feedback/screenshots/dddddddd-dddd-4ddd-8ddd-dddddddddddd/known-token.png');
        self::assertResponseIsSuccessful();
        self::assertSame('image/png', $client->getResponse()->headers->get('Content-Type'));
        self::assertSame($this->pngBytes(), $client->getResponse()->getContent());
        self::assertTrue($client->getResponse()->headers->hasCacheControlDirective('no-store'));
        self::assertTrue($client->getResponse()->headers->hasCacheControlDirective('private'));
        self::assertFalse($client->getResponse()->headers->hasCacheControlDirective('max-age'));

        $client->request('GET', '/api/v1/development-feedback/screenshots/dddddddd-dddd-4ddd-8ddd-dddddddddddd/wrong.png');
        self::assertResponseStatusCodeSame(404);

        $this->persistScreenshotReport('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'expired-token', new \DateTimeImmutable('-1 day'));
        $client->request('GET', '/api/v1/development-feedback/screenshots/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/expired-token.png');
        self::assertResponseStatusCodeSame(404);
    }

    public function testOldImagesAndReportsAreUnavailableEvenWithLongLivedTokens(): void
    {
        $client = static::createClient();
        $now = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $expired = $now->modify('-14 days');
        $future = $now->modify('+30 days');
        $this->persistScreenshotReport('old-report', 'report-token', $future, $expired, $now);
        $this->persistScreenshotReport('old-image', 'image-token', $future, $now, $expired);

        foreach (['old-report/report-token', 'old-image/image-token'] as $path) {
            $client->request('GET', '/api/v1/development-feedback/screenshots/'.$path.'.png');
            self::assertResponseStatusCodeSame(404);
        }
    }

    public function testSettingsCapLegacyDatabaseValuesAndAcceptOnlyOneToFourteenDays(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.admin']);
        $client->request('GET', '/api/v1/development-feedback/settings');
        $connection = static::getContainer()->get(EntityManagerInterface::class)->getConnection();
        $connection->executeStatement('UPDATE development_feedback_configuration SET image_ttl_days = 365');
        static::getContainer()->get(EntityManagerInterface::class)->clear();
        $client->request('GET', '/api/v1/development-feedback/settings');
        self::assertSame(14, json_decode($client->getResponse()->getContent(), true)['imageTtlDays']);

        foreach ([1, 14] as $days) {
            $client->jsonRequest('PUT', '/api/v1/development-feedback/settings', ['imageTtlDays' => $days]);
            self::assertResponseIsSuccessful();
            self::assertSame($days, json_decode($client->getResponse()->getContent(), true)['imageTtlDays']);
        }
        foreach ([0, 15, 365, 1.5] as $days) {
            $client->jsonRequest('PUT', '/api/v1/development-feedback/settings', ['imageTtlDays' => $days]);
            self::assertResponseStatusCodeSame(400);
        }
    }

    private function persistScreenshotReport(
        string $publicId,
        string $token,
        \DateTimeImmutable $expiresAt,
        ?\DateTimeImmutable $reportCreatedAt = null,
        ?\DateTimeImmutable $screenshotCreatedAt = null,
    ): void {
        /** @var DevelopmentFeedbackSchemaManager $schemaManager */
        $schemaManager = static::getContainer()->get(DevelopmentFeedbackSchemaManager::class);
        $schemaManager->ensureSchema();

        /** @var EntityManagerInterface $entityManager */
        $entityManager = static::getContainer()->get(EntityManagerInterface::class);
        /** @var SignedScreenshotUrlGenerator $urlGenerator */
        $urlGenerator = static::getContainer()->get(SignedScreenshotUrlGenerator::class);

        $report = new DevelopmentFeedbackReport(
            $publicId,
            $reportCreatedAt ?? new \DateTimeImmutable('now', new \DateTimeZone('UTC')),
            'test@example.org',
            'Test User',
            'test@example.org',
            'local',
            'active',
            'https://example.org/kiwi',
            '/kiwi',
            1,
            1,
            1.0,
            'phpunit',
            DevelopmentFeedbackReport::SELECTION_ELEMENT,
            'button',
            'Button',
            'button',
            null,
            ['x' => 0, 'y' => 0, 'width' => 1, 'height' => 1],
            [],
            'Comment',
            'normal',
            'bug',
        );
        $screenshot = new DevelopmentFeedbackScreenshot(
            DevelopmentFeedbackScreenshot::VARIANT_PSEUDONYMIZED,
            'postgresql://development-feedback/screenshots/'.$publicId.'.png',
            'image/png',
            strlen($this->pngBytes()),
            1,
            1,
            hash('sha256', $this->pngBytes()),
            $urlGenerator->hashToken($token),
            $expiresAt,
            $screenshotCreatedAt ?? new \DateTimeImmutable('now', new \DateTimeZone('UTC')),
            $this->pngBytes(),
        );
        $report->setScreenshot($screenshot);
        $entityManager->persist($report);
        $entityManager->flush();
        $entityManager->clear();
    }

    /**
     * @return array<string, mixed>
     */
    private function validPayload(): array
    {
        return [
            'comment' => 'The start date picker overlaps the submit button.',
            'severity' => 'normal',
            'category' => 'bug',
            'selectionKind' => DevelopmentFeedbackReport::SELECTION_ELEMENT,
            'teamsScreenshotVariant' => 'pseudonymized',
            'pageUrl' => 'https://bdc.rtvmedia.org.local/kiwi/customer',
            'routePath' => '/kiwi/customer',
            'userAgent' => 'phpunit',
            'viewport' => [
                'width' => 1440,
                'height' => 900,
                'devicePixelRatio' => 1,
            ],
            'selectedElement' => [
                'tag' => 'button',
                'label' => 'Create subscription',
                'selector' => '[data-feedback-id="create-subscription"]',
                'textSample' => 'Create subscription',
                'rect' => [
                    'x' => 1020,
                    'y' => 742,
                    'width' => 180,
                    'height' => 44,
                ],
            ],
            'annotations' => [
                [
                    'type' => 'rectangle',
                    'x' => 1018,
                    'y' => 740,
                    'width' => 184,
                    'height' => 48,
                    'color' => '#f97316',
                ],
            ],
        ];
    }

    private function createUploadedFile(string $bytes, string $mimeType): UploadedFile
    {
        $path = tempnam(sys_get_temp_dir(), 'kiwi-feedback-');
        file_put_contents($path, $bytes);

        return new UploadedFile($path, 'screenshot.png', $mimeType, null, true);
    }

    private function pngBytes(): string
    {
        return base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lO2e0wAAAABJRU5ErkJggg==');
    }
}
