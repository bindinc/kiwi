<?php

declare(strict_types=1);

namespace App\Webabo;

use App\Http\ApiProblemException;
use App\Config\ClientSecretsLoader;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class AbelRoutingSettings
{
    private const REQUEST_ROUTES = '_kiwi_abel_routes';

    public function __construct(
        private Connection $db,
        private ClientSecretsLoader $config,
        private RequestStack $requests,
        #[Autowire('%env(bool:KIWI_HUP_PREVIEW)%')] private bool $preview,
    ) {}

    /** @return array{personal:string, global:string} */
    public function read(): array
    {
        if ($this->db->fetchOne("SELECT to_regclass('kiwi_abel_routing')") !== null) {
            $row = $this->db->fetchAssociative('SELECT personal, catalog FROM kiwi_abel_routing WHERE track = ?', [$this->track()]);
            if ($row) {
                return ['personal' => $row['personal'], 'global' => $row['catalog']];
            }
        }

        return $this->preview ? ['personal' => 'AbelO', 'global' => 'AbelT'] : ['personal' => 'default', 'global' => 'default'];
    }

    public function save(array $choices, callable $applyChanges): void
    {
        foreach (['personal', 'global'] as $scope) {
            if (!in_array($choices[$scope] ?? null, ['AbelO', 'AbelT', 'default'], true)) {
                throw new ApiProblemException(400, 'invalid_payload', 'Invalid Abel environment');
            }
        }

        $this->db->transactional(function () use ($choices, $applyChanges): void {
            $cache = $this->preview ? 'webabo_offers_preview_cache' : 'webabo_offers_cache';
            $this->db->executeQuery('SELECT pg_advisory_xact_lock(hashtext(?))', [$cache]);
            $previous = $this->read();
            $this->db->executeStatement('CREATE TABLE IF NOT EXISTS kiwi_abel_routing (track VARCHAR(12) PRIMARY KEY, personal VARCHAR(12) NOT NULL, catalog VARCHAR(12) NOT NULL)');
            $this->db->executeStatement('INSERT INTO kiwi_abel_routing (track, personal, catalog) VALUES (?, ?, ?) ON CONFLICT (track) DO UPDATE SET personal = EXCLUDED.personal, catalog = EXCLUDED.catalog',
                [$this->track(), $choices['personal'], $choices['global']]);
            $request = $this->requests->getMainRequest();
            $request?->attributes->set(self::REQUEST_ROUTES, $choices);
            try {
                $applyChanges($previous);
            } finally {
                $request?->attributes->remove(self::REQUEST_ROUTES);
            }
        });
    }

    public function personalSection(): string
    {
        return $this->section('personal', $this->preview ? 'hup_preview' : 'hup');
    }

    public function section(string $scope, string $default): string
    {
        return match ($this->requestChoices()[$scope]) {
            'AbelT' => 'hup_preview_offers',
            'AbelO' => 'hup_preview',
            'default' => $default,
        };
    }

    /** @return array{personal:string, global:string} */
    private function requestChoices(): array
    {
        // An in-flight API call must resolve its URL and token against the same settings.
        $request = $this->requests->getMainRequest();
        $routes = $request?->attributes->get(self::REQUEST_ROUTES);
        if ($routes === null) {
            $routes = $this->read();
            $request?->attributes->set(self::REQUEST_ROUTES, $routes);
        }

        return $routes;
    }

    /** @return array{personal:?string, global:?string} */
    public function environments(?array $choices = null): array
    {
        $choices ??= $this->requestChoices();
        $defaults = $this->preview ? ['personal' => 'AbelO', 'global' => 'AbelT'] : [];
        foreach ($choices as $scope => $choice) {
            if ('default' === $choice) {
                $choices[$scope] = $defaults[$scope] ?? $this->deploymentEnvironment($scope);
            }
        }

        return $choices;
    }

    public function hasWebaboCatalog(): bool
    {
        return 'AbelO' !== $this->environments()['global'];
    }

    private function deploymentEnvironment(string $scope): ?string
    {
        $profile = $this->config->getSection('hup');
        $realmPath = parse_url((string) ($profile['hup_oidc_token'] ?? ''), PHP_URL_PATH);
        if (preg_match('~/realms/abel([otkp])(?:/|$)~i', (string) $realmPath, $match)) {
            return 'Abel'.strtoupper($match[1]);
        }

        $name = $profile['environment'] ?? null;
        if (in_array($name, ['AbelO', 'AbelT', 'AbelK', 'AbelP'], true)) {
            return $name;
        }

        $url = $profile['personal' === $scope ? 'ppa_base_url' : 'webabo_base_url'] ?? '';
        return match (strtolower((string) parse_url((string) $url, PHP_URL_HOST))) {
            'ppa-rest-api-dev.bindinc.nl' => 'AbelO',
            'ppa-rest-api-tst.bindinc.nl', 'rest-api-test.bindinc.nl' => 'AbelT',
            'rest-api.bindinc.nl' => 'AbelP',
            default => null,
        };
    }

    private function track(): string
    {
        return $this->preview ? 'preview' : 'active';
    }
}
