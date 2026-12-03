<?php

declare(strict_types=1);

namespace App\SubscriptionApi;

use App\Http\ApiProblemException;
use App\Security\BusinessAccess;
use App\Webabo\HupApiConfigProvider;
use Doctrine\DBAL\Connection;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;

/** Single attempt only: a timeout or 5xx may follow a committed upstream mutation. */
final class CustomerWriteClient
{
    public function __construct(
        private readonly CustomerMutationPolicy $policy,
        private readonly CustomerMutationInput $input,
        private readonly HupApiConfigProvider $config,
        private readonly CustomerWriteAuthentication $authentication,
        private readonly HttpClientInterface $httpClient,
        private readonly BusinessAccess $access,
        private readonly PersonSearchClient $persons,
        private readonly CustomerEditingSnapshot $snapshot,
        private readonly Connection $db,
    ) {}

    public function requestDefinition(string $operation, string $personId, ?string $resourceId, array $changes): array
    {
        $contract = CustomerMutationPolicy::OPERATIONS[$operation] ?? null;
        if (null === $contract) {
            throw new ApiProblemException(422, 'unsupported_customer_operation', 'Unknown customer operation');
        }
        if (!preg_match('/^[A-Za-z0-9_-]{1,100}$/D', $personId)) {
            throw new ApiProblemException(422, 'invalid_customer_reference', 'An explicit source customer is required');
        }
        [$method, $path, $contentType] = $contract;
        if (str_contains($path, '{rid}') && (null === $resourceId || !preg_match('/^[A-Za-z0-9_-]{1,100}$/D', $resourceId))) {
            throw new ApiProblemException(422, 'invalid_resource_reference', 'An explicit source resource is required');
        }
        return [
            'method' => $method,
            'path' => str_replace(['{personid}', '{rid}'], [rawurlencode($personId), rawurlencode($resourceId ?? '')], $path),
            'contentType' => $contentType,
            'payload' => $this->input->upstreamPayload($operation, $changes),
            'query' => 'address.update' === $operation
                ? array_change_key_case(array_intersect_key($changes, array_flip(['changeStartDate', 'changeEndDate'])))
                : [],
        ];
    }

    public function write(string $operation, string $credentialKey, string $personId, ?string $resourceId, array $changes, string $version): void
    {
        // Both entry points must remain independently guarded, including worker calls.
        $this->policy->requireMutation($operation);
        $definition = $this->requestDefinition($operation, $personId, $resourceId, $changes);
        if (!preg_match('/^[A-Za-z0-9_-]{1,100}$/D', $credentialKey)) {
            throw new ApiProblemException(422, 'invalid_credential', 'An explicit configured credential is required');
        }
        $config = $this->config->getConfig();
        $credential = $config->getCredential($credentialKey);
        $baseUrl = rtrim((string) $config->ppaBaseUrl, '/');
        if (!str_starts_with($baseUrl, 'https://')) {
            throw new ApiProblemException(503, 'source_transport_unavailable', 'A secure source endpoint is required');
        }
        $this->db->transactional(function () use ($baseUrl, $credential, $personId, $operation, $resourceId, $version, $definition, $changes): void {
            // PPA exposes no conditional write here. Preview replicas serialize their
            // own writes and compare the latest source state while holding the lock.
            $scope = 'kiwi-customer-write:'.$baseUrl.':'.$credential->divisionId;
            $locked = $this->db->fetchOne(
                'SELECT CASE WHEN pg_try_advisory_xact_lock(hashtext(?), hashtext(?)) THEN 1 ELSE 0 END',
                [$scope, $personId],
            );
            if (1 !== (int) $locked) {
                throw new ApiProblemException(409, 'source_version_conflict', 'Another save is in progress; reload before saving again');
            }
            $person = $this->persons->getPerson($personId, $credential->name);
            $this->snapshot->verifyPerson($person, $personId, $credential);
            $this->snapshot->verifySubresource($person, $operation, $resourceId);
            $versionData = $person;
            if ('marketing.update' === $operation) {
                $attributes = $this->persons->getAdditionalData($personId, $credential->name);
                $versionData = ['person' => $person, 'additionalData' => $attributes];
                $marketing = MarketingPreferences::writeDefinition($attributes, (string) $resourceId, $changes['preference']);
                $definition = $marketing + [
                    'path' => '/public/persons/'.rawurlencode($personId).'/additionaldata/'.$marketing['suffix'],
                    'query' => [],
                ];
            }
            if (!hash_equals($this->snapshot->version($versionData, $credential->name), $version)) {
                throw new ApiProblemException(409, 'source_version_conflict', 'The source changed; reload before saving again');
            }
            $this->send($baseUrl, $credential->name, $definition);
        });
    }

    private function send(string $baseUrl, string $credentialKey, array $definition): void
    {
        $headers = ['Accept' => 'application/json', 'Authorization' => 'Bearer '.$this->authentication->accessToken($credentialKey)];
        $options = ['headers' => $headers, 'query' => $definition['query'], 'timeout' => 15.0, 'max_duration' => 15.0, 'max_redirects' => 0];
        if (null !== $definition['contentType']) {
            $options['headers']['Content-Type'] = $definition['contentType'];
            $options['body'] = json_encode((object) $definition['payload'], JSON_THROW_ON_ERROR);
        }
        $this->access->requireWrite();
        try {
            $response = $this->httpClient->request($definition['method'], $baseUrl.$definition['path'], $options);
            $status = $response->getStatusCode();
            // Consume lazy responses inside the transport exception boundary. Do not log bodies.
            $response->getContent(false);
        } catch (TransportExceptionInterface) {
            throw new ApiProblemException(503, 'mutation_outcome_unknown', 'The source outcome is unknown; reload before continuing');
        }
        if (in_array($status, [409, 412], true)) {
            throw new ApiProblemException(409, 'source_version_conflict', 'The source changed; reload before saving again');
        }
        if ($status >= 400 && $status < 500) {
            throw new ApiProblemException(422, 'source_mutation_rejected', 'The source rejected this change');
        }
        if ($status < 200 || $status >= 300) {
            throw new ApiProblemException(503, 'mutation_outcome_unknown', 'The source outcome is unknown; reload before continuing');
        }
    }
}
