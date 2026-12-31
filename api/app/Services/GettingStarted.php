<?php

namespace App\Services;

use App\Models\Business;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** How far a new client has got. It says that something was done and when, never what. */
class GettingStarted
{
    /** @param Collection<int, Business> $companies
     * @return array<int, array{steps: array, done: int, total: int, next: ?string}> */
    public static function for(Collection $companies): array
    {
        $ids = $companies->pluck('id');
        $first = fn (string $table, ?\Closure $also = null) => DB::table($table)->whereIn('business_id', $ids)->when($also, $also)
            ->selectRaw('business_id, MIN(created_at) at')->groupBy('business_id')->pluck('at', 'business_id');
        $earliest = fn (Collection ...$lists) => fn (int $id) => collect($lists)->map(fn ($l) => $l[$id] ?? null)->filter()->min();
        $tokens = DB::table('personal_access_tokens')->where('tokenable_type', User::class)->join('users', 'users.id', '=', 'tokenable_id')->whereIn('users.business_id', $ids)->where('users.role', 'owner')
            ->selectRaw('users.business_id b, MIN(personal_access_tokens.created_at) at')->groupBy('users.business_id')->pluck('at', 'b');

        // [name, feature it belongs to, when it was first done]
        $steps = [
            // Signing out removes the token, but the work they did stays in their history.
            'signin' => ['The owner signed in', null, $earliest($tokens, $first('audit_logs', fn ($q) => $q->whereNotNull('user_id')))],
            'project' => ['First project', null, $earliest($first('projects'))],
            'team' => ['First team member', null, $earliest($first('users', fn ($q) => $q->whereNotIn('role', ['owner', 'client'])))],
            'report' => ['First daily report', 'reports', $earliest($first('daily_reports'))],
            'labour' => ['First attendance', 'labour', $earliest($first('attendance'), $first('headcounts'))],
            'bill' => ['First bill', 'money', $earliest($first('transactions', fn ($q) => $q->where('type', 'expense')))],
            'client' => ['First client invited', 'portal', $earliest($first('users', fn ($q) => $q->where('role', 'client')))],
        ];

        return $companies->mapWithKeys(function (Business $b) use ($steps) {
            $on = $b->features();
            $list = collect($steps)->filter(fn ($s) => ! $s[1] || in_array($s[1], $on))
                ->map(fn ($s, $key) => ['key' => $key, 'name' => $s[0], 'at' => ($at = $s[2]($b->id)) ? Carbon::parse($at)->toIso8601String() : null])->values();

            return [$b->id => ['steps' => $list->all(), 'done' => $list->whereNotNull('at')->count(), 'total' => $list->count(), 'next' => $list->firstWhere('at', null)['name'] ?? null]];
        })->all();
    }
}
