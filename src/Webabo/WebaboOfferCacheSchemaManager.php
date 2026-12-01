<?php

declare(strict_types=1);

namespace App\Webabo;

use App\Entity\WebaboOffer;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Tools\SchemaTool;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class WebaboOfferCacheSchemaManager
{
    private const CACHE_TABLE = 'webabo_offers_cache';
    private const LEGACY_CACHE_TABLE = 'werfsleutel_offer_cache';

    public function __construct(
        private readonly Connection $connection,
        private readonly EntityManagerInterface $entityManager,
        #[Autowire('%env(bool:KIWI_HUP_PREVIEW)%')]
        private readonly bool $preview = false,
    ) {
    }

    public function hasCacheTable(): bool
    {
        try {
            $this->renameLegacyCacheTableIfNeeded();

            return $this->connection->createSchemaManager()->tablesExist([$this->cacheTable()]);
        } catch (Exception) {
            return false;
        }
    }

    /**
     * @return array{status: string, sql_count: int}
     */
    public function ensureSchema(): array
    {
        $this->renameLegacyCacheTableIfNeeded();

        $schemaTool = new SchemaTool($this->entityManager);
        $metadata = [$this->entityManager->getClassMetadata(WebaboOffer::class)];
        $tableExists = $this->hasCacheTable();
        $sql = $this->filterManagedSchemaSql($schemaTool->getUpdateSchemaSql($metadata));

        if ([] === $sql) {
            return [
                'status' => $tableExists ? 'existing' : 'missing_without_diff',
                'sql_count' => 0,
            ];
        }

        foreach ($sql as $statement) {
            $this->connection->executeStatement($statement);
        }

        return [
            'status' => $tableExists ? 'updated' : 'created',
            'sql_count' => count($sql),
        ];
    }

    private function cacheTable(): string
    {
        $table = $this->entityManager->getClassMetadata(WebaboOffer::class)->getTableName();
        $expected = $this->preview ? PreviewOfferCacheMapping::TABLE : self::CACHE_TABLE;
        if ($table !== $expected) {
            throw new \RuntimeException('The offer cache mapping does not match the deployment track.');
        }

        return $table;
    }

    private function renameLegacyCacheTableIfNeeded(): void
    {
        if (self::CACHE_TABLE !== $this->cacheTable()) {
            return;
        }

        $schemaManager = $this->connection->createSchemaManager();
        $hasCanonicalTable = $schemaManager->tablesExist([self::CACHE_TABLE]);
        $hasLegacyTable = $schemaManager->tablesExist([self::LEGACY_CACHE_TABLE]);

        if ($hasCanonicalTable || !$hasLegacyTable) {
            return;
        }

        $this->connection->executeStatement(sprintf(
            'ALTER TABLE %s RENAME TO %s',
            self::LEGACY_CACHE_TABLE,
            self::CACHE_TABLE,
        ));
    }

    /**
     * @param list<string> $sql
     * @return list<string>
     */
    private function filterManagedSchemaSql(array $sql): array
    {
        $cacheTable = $this->cacheTable();
        $managedTableNames = [$cacheTable];
        if (self::CACHE_TABLE === $cacheTable) {
            $managedTableNames[] = self::LEGACY_CACHE_TABLE;
        }

        return array_values(array_filter($sql, static function (string $statement) use ($managedTableNames): bool {
            $normalizedStatement = strtolower($statement);

            foreach ($managedTableNames as $tableName) {
                if (str_contains($normalizedStatement, strtolower($tableName))) {
                    return true;
                }
            }

            return false;
        }));
    }
}
