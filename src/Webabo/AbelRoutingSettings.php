<?php

declare(strict_types=1);

namespace App\Webabo;

use App\Http\ApiProblemException;
use Doctrine\DBAL\Connection;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class AbelRoutingSettings
{
    public function __construct(
        private Connection $db,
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
            $applyChanges($previous);
        });
    }

    public function personalSection(): string
    {
        return $this->section('personal', $this->preview ? 'hup_preview' : 'hup');
    }

    public function section(string $scope, string $default): string
    {
        return match ($this->read()[$scope]) {
            'AbelT' => 'hup_preview_offers',
            'AbelO' => 'hup_preview',
            'default' => $default,
        };
    }

    private function track(): string
    {
        return $this->preview ? 'preview' : 'active';
    }
}
