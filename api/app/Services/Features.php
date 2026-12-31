<?php

namespace App\Services;

/** What is switched on for a company. The list itself is in config/features.php. */
class Features
{
    public static function all(): array
    {
        return config('features.list');
    }

    /** For a company nobody has set up by hand. */
    public static function core(): array
    {
        return array_keys(array_filter(self::all(), fn ($f) => $f['core'] ?? false));
    }

    /** The starting point for a kind of business. */
    public static function pack(string $kind): array
    {
        $k = config("features.kinds.$kind");

        return self::withNeeds(array_diff([...self::core(), ...$k['add']], $k['without']));
    }

    /** Switching something on also switches on what it needs. Unknown names are dropped. */
    public static function withNeeds(array $keys): array
    {
        $keys = array_intersect(array_keys(self::all()), $keys);
        do {
            $before = count($keys);
            foreach ($keys as $k) {
                $keys = [...$keys, ...(self::all()[$k]['needs'] ?? [])];
            }
            $keys = array_values(array_unique($keys));
        } while (count($keys) > $before);

        return array_values(array_intersect(array_keys(self::all()), $keys)); // always in the same order
    }

    /** What really works: a feature is off while something it needs is off. */
    public static function working(?array $chosen): array
    {
        $on = array_intersect(array_keys(self::all()), $chosen ?? self::core());
        do {
            $before = count($on);
            $on = array_filter($on, fn ($k) => ! array_diff(self::all()[$k]['needs'] ?? [], $on));
        } while (count($on) < $before);

        return array_values($on);
    }

    /** Abilities nobody has while their feature is off, whatever their role says. */
    public static function withheld(array $on): array
    {
        return array_merge([], ...array_values(array_map(fn ($f) => $f['abilities'] ?? [], array_diff_key(self::all(), array_flip($on)))));
    }
}
