<?php

declare(strict_types=1);

namespace App\Webabo;

use App\Config\ClientSecretsLoader;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class HupApiConfigProvider
{
    /** @var array<string, HupApiConfig> */
    private array $profiles = [];

    public function __construct(
        private readonly ClientSecretsLoader $clientSecretsLoader,
        #[Autowire('%env(bool:KIWI_HUP_PREVIEW)%')]
        private readonly bool $preview = false,
        private readonly string $previewSection = 'hup_preview',
        private readonly ?AbelRoutingSettings $routing = null,
    ) {
    }

    public function getConfig(): HupApiConfig
    {
        $sectionName = $this->preview ? $this->previewSection : 'hup';
        $catalog = 'hup_preview_offers' === $this->previewSection;
        $sectionName = $this->routing?->section($catalog ? 'global' : 'personal', $sectionName) ?? $sectionName;
        return $this->profiles[$sectionName] ??= $this->loadProfile($sectionName, $catalog);
    }

    private function loadProfile(string $sectionName, bool $catalog): HupApiConfig
    {
        $section = $this->clientSecretsLoader->getSection($sectionName);
        if ([] === $section && 'hup' !== $sectionName) {
            throw new \RuntimeException(sprintf('Preview configuration section "%s" is missing.', $sectionName));
        }

        $ppaBaseUrl = $this->normalizeOptionalString($section['ppa_base_url'] ?? null) ?? match ($sectionName) {
            'hup_preview' => 'https://ppa-rest-api-dev.bindinc.nl/subscription',
            'hup_preview_offers' => 'https://ppa-rest-api-tst.bindinc.nl/subscription',
            default => null,
        };
        if ($catalog && 'hup_preview' === $sectionName) {
            throw new \RuntimeException('AbelO has no WebAbo catalog.');
        }
        $tokenUrl = trim((string) ($section['hup_oidc_token'] ?? ''));
        $webaboBaseUrl = trim((string) ($section['webabo_base_url'] ?? ''));
        $usesPpa = !$catalog && 'hup' !== $sectionName;

        if ('' === $tokenUrl) {
            throw new \RuntimeException('HUP token URL ontbreekt in de client secrets configuratie.');
        }

        if (!$usesPpa && '' === $webaboBaseUrl) {
            throw new \RuntimeException('Webabo base URL ontbreekt in de client secrets configuratie.');
        }

        if ('hup' !== $sectionName) {
            $this->requireHttpsUrl($sectionName, 'hup_oidc_token', $tokenUrl);
            if ($usesPpa) {
                $this->requireHttpsUrl($sectionName, 'ppa_base_url', $ppaBaseUrl);
            } else {
                $this->requireHttpsUrl($sectionName, 'webabo_base_url', $webaboBaseUrl);
            }
        }

        $credentials = $this->extractCredentials($section);
        if ([] === $credentials) {
            throw new \RuntimeException('HUP client secrets configuratie bevat geen bruikbare credentials.');
        }

        return new HupApiConfig(
            webaboBaseUrl: $webaboBaseUrl,
            ppaBaseUrl: $ppaBaseUrl,
            tokenUrl: $tokenUrl,
            authorizationUrl: trim((string) ($section['hup_oidc_auth'] ?? '')),
            credentials: $credentials,
            clientAuthMethod: $this->normalizeOptionalString($section['client_auth_method'] ?? null),
            clientBasicAuth: $this->normalizeOptionalString($section['client_basic_auth'] ?? null),
            clientId: $this->normalizeOptionalString($section['client_id'] ?? null),
            clientSecret: $this->normalizeOptionalString($section['client_secret'] ?? null),
            scope: $this->normalizeOptionalString($section['scope'] ?? null),
            preview: 'hup' !== $sectionName,
        );
    }

    /**
     * @param array<string, mixed> $section
     * @return array<string, HupApiCredential>
     */
    private function extractCredentials(array $section): array
    {
        $configuredCredentials = $section['credentials'] ?? null;
        if (\is_array($configuredCredentials)) {
            $credentials = [];

            foreach ($configuredCredentials as $credentialName => $credentialSection) {
                if (!\is_array($credentialSection)) {
                    continue;
                }

                $normalizedName = trim((string) $credentialName);
                if ('' === $normalizedName) {
                    continue;
                }

                $credential = new HupApiCredential(
                    name: $normalizedName,
                    title: $this->normalizeOptionalString($credentialSection['title'] ?? null),
                    mandant: $this->normalizeOptionalString($credentialSection['client'] ?? null),
                    divisionId: $this->normalizeOptionalString(
                        $credentialSection['divisionid']
                        ?? $credentialSection['divisionId']
                        ?? null
                    ),
                    supportsPersonLookup: $this->normalizeOptionalBoolean($credentialSection['client_search'] ?? null),
                    username: $this->normalizeOptionalString($credentialSection['username'] ?? null),
                    password: $this->normalizeOptionalString($credentialSection['password'] ?? null),
                    refreshToken: $this->normalizeOptionalString($credentialSection['refresh_token'] ?? null),
                );

                if (!$credential->hasPasswordCredentials() && !$credential->hasRefreshToken()) {
                    continue;
                }

                $credentials[$normalizedName] = $credential;
            }

            if ([] !== $credentials) {
                return $credentials;
            }
        }

        $legacyCredential = new HupApiCredential(
            name: 'default',
            title: null,
            mandant: null,
            divisionId: null,
            supportsPersonLookup: null,
            username: $this->normalizeOptionalString($section['username'] ?? null),
            password: $this->normalizeOptionalString($section['password'] ?? null),
            refreshToken: $this->normalizeOptionalString($section['refresh_token'] ?? null),
        );

        if ($legacyCredential->hasPasswordCredentials() || $legacyCredential->hasRefreshToken()) {
            return [
                $legacyCredential->name => $legacyCredential,
            ];
        }

        return [];
    }

    private function requireHttpsUrl(string $section, string $key, ?string $url): void
    {
        $parts = parse_url($url ?? '');
        $hasHttpsOrigin = 'https' === ($parts['scheme'] ?? null) && !empty($parts['host']);
        if (!$hasHttpsOrigin || isset($parts['user']) || isset($parts['query']) || isset($parts['fragment'])) {
            throw new \RuntimeException(sprintf('A base HTTPS URL is required for %s.%s.', $section, $key));
        }
    }

    private function normalizeOptionalString(mixed $value): ?string
    {
        if (!\is_string($value)) {
            return null;
        }

        $normalized = trim($value);

        return '' !== $normalized ? $normalized : null;
    }

    private function normalizeOptionalBoolean(mixed $value): ?bool
    {
        if (\is_bool($value)) {
            return $value;
        }

        if (\is_int($value)) {
            return 0 !== $value;
        }

        if (!\is_string($value)) {
            return null;
        }

        $normalized = strtolower(trim($value));

        return match ($normalized) {
            '1', 'true', 'yes', 'y', 'on' => true,
            '0', 'false', 'no', 'n', 'off' => false,
            default => null,
        };
    }
}
