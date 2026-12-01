<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Http\ApiProblemException;
use App\Webabo\AbelRoutingSettings;
use App\Webabo\HupApiConfigProvider;
use App\Webabo\WebaboOfferCacheSchemaManager;
use App\Webabo\WebaboOfferSynchronizer;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

final class AbelRoutingController extends AbstractApiController
{
    #[Route('/api/v1/settings/abel', name: 'api_abel_routing_settings', methods: ['GET', 'PUT'])]
    public function settings(
        Request $request,
        AbelRoutingSettings $routing,
        HupApiConfigProvider $personal,
        WebaboOfferCacheSchemaManager $schema,
        WebaboOfferSynchronizer $offers,
    ): JsonResponse
    {
        $this->requireApiAccess($request);
        if (!in_array('bink8s.app.kiwi.admin', $this->getCurrentUserContext($request)['roles'], true)) {
            throw new ApiProblemException(403, 'forbidden', 'Administrator access required');
        }

        if ($request->isMethod('PUT')) {
            $choices = $this->parseJsonObject($request);
            $routing->save($choices, static function (array $previous) use ($choices, $personal, $schema, $offers): void {
                try {
                    if ($choices['personal'] !== $previous['personal']) {
                        $personal->getConfig();
                    }
                    if ($choices['global'] !== $previous['global']) {
                        // Replace the catalog in the same transaction as the routing change.
                        $schema->ensureSchema();
                        $offers->sync();
                    }
                } catch (\RuntimeException) {
                    throw new ApiProblemException(503, 'abel_setup_unavailable', 'The selected Abel setup is unavailable');
                }
            });
        }

        $settings = $routing->read();

        return $this->json($settings + ['effective' => $routing->environments($settings)], headers: ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/v1/abel-environments', name: 'api_abel_environments', methods: ['GET'])]
    public function environments(Request $request, AbelRoutingSettings $routing): JsonResponse
    {
        $this->requireApiAccess($request);

        return $this->json(['personal' => $routing->environments()['personal']], headers: ['Cache-Control' => 'no-store']);
    }
}
