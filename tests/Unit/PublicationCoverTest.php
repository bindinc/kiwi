<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Service\PublicationCover;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class PublicationCoverTest extends TestCase
{
    public function testOnlyPublisherArtworkInTheHomepageHeroIsUsedAndCached(): void
    {
        $url = 'https://www.avrobode.nl/wp-content/uploads/example.jpg';
        $html = <<<HTML
            <img src="https://www.avrobode.nl/wp-content/uploads/banner.jpg">
            <section class="block block-hero has-light-bg">
                <img src="https://other.invalid/wp-content/uploads/logo.jpg">
                <img src="$url">
            </section>
            HTML;
        $client = new MockHttpClient(new MockResponse($html));
        $covers = new PublicationCover($client, new ArrayAdapter());

        self::assertNull($covers->url('unknown'));
        self::assertSame(0, $client->getRequestsCount());
        self::assertSame($url, $covers->url('avrobode'));
        self::assertSame($url, $covers->url('avrobode'));
        self::assertSame(1, $client->getRequestsCount());
    }

    public function testMissingArtworkAndUnavailableHomepageHaveNoCover(): void
    {
        $client = new MockHttpClient([new MockResponse('<html></html>'), new MockResponse('', ['http_code' => 503])]);
        $covers = new PublicationCover($client, new ArrayAdapter());

        self::assertNull($covers->url('troskompas'));
        self::assertNull($covers->url('mikrogids'));
    }
}
