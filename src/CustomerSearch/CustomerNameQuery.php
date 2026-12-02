<?php

declare(strict_types=1);

namespace App\CustomerSearch;

final readonly class CustomerNameQuery
{
    /**
     * Keep this list aligned with the frontend surname splitting rules so badges,
     * duplicate checks, and display names keep treating Dutch insertions the same way.
     *
     * @var list<string>
     */
    private const NAME_INSERTION_PREFIXES = [
        'van der',
        'van den',
        'van de',
        'von der',
        'ten',
        'ter',
        'op de',
        'op den',
        'op',
        'aan de',
        'aan den',
        'aan',
        'bij',
        'uit de',
        'uit den',
        'uit',
        'de',
        'den',
        'der',
        'van',
        'von',
        'te',
    ];

    private function __construct(
        public string $surname,
        private string $given,
        private string $literalSurname = '',
    ) {
    }

    public static function parse(string $value): self
    {
        $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
        if (str_contains($value, ',')) {
            [$surname, $given] = array_map('trim', explode(',', $value, 2));

            return new self($surname, $given);
        }

        [$prefix] = self::splitSurname($value);
        if (!str_contains($value, ' ') || '' !== $prefix) {
            return new self($value, '');
        }

        // Keep consecutive initials together, including input such as "A. M. van Dijk".
        if (preg_match('/^((?:\p{L}\.? )+)(.+)$/u', $value, $parts)) {
            return new self($parts[2], trim($parts[1]), $value);
        }

        $words = explode(' ', $value);
        for ($i = 1; $i < count($words) - 1; ++$i) {
            $surname = implode(' ', array_slice($words, $i));
            [$prefix] = self::splitSurname($surname);
            if ('' !== $prefix) {
                return new self($surname, implode(' ', array_slice($words, 0, $i)), $value);
            }
        }
        [$given, $surname] = explode(' ', $value, 2);

        return new self($surname, $given, $value);
    }

    /** @return list<array<string,string>> */
    public function abelQueries(): array
    {
        $initials = $this->initialLetters();
        $queries = [];
        [, $bareSurname] = self::splitSurname($this->surname);
        foreach (array_unique([$this->surname, $bareSurname]) as $surname) {
            if ('' !== $initials) {
                $dotted = preg_replace('/(\p{L})/u', '$1.', $initials);
                foreach (array_unique([$dotted, $initials]) as $spelling) {
                    $queries[] = ['name' => $surname, 'initials' => $spelling];
                }
            }
            // Older records can contain initials in the first-name field.
            $queries[] = ['name' => $surname, 'firstname' => $this->given];
        }
        // Without a comma a multi-word surname can look like a given name and surname.
        if ('' !== $this->literalSurname && '' === $initials) {
            $queries[] = ['name' => $this->literalSurname];
        }

        return $queries;
    }

    public function matches(string $first, string $surname, string $initials): bool
    {
        $surname = mb_strtolower(trim($surname));
        $literal = mb_strtolower($this->literalSurname);
        if ('' !== $literal && str_contains($surname, $literal)) {
            return true;
        }
        if (!str_contains($surname, mb_strtolower($this->surname))) {
            return false;
        }
        if (str_contains(mb_strtolower($first), mb_strtolower($this->given))) {
            return true;
        }

        $letters = $this->initialLetters();

        return '' !== $letters && str_starts_with(self::compactInitials($initials), $letters);
    }

    private function initialLetters(): string
    {
        $separated = preg_match('/^(?:\p{L}[. ]+)+\p{L}?$/u', $this->given);
        $compact = preg_match('/^(?:\p{L}|\p{Lu}{2,4})$/u', $this->given);

        return $separated || $compact ? self::compactInitials($this->given) : '';
    }

    private static function compactInitials(string $value): string
    {
        return mb_strtoupper(str_replace(['.', ' '], '', trim($value)));
    }

    /**
     * @return array{0: string, 1: string}
     */
    public static function splitSurname(?string $rawLastName): array
    {
        $lastName = $rawLastName ?? '';
        if ('' === $lastName) {
            return ['', ''];
        }

        $normalizedLastName = strtolower($lastName);
        foreach (self::NAME_INSERTION_PREFIXES as $prefix) {
            $needle = sprintf('%s ', $prefix);
            if (!str_starts_with($normalizedLastName, $needle)) {
                continue;
            }

            $surname = trim(substr($lastName, strlen($needle)));
            if ('' === $surname) {
                return ['', $lastName];
            }

            return [substr($lastName, 0, strlen($prefix)), $surname];
        }

        return ['', $lastName];
    }
}
