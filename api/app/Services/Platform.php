<?php

namespace App\Services;

use App\Models\Business;
use Illuminate\Support\Facades\DB;

/** Settings and the record of what our own team did. Neither belongs to any one company. */
class Platform
{
    public static function setting(string $key, string $default): string
    {
        return DB::table('platform_settings')->where('key', $key)->value('value') ?? $default;
    }

    public static function set(string $key, string $value): void
    {
        DB::table('platform_settings')->updateOrInsert(['key' => $key], ['value' => $value]);
    }

    /** May a company sign itself up on the website? */
    public static function signupOpen(): bool
    {
        return self::setting('signup', 'open') === 'open';
    }

    /** The number a client sees when they need us. */
    public static function phone(): ?string
    {
        return self::setting('support_phone', '') ?: null;
    }

    /** Writes down what was switched on and off, for us and for the company. */
    public static function features(Business $b, array $before): void
    {
        $now = $b->features();
        foreach (['on' => array_diff($now, $before), 'off' => array_diff($before, $now)] as $way => $keys) {
            if ($keys) {
                self::log("features_$way", implode(', ', array_map(fn ($k) => Features::all()[$k]['name'], $keys)), $b->id, tell: true);
            }
        }
    }

    /**
     * Written to our own history. With $tell, also to the company's "Who changed what",
     * so an owner can always see what our team changed for them.
     */
    public static function log(string $action, string $subject, ?int $businessId = null, array $details = [], bool $tell = false): void
    {
        $row = ['business_id' => $businessId, 'action' => $action, 'subject' => mb_substr($subject, 0, 120), 'details' => $details ? json_encode($details, JSON_UNESCAPED_UNICODE) : null, 'created_at' => now()];
        DB::table('platform_logs')->insert($row + ['admin_id' => auth()->id()]);
        if ($tell && $businessId) {
            DB::table('audit_logs')->insert(['action' => 'support.'.$action, 'details' => null] + $row);
        }
    }
}
