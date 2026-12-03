<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Http\ApiProblemException;
use App\Http\JsonRequestDecoder;
use App\Oidc\OidcConfiguration;
use App\Oidc\OidcRoleAccess;
use App\Oidc\RequestOidcContext;
use App\Service\PocStateService;
use App\Service\TeamsPresenceSyncService;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/v1')]
final class SystemController extends AbstractApiController
{
    /**
     * @var string[]
     */
    private const SUPPORTED_AGENT_STATUSES = ['ready', 'busy', 'dnd', 'brb', 'away', 'offline', 'acw', 'in_call'];

    private const MANUAL_AGENT_STATUSES = ['ready', 'busy', 'dnd', 'brb', 'away', 'offline'];

    private const AGENT_STATUS_DURATIONS = [
        'PT30M' => 1800,
        'PT1H' => 3600,
        'PT2H' => 7200,
        'PT4H' => 14400,
        'PT8H' => 28800,
    ];

    private const TIMED_AGENT_STATUS = 'kiwi_timed_agent_status';

    public function __construct(
        RequestOidcContext $requestOidcContext,
        OidcRoleAccess $oidcRoleAccess,
        OidcConfiguration $oidcConfiguration,
        JsonRequestDecoder $jsonRequestDecoder,
        private readonly PocStateService $stateService,
        private readonly TeamsPresenceSyncService $teamsPresenceSync,
    ) {
        parent::__construct($requestOidcContext, $oidcRoleAccess, $oidcConfiguration, $jsonRequestDecoder);
    }

    #[Route('/status', name: 'api_status', methods: ['GET'])]
    public function status(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        return $this->json([
            'status' => 'ok',
            'timestamp' => (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format(\DateTimeInterface::ATOM),
            'rate_limit' => [
                'enabled' => false,
                'limit' => null,
                'remaining' => null,
                'reset_seconds' => null,
                'used' => null,
            ],
        ]);
    }

    #[Route('/me', name: 'api_me', methods: ['GET'])]
    public function me(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        $context = \App\Security\AuthorizationContext::fromSessionData($request->getSession()->all());
        return $this->json($this->getCurrentUserContext($request) + [
            'capabilities' => ['businessRead' => $context?->canRead() ?? false, 'businessWrite' => $context?->canWrite() ?? false],
        ]);
    }

    #[Route('/bootstrap', name: 'api_bootstrap', methods: ['GET'])]
    public function bootstrap(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        return $this->json($this->stateService->getBootstrapState($request->getSession()));
    }

    #[Route('/debug/reset-poc-state', name: 'api_debug_reset_state', methods: ['POST'])]
    public function resetPocState(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        return $this->json($this->stateService->resetState($request->getSession()));
    }

    #[Route('/agent-status', name: 'api_agent_status_read', methods: ['GET'])]
    public function readAgentStatus(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        $session = $request->getSession();
        $sessionData = $this->getSessionData($request);
        $localStatus = $this->getCurrentAgentStatus($session);
        $expiresAt = $session->get(self::TIMED_AGENT_STATUS)['expires_at'] ?? null;
        if ('in_call' !== $localStatus && null !== $expiresAt && $expiresAt <= time()) {
            $expiresAt = null;
            $localStatus = 'ready';
            $session->remove(self::TIMED_AGENT_STATUS);
            $session->set('kiwi_agent_status', $localStatus);
        }

        $teamsPresence = $this->teamsPresenceSync->fetchTeamsPresenceStatus($sessionData, $this->getAppConfig());
        $teamsStatus = null === $expiresAt ? $this->normalizeAgentStatus($teamsPresence['status'] ?? null) : null;
        $resolvedStatus = $teamsStatus ?? $localStatus;
        $source = null !== $teamsStatus ? 'teams' : 'local';

        if ($resolvedStatus !== $localStatus) {
            $session->set('kiwi_agent_status', $resolvedStatus);
        }

        return $this->json([
            'status' => $resolvedStatus,
            'source' => $source,
            'expires_at' => $expiresAt,
            'teams_sync' => $teamsPresence,
        ]);
    }

    #[Route('/agent-status', name: 'api_agent_status_update', methods: ['POST'])]
    public function updateAgentStatus(Request $request): JsonResponse
    {
        $this->requireApiAccess($request);

        $payload = $this->parseJsonObject($request);

        $reset = true === ($payload['reset'] ?? null);
        $duration = $payload['duration'] ?? null;
        $requestedStatus = $reset ? 'ready' : $this->normalizeAgentStatus($payload['status'] ?? null);
        if (null === $requestedStatus) {
            throw new ApiProblemException(
                400,
                'invalid_payload',
                'status must be one of the supported agent statuses',
                ['allowed_statuses' => array_values(array_unique(array_merge(self::SUPPORTED_AGENT_STATUSES, ['break'])))],
            );
        }

        if (null !== $duration && ($reset || !\is_string($duration) || !isset(self::AGENT_STATUS_DURATIONS[$duration])
            || !\in_array($requestedStatus, self::MANUAL_AGENT_STATUSES, true))) {
            throw new ApiProblemException(400, 'invalid_payload', 'duration must be supported for a manual agent status');
        }

        $session = $request->getSession();
        $previousStatus = $this->getCurrentAgentStatus($session);
        $timedStatus = $session->get(self::TIMED_AGENT_STATUS);
        $expiresAt = $timedStatus['expires_at'] ?? null;
        if (null !== $duration) {
            $expiresAt = time() + self::AGENT_STATUS_DURATIONS[$duration];
        } elseif ('in_call' !== $requestedStatus) {
            // Call start temporarily replaces a timed selection. Call end restores only its remaining time.
            if (!$reset && 'in_call' === $previousStatus && null !== $expiresAt) {
                $remaining = $expiresAt - time();
                if ($remaining > 0) {
                    $requestedStatus = $timedStatus['status'];
                    $duration = sprintf('PT%dS', $remaining);
                } else {
                    $requestedStatus = 'ready';
                    $reset = true;
                }
            }

            if (null === $duration) {
                $expiresAt = null;
            }
        }

        if (null === $expiresAt) {
            $session->remove(self::TIMED_AGENT_STATUS);
        } elseif ('in_call' !== $requestedStatus) {
            $session->set(self::TIMED_AGENT_STATUS, ['status' => $requestedStatus, 'expires_at' => $expiresAt]);
        }

        $sessionData = $this->getSessionData($request);
        $appConfig = $this->getAppConfig();
        $teamsSync = $this->teamsPresenceSync->syncKiwiStatusToTeams(
            $reset ? 'reset' : $requestedStatus,
            $sessionData,
            $appConfig,
            $duration,
        );

        if ($reset && true === ($teamsSync['synced'] ?? false)) {
            $teamsPresence = $this->teamsPresenceSync->fetchTeamsPresenceStatus($sessionData, $appConfig);
            $requestedStatus = $this->normalizeAgentStatus($teamsPresence['status'] ?? null) ?? 'ready';
        }

        $session->set('kiwi_agent_status', $requestedStatus);

        return $this->json([
            'status' => $requestedStatus,
            'previous_status' => $previousStatus,
            'expires_at' => $expiresAt,
            'teams_sync' => $teamsSync,
        ]);
    }

    private function getCurrentAgentStatus(\Symfony\Component\HttpFoundation\Session\SessionInterface $session): string
    {
        $currentStatus = $this->normalizeAgentStatus($session->get('kiwi_agent_status'));

        return $currentStatus ?? 'ready';
    }

    private function normalizeAgentStatus(mixed $value): ?string
    {
        if (!\is_string($value)) {
            return null;
        }

        $normalized = strtolower(trim($value));
        $normalized = 'break' === $normalized ? 'away' : $normalized;

        return \in_array($normalized, self::SUPPORTED_AGENT_STATUSES, true) ? $normalized : null;
    }
}
