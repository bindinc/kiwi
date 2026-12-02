<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\CustomerSearch\SearchFields;
use App\Webabo\HupApiConfigProvider;
use App\Webabo\HupApiCredential;

final class MultiCredentialPersonSearchService
{
    public function __construct(
        private readonly HupApiConfigProvider $configProvider,
        private readonly PersonSearchClient $personSearchClient,
    ) {
    }

    /**
     * @param array<string, scalar|null> $queryParameters
     * @param list<string> $allowedDivisionIds
     * @param list<string> $allowedMandants
     * @param list<array<string,string>> $nameQueries
     * @return array<int, CredentialPersonSearchResult>
     */
    public function search(
        array $queryParameters,
        array $allowedDivisionIds = [],
        array $allowedMandants = [],
        array $nameQueries = [[]],
    ): array {
        $results = [];
        $failedCredentials = [];
        $lastException = null;

        foreach ($this->findSearchableCredentials($allowedDivisionIds, $allowedMandants) as $credential) {
            try {
                $credentialQuery = $this->buildCredentialQuery($queryParameters, $credential);
                $payload = $this->searchNames($credentialQuery, $credential->name, $nameQueries);

                $results[] = new CredentialPersonSearchResult($credential, $payload);
            } catch (\Throwable $exception) {
                $failedCredentials[] = $credential->name;
                $lastException = $exception;
            }
        }

        if ([] === $results && [] !== $failedCredentials) {
            throw new \RuntimeException(sprintf(
                'Subscription API personsearch mislukte voor alle zoekbare credentials: %s.',
                implode(', ', $failedCredentials),
            ), 0, $lastException);
        }

        return $results;
    }

    private function searchNames(array $query, string $credentialName, array $nameQueries): array
    {
        if (1 === count($nameQueries)) {
            return $this->searchCredential(array_replace($query, $nameQueries[0]), $credentialName);
        }

        $people = [];
        foreach ($nameQueries as $nameQuery) {
            $page = $this->searchCredential(array_replace($query, $nameQuery), $credentialName);
            foreach ($page['content'] ?? [] as $person) {
                if (isset($person['personId'])) {
                    $people[$person['personId']] = $person;
                }
            }
        }

        return ['content' => array_values($people)];
    }

    private function searchCredential(array $query, string $credentialName): array
    {
        $variants = SearchFields::phoneQueries((string) ($query['phone'] ?? ''));
        if (1 === count($variants)) {
            return $this->personSearchClient->search($query, $credentialName);
        }

        // Abel accepts a single phone string. A shared phone number can belong to several people.
        $people = [];
        $accepted = false;
        $invalidFormat = null;
        foreach ($variants as $phone) {
            $query['phone'] = $phone;
            try {
                $page = $this->personSearchClient->search($query, $credentialName);
            } catch (SubscriptionApiResponseException $error) {
                if (400 !== $error->getStatusCode()) {
                    throw $error;
                }
                $invalidFormat = $error;
                continue;
            }

            $accepted = true;
            foreach ($page['content'] ?? [] as $person) {
                if (isset($person['personId'])) {
                    $people[$person['personId']] = $person;
                }
            }
        }

        if (!$accepted && null !== $invalidFormat) {
            throw $invalidFormat;
        }

        return ['content' => array_values($people)];
    }

    /**
     * @param list<string> $allowedDivisionIds
     * @param list<string> $allowedMandants
     * @return array<int, HupApiCredential>
     */
    private function findSearchableCredentials(array $allowedDivisionIds, array $allowedMandants): array
    {
        $searchableCredentials = [];
        $normalizedDivisionIds = $this->normalizeScopeValues($allowedDivisionIds);
        $normalizedMandants = $this->normalizeScopeValues($allowedMandants);

        foreach ($this->configProvider->getConfig()->getCredentials() as $credential) {
            $supportsPersonLookup = true === $credential->supportsPersonLookup;
            if (!$supportsPersonLookup) {
                continue;
            }

            if (!$this->matchesCredentialSearchScope($credential, $normalizedDivisionIds, $normalizedMandants)) {
                continue;
            }

            $searchableCredentials[] = $credential;
        }

        return $searchableCredentials;
    }

    /**
     * @param array<string, scalar|null> $queryParameters
     * @return array<string, scalar|null>
     */
    private function buildCredentialQuery(array $queryParameters, HupApiCredential $credential): array
    {
        unset($queryParameters['divisionid'], $queryParameters['divisionId']);

        if (null !== $credential->divisionId && '' !== trim($credential->divisionId)) {
            $queryParameters['divisionid'] = trim($credential->divisionId);
        }

        return $queryParameters;
    }

    /**
     * @param list<string> $allowedDivisionIds
     * @param list<string> $allowedMandants
     */
    private function matchesCredentialSearchScope(
        HupApiCredential $credential,
        array $allowedDivisionIds,
        array $allowedMandants,
    ): bool {
        $hasDivisionScope = [] !== $allowedDivisionIds;
        $hasMandantScope = [] !== $allowedMandants;
        if (!$hasDivisionScope && !$hasMandantScope) {
            return true;
        }

        $credentialDivisionId = $this->normalizeScopeValue($credential->divisionId);
        $credentialMandant = $this->normalizeScopeValue($credential->mandant);
        $matchesDivisionScope = $hasDivisionScope
            && null !== $credentialDivisionId
            && \in_array($credentialDivisionId, $allowedDivisionIds, true);
        $matchesMandantScope = $hasMandantScope
            && null !== $credentialMandant
            && \in_array($credentialMandant, $allowedMandants, true);

        return $matchesDivisionScope || $matchesMandantScope;
    }

    /**
     * @param list<string> $values
     * @return list<string>
     */
    private function normalizeScopeValues(array $values): array
    {
        $normalizedValues = [];

        foreach ($values as $value) {
            $normalizedValue = $this->normalizeScopeValue($value);
            if (null === $normalizedValue || \in_array($normalizedValue, $normalizedValues, true)) {
                continue;
            }

            $normalizedValues[] = $normalizedValue;
        }

        return $normalizedValues;
    }

    private function normalizeScopeValue(?string $value): ?string
    {
        if (null === $value) {
            return null;
        }

        $normalizedValue = strtoupper(trim($value));

        return '' !== $normalizedValue ? $normalizedValue : null;
    }
}
