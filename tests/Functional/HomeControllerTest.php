<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Oidc\OidcClient;
use App\Security\OidcUser;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\MockObject\MockObject;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class HomeControllerTest extends WebTestCase
{
    use AuthenticatedClientTrait;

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

        parent::tearDown();
    }

    public function testRedirectsToLoginWhenUserIsNotLoggedIn(): void
    {
        $client = static::createClient();
        $client->request('GET', '/');

        self::assertResponseRedirects('/login?next=http://localhost/');
    }

    public function testRendersAccessDeniedForDisallowedRole(): void
    {
        $client = $this->createAuthenticatedClient(['no.access.role'], [
            'given_name' => 'Kiwi',
            'family_name' => 'User',
        ]);

        $client->request('GET', '/');

        self::assertResponseStatusCodeSame(403);
        $content = (string) $client->getResponse()->getContent();
        self::assertStringContainsString('Geen toegang tot Kiwi', $content);
        self::assertStringContainsString('no.access.role', $content);
        self::assertStringContainsString('method="post"', $content);
        self::assertStringContainsString('name="_csrf_token"', $content);
        self::assertStringContainsString('type="importmap"', $content);
        self::assertStringContainsString('static-page-i18n', $content);
    }

    public function testRendersReleaseVersionWithoutTranslationBinding(): void
    {
        $previousVersion = $_SERVER['APP_VERSION'] ?? null;
        $previousEnvVersion = $_ENV['APP_VERSION'] ?? null;
        // Symfony reads ENV before SERVER, including values loaded by the test bootstrap.
        $_ENV['APP_VERSION'] = $_SERVER['APP_VERSION'] = 'v9.8.7-rc.1';

        try {
            $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.user']);
            $crawler = $client->request('GET', '/');

            self::assertResponseIsSuccessful();
            self::assertSame('v9.8.7-rc.1', $crawler->filter('#kiwiVersion')->text());
            self::assertNull($crawler->filter('#kiwiVersion')->attr('data-i18n'));
        } finally {
            self::ensureKernelShutdown();
            if (null === $previousEnvVersion) {
                unset($_ENV['APP_VERSION']);
            } else {
                $_ENV['APP_VERSION'] = $previousEnvVersion;
            }
            if (null === $previousVersion) {
                unset($_SERVER['APP_VERSION']);
            } else {
                $_SERVER['APP_VERSION'] = $previousVersion;
            }
        }
    }

    /** @dataProvider deploymentRealms */
    public function testViewerSeesDeploymentEnvironmentNextToVersion(string $environment): void
    {
        $path = tempnam(sys_get_temp_dir(), 'kiwi-header-profile');
        $previous = getenv('KIWI_CLIENT_SECRETS_PATH');
        file_put_contents($path, json_encode(['hup' => [
            'hup_oidc_token' => 'https://auth.example.test/realms/'.strtoupper($environment).'/protocol/openid-connect/token',
        ]], JSON_THROW_ON_ERROR));
        putenv('KIWI_CLIENT_SECRETS_PATH='.$path);
        try {
            $viewer = $this->createAuthenticatedClient(['bink8s.app.kiwi.view']);
            $page = $viewer->request('GET', '/');
            self::assertSame($environment, $page->filter('.header-identity [data-personal-value]')->text());
            self::assertCount(1, $page->filter('#abelEnvironment [data-global-group][hidden]'));
            $viewer->request('GET', '/api/v1/abel-environments');
            self::assertResponseIsSuccessful();
            self::assertSame(['personal' => $environment, 'global' => $environment], json_decode($viewer->getResponse()->getContent(), true));
        } finally {
            unlink($path);
            putenv(false === $previous ? 'KIWI_CLIENT_SECRETS_PATH' : 'KIWI_CLIENT_SECRETS_PATH='.$previous);
        }
    }

    public static function deploymentRealms(): iterable
    {
        foreach (['AbelO', 'AbelT', 'AbelK', 'AbelP'] as $name) {
            yield $name => [$name];
        }
    }

    public static function applicationRoles(): iterable
    {
        foreach (['/kiwi', '/kiwi-preview'] as $prefix) {
            foreach (['admin', 'dev', 'supervisor', 'user', 'view'] as $role) {
                yield $prefix.' '.$role => [$prefix, $role];
            }
        }
    }

    /** @dataProvider applicationRoles */
    public function testProfileShowsApplicationRoleBelowName(string $prefix, string $role): void
    {
        $client = $this->createAuthenticatedClient([
            'bink8s.app.kiwi.'.$role,
            'bink8s.app.kiwi.mandant.tenant-example',
            'unrelated.role',
        ]);
        $crawler = $client->request('GET', '/', server: [
            'HTTP_X_FORWARDED_PREFIX' => $prefix,
            'REMOTE_ADDR' => '127.0.0.1',
        ]);

        self::assertResponseIsSuccessful();
        self::assertSame('KIWI '.$role, $crawler->filter('#agentStatusMenu .profile-menu-user-name + .profile-menu-roles')->text());
        self::assertCount(1, $crawler->filter('.profile-menu-role'));
    }

    public function testProfileShowsAllAssignedApplicationRolesOnce(): void
    {
        $client = $this->createAuthenticatedClient([
            'bink8s.app.kiwi.supervisor',
            'bink8s.app.kiwi.admin',
            'bink8s.app.kiwi.admin',
            'bink8s.app.kiwi.mandant.tenant-example',
        ]);
        $crawler = $client->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertSame(['KIWI admin', 'KIWI supervisor'], $crawler->filter('.profile-menu-role')->each(
            static fn ($node): string => $node->text(),
        ));
    }

    public function testLogoutRedirectsToLoggedOutPageWithCsrfToken(): void
    {
        $previousClientSecretsPath = getenv('OIDC_CLIENT_SECRETS');
        $missingClientSecretsPath = sys_get_temp_dir().'/kiwi-missing-oidc-'.uniqid('', true).'.json';
        putenv('OIDC_CLIENT_SECRETS='.$missingClientSecretsPath);

        try {
            $client = $this->createAuthenticatedClient(
                ['bink8s.app.kiwi.user'],
                ['name' => 'Kiwi User'],
                ['id_token' => 'id-token-value'],
            );

            $client->request('GET', '/');
            $content = (string) $client->getResponse()->getContent();
            self::assertSame(1, preg_match('/name="_csrf_token" value="([^"]+)"/', $content, $matches));
            $csrfToken = $matches[1];

            $client->request('POST', '/app-logout', [
                '_csrf_token' => $csrfToken,
            ]);

            self::assertResponseRedirects('/logged-out');
        } finally {
            if (false === $previousClientSecretsPath) {
                putenv('OIDC_CLIENT_SECRETS');
            } else {
                putenv('OIDC_CLIENT_SECRETS='.$previousClientSecretsPath);
            }
        }
    }

    public function testLogoutDoesNotAllowGetRequests(): void
    {
        $client = $this->createAuthenticatedClient(
            ['bink8s.app.kiwi.user'],
            ['name' => 'Kiwi User'],
            ['id_token' => 'id-token-value'],
        );

        $client->request('GET', '/app-logout');

        self::assertResponseStatusCodeSame(405);
    }

    public function testLoginAndAssetsUseForwardedPrefix(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.user'], [
            'given_name' => 'Kiwi',
            'family_name' => 'User',
        ]);

        $client->request('GET', '/', server: [
            'HTTP_X_FORWARDED_PROTO' => 'https',
            'HTTP_X_FORWARDED_HOST' => 'bdc.rtvmedia.org.local',
            'HTTP_X_FORWARDED_PREFIX' => '/kiwi-preview',
            'REMOTE_ADDR' => '127.0.0.1',
        ]);

        $content = $client->getResponse()->getContent();
        self::assertStringContainsString('data-kiwi-base-path="/kiwi-preview"', $content);
        self::assertMatchesRegularExpression('#/kiwi-preview/assets/css/styles(?:-[A-Za-z0-9_-]+)?\.css#', $content);
        self::assertStringContainsString('type="importmap"', $content);
        self::assertStringContainsString('"app"', $content);
        self::assertStringContainsString('window.kiwiAssetPaths', $content);
        self::assertStringContainsString('callAgentRuntime:', $content);
        self::assertStringContainsString('subscriptionRoleRuntime:', $content);

        self::ensureKernelShutdown();
        $client = static::createClient();
        $client->request('GET', '/login', server: [
            'HTTP_X_FORWARDED_PROTO' => 'https',
            'HTTP_X_FORWARDED_HOST' => 'bdc.rtvmedia.org.local',
            'HTTP_X_FORWARDED_PREFIX' => '/kiwi-preview',
            'REMOTE_ADDR' => '127.0.0.1',
        ]);

        $location = $client->getResponse()->headers->get('Location');
        self::assertNotNull($location);
        self::assertStringContainsString('redirect_uri=https%3A%2F%2Fbdc.rtvmedia.org.local%2Fkiwi-preview%2Fauth%2Fcallback', $location);
        self::assertStringNotContainsString('User.Read', $location);

        $query = [];
        parse_str((string) parse_url($location, \PHP_URL_QUERY), $query);
        self::assertSame('openid email profile', $query['scope'] ?? null);
    }

    public function testSessionAuthenticatedUserCanRenderHome(): void
    {
        $client = $this->createAuthenticatedClient(
            ['bink8s.app.kiwi.user'],
            [
                'given_name' => 'Kiwi',
                'family_name' => 'User',
                'preferred_username' => 'kiwi-user',
                'roles' => ['bink8s.app.kiwi.user'],
            ],
        );
        $client->loginUser(
            OidcUser::fromProfile([
                'given_name' => 'Kiwi',
                'family_name' => 'User',
                'preferred_username' => 'kiwi-user',
                'roles' => ['bink8s.app.kiwi.user'],
            ], ['bink8s.app.kiwi.user']),
            'main',
        );

        $client->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertStringContainsString('Kiwi User', (string) $client->getResponse()->getContent());
    }

    public function testNewSubscriptionOffersBothWebaboPaymentMethods(): void
    {
        $client = $this->createAuthenticatedClient(['bink8s.app.kiwi.user']);
        $crawler = $client->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertCount(1, $crawler->filter('input[name="subPayment"][value="B"][checked]'));
        self::assertCount(1, $crawler->filter('input[name="subPayment"][value="AC"]'));
        self::assertCount(1, $crawler->filter('#subIBAN[required]'));
        self::assertSelectorTextSame('label[for="subPaymentInstruction"] .payment-text', 'Factuur');
    }

    public function testFeedbackSettingsCogOnlyRendersForAdministratorsAndSupervisors(): void
    {
        $developer = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $developer->request('GET', '/');
        self::assertResponseIsSuccessful();
        self::assertStringNotContainsString('id="contextualFeedbackSettingsButton"', (string) $developer->getResponse()->getContent());

        self::ensureKernelShutdown();
        $administrator = $this->createAuthenticatedClient(['bink8s.app.kiwi.admin']);
        $administrator->request('GET', '/');
        self::assertResponseIsSuccessful();
        self::assertStringContainsString('id="contextualFeedbackSettingsButton"', (string) $administrator->getResponse()->getContent());

        self::ensureKernelShutdown();
        $supervisor = $this->createAuthenticatedClient(['bink8s.app.kiwi.supervisor']);
        $supervisor->request('GET', '/');
        self::assertResponseIsSuccessful();
        self::assertStringContainsString('id="contextualFeedbackSettingsButton"', (string) $supervisor->getResponse()->getContent());
    }

    public function testFeedbackButtonRendersAtBodyLevelForAllowedRoles(): void
    {
        $developer = $this->createAuthenticatedClient(['bink8s.app.kiwi.dev']);
        $crawler = $developer->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertCount(1, $crawler->filter('body > #contextualFeedbackButton'));
        self::assertCount(0, $crawler->filter('.header #contextualFeedbackButton'));
        $feedbackButton = $crawler->filter('#contextualFeedbackButton')->getNode(0);
        self::assertInstanceOf(\DOMElement::class, $feedbackButton);
        self::assertTrue($feedbackButton->hasAttribute('hidden'));

        self::ensureKernelShutdown();
        $user = $this->createAuthenticatedClient(['bink8s.app.kiwi.user']);
        $crawler = $user->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertCount(0, $crawler->filter('#contextualFeedbackButton'));
    }
}
