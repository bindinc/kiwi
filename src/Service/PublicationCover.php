<?php

declare(strict_types=1);

namespace App\Service;

use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

final class PublicationCover
{
    private const HOSTS = [
        'avrobode' => 'www.avrobode.nl',
        'kromagazine' => 'www.kromagazine.nl',
        'mikrogids' => 'www.mikrogids.nl',
        'ncrvgids' => 'www.ncrvgids.nl',
        'televizier' => 'www.televizier.nl',
        'troskompas' => 'troskompas.nl',
        'tvkrant' => 'tvkrant.nl',
    ];

    public function __construct(private HttpClientInterface $http, private CacheInterface $cache)
    {
    }

    public function url(string $title): ?string
    {
        $host = self::HOSTS[$title] ?? null;
        if (null === $host) {
            return null;
        }

        return $this->cache->get('publication_cover.'.$title, function (ItemInterface $item) use ($host): ?string {
            $item->expiresAfter(600);
            try {
                $page = $this->http->request('GET', 'https://'.$host.'/', ['max_duration' => 7, 'max_redirects' => 0]);
                $html = $page->getContent();
            } catch (ExceptionInterface) {
                return null;
            }

            if ('' === $html) {
                return null;
            }
            $document = new \DOMDocument();
            $document->loadHTML($html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
            $xpath = new \DOMXPath($document);
            $images = $xpath->query('//section[contains(concat(" ", normalize-space(@class), " "), " block-hero ")]//img/@src');
            $prefix = 'https://'.$host.'/wp-content/uploads/';
            foreach ($images as $image) {
                $url = $image->nodeValue;
                if (str_starts_with($url, $prefix) && preg_match('~\.(?:jpe?g|png|webp|avif)$~iD', $url)) {
                    $item->expiresAfter(86400);

                    return $url;
                }
            }

            return null;
        });
    }
}
