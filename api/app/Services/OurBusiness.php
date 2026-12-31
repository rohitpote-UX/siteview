<?php

namespace App\Services;

use App\Models\Business;
use App\Models\PlatformPayment;
use App\Models\PlatformPlan;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * The figures of our own business. Revenue is money received without its GST: GST is collected for the government.
 * It says nothing about a client's own projects or money.
 */
class OurBusiness
{
    public const MONTHS = ['month' => 1, 'quarter' => 3, 'half' => 6, 'year' => 12];

    private const QUIET_AFTER = 14;

    /** April to March. */
    public static function yearStart(Carbon $day): Carbon
    {
        return Carbon::create($day->month >= 4 ? $day->year : $day->year - 1, 4, 1)->startOfDay();
    }

    public static function monthly(Business $b): float
    {
        return ($b->price ?? 0) / (self::MONTHS[$b->price_every] ?? 1);
    }

    public static function summary(): array
    {
        $today = today();
        $all = Business::where('is_test', false)->orderBy('name')->get();
        $paid = PlatformPayment::counted()->get(['business_id', 'amount', 'gst', 'paid_on']);
        $net = fn ($rows) => (int) $rows->sum(fn ($p) => $p->amount - $p->gst);
        $between = fn (Carbon $from, Carbon $to) => $paid->filter(fn ($p) => $p->paid_on->betweenIncluded($from, $to));
        $month = $today->copy()->startOfMonth();
        $year = self::yearStart($today);
        $last = $month->copy()->subMonth();
        $yearRows = $between($year, $today);
        $monthRows = $between($month, $today);

        $state = $all->groupBy(fn ($b) => $b->state());
        $active = $state->get('active', collect());
        $paying = $active->filter(fn ($b) => $b->price > 0);
        $owners = User::where('role', 'owner')->where('is_active', true)->orderByDesc('id')->get(['business_id', 'name', 'phone'])->keyBy('business_id');
        $row = fn (Business $b) => ['owner' => $owners->get($b->id)?->only('name', 'phone'), 'id' => $b->id, 'name' => $b->name, 'price' => $b->price, 'price_every' => $b->price_every, 'ends_on' => $b->ends_on?->toDateString()];

        $seen = DB::table('personal_access_tokens')->where('tokenable_type', User::class)->join('users', 'users.id', '=', 'tokenable_id')
            ->selectRaw('users.business_id b, MAX(last_used_at) at')->groupBy('users.business_id')->pluck('at', 'b');
        // New clients who stand still. After two months they are no longer new.
        $new = $active->filter(fn ($b) => $b->created_at->betweenIncluded($today->copy()->subDays(60), now()->subDays(3)));
        $start = GettingStarted::for($new);
        $stuck = $new->filter(fn ($b) => $start[$b->id]['next']);
        $quiet = $active->whereNotIn('id', $stuck->pluck('id'))->filter(fn ($b) => Carbon::parse($seen[$b->id] ?? $b->created_at)->lt($today->copy()->subDays(self::QUIET_AFTER)));

        return [
            'clients' => ['total' => $all->count(), 'active' => $active->count(), 'paying' => $paying->count(), 'read_only' => $state->get('read_only', collect())->count(), 'closed' => $state->get('closed', collect())->count(),
                'new_month' => $all->filter(fn ($b) => $b->created_at->gte($month))->count(), 'new_year' => $all->filter(fn ($b) => $b->created_at->gte($year))->count(), 'test' => Business::where('is_test', true)->count()],
            'revenue' => ['month' => $net($monthRows), 'last_month_same_days' => $net($between($last, $last->copy()->addDays(min($today->day, $last->daysInMonth) - 1))), 'last_month' => $net($between($last, $last->copy()->endOfMonth())),
                'year' => $net($yearRows), 'year_from' => $year->toDateString(), 'year_gst' => (int) $yearRows->sum('gst'), 'all' => $net($paid)],
            'monthly' => (int) round($paying->sum(fn ($b) => self::monthly($b))),
            'months' => collect(range(11, 0))->map(function ($back) use ($month, $between, $net, $all) {
                $from = $month->copy()->subMonths($back);
                $to = $from->copy()->endOfMonth();

                return ['month' => $from->format('Y-m'), 'revenue' => $net($between($from, $to)), 'new' => $all->filter(fn ($b) => $b->created_at->betweenIncluded($from, $to))->count()];
            })->all(),
            // Time is up and nobody closed them: the money to ask for first.
            'overdue' => $all->filter(fn ($b) => ($b->status ?? 'active') === 'active' && $b->state() === 'read_only')->sortBy('ends_on')->map($row)->values(),
            'renewals' => $active->filter(fn ($b) => $b->ends_on && $b->ends_on->lte($today->copy()->addDays(30)))->sortBy('ends_on')->map($row)->values(),
            'no_price' => $active->filter(fn ($b) => $b->price === null)->map($row)->values(),
            'no_end' => $paying->filter(fn ($b) => ! $b->ends_on)->map($row)->values(),
            'quiet' => $quiet->map(fn ($b) => ['last_seen' => isset($seen[$b->id]) ? Carbon::parse($seen[$b->id])->toIso8601String() : null] + $row($b))->values(),
            'calls' => $all->filter(fn ($b) => $b->next_call_on?->lte($today))->sortBy('next_call_on')->map(fn ($b) => ['next_call_on' => $b->next_call_on->toDateString()] + $row($b))->values(),
            'stuck' => $stuck->map(fn ($b) => ['start' => collect($start[$b->id])->except('steps')] + $row($b))->values(),
            'plans' => PlatformPlan::whereIn('id', $all->pluck('plan_id')->filter())->orderBy('id')->get()->map(fn ($p) => ['name' => $p->name, 'n' => $all->filter(fn ($b) => $b->plan_id === $p->id && $b->state() !== 'closed')->count()])->where('n', '>', 0)->values(),
            'top' => $yearRows->groupBy('business_id')->map(fn ($rows, $id) => ['id' => (int) $id, 'name' => $all->firstWhere('id', $id)?->name, 'amount' => $net($rows)])->sortByDesc('amount')->take(5)->values(),
            'kinds' => $all->filter(fn ($b) => $b->state() !== 'closed')->groupBy(fn ($b) => $b->kind ?? '')->map(fn ($rows, $kind) => ['kind' => $kind ?: null, 'n' => $rows->count()])->sortByDesc('n')->values(),
        ];
    }
}
