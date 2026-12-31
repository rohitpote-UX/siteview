<?php

namespace App\Services;

use App\Models\Attendance;
use App\Models\DailyReport;
use App\Models\Headcount;
use App\Models\Material;
use App\Models\MaterialRequest;
use App\Models\Project;
use App\Models\StockMove;
use App\Models\Task;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * What a person would otherwise type again. Everything comes from this company's own records, nothing is guessed
 * and nothing is saved here: the app fills the form and the person sends it.
 *
 * A hint is {t: English sentence with {0}, v: values}, so the app can say it in the reader's language.
 */
class Suggest
{
    public static function for(User $user, Project $project): array
    {
        return ['day' => today()->toDateString()] + array_filter([
            'report' => $user->allowed('report.submit') ? self::report($project, $user) : null,
            'attendance' => $user->allowed('labour.mark') ? self::attendance($project) : null,
            'materials' => $user->allowed('material.request') ? self::materials($project) : null,
            'bills' => $user->allowed('expense.submit') ? self::bills($user, $project) : null,
            'tasks' => $user->allowed('task.manage') && $user->business->has('tasks') ? self::tasks($user, $project) : null,
            'update' => $user->allowed('portal.manage') ? self::clientUpdate($project) : null,
        ], fn ($x) => $x !== null);
    }

    /**
     * The home screen's "Ready for you": work that can be finished in one or two taps, most useful first.
     * Each row opens a filled form or a page. None of them saves anything.
     */
    public static function today(User $user, Collection $projects): array
    {
        $rows = [];
        $onSite = in_array($user->role, ['supervisor', 'engineer', 'storekeeper']);
        $sent = DailyReport::whereIn('project_id', $projects->pluck('id'))->where('user_id', $user->id)->whereDate('date', today())->pluck('project_id');
        foreach ($projects->where('status', 'active') as $p) {
            $add = function (int $order, string $do, array $title, array $detail, array $start = []) use (&$rows, $p) {
                $rows[] = ['order' => $order, 'do' => $do, 'project_id' => $p->id, 'project' => $p->name, 'title' => $title, 'detail' => $detail, 'start' => (object) $start];
            };
            // Attendance and reports belong to whoever is on site. An owner is not nagged about them.
            if ($onSite && $user->allowed('labour.mark') && ($a = self::attendance($p)) && ! $a['marked_today']) {
                $n = count($a['workers']) + (int) $a['headcounts']->sum('count');
                if ($n) {
                    $add(1, 'attendance', self::hint('Mark {0} people present', $n), self::hint('Same as {0}', $a['date']), ['fill' => true]);
                }
            }
            if ($onSite && $user->allowed('report.submit') && ! $sent->contains($p->id)) {
                $r = self::report($p, $user);
                $n = count($r['done']) + count($r['planned']) + count($r['ongoing']) + count($r['blockers']);
                if ($n) {
                    $add(2, 'report', self::hint("Today's report is half written"), self::hint('{0} points ready to check', $n), ['fill' => true]);
                }
            }
            if ($user->allowed('material.request')) {
                foreach (self::materials($p)['now'] as $m) {
                    $add(3, 'material', self::hint('Ask for {0} {1} {2}', $m['quantity'], $m['unit'], $m['name']), $m['why'], ['material_id' => $m['material_id'], 'quantity' => $m['quantity']]);
                }
            }
            if ($user->allowed('expense.submit')) {
                foreach (self::bills($user, $p)['regular']->where('due', true)->take(2) as $b) {
                    $add(4, 'bill', self::hint('Add the {0} bill', $b['party'] ?? $b['description'] ?? $b['category']), self::hint('Last time {0} on {1}', Attention::inr($b['amount']), $b['last']),
                        ['party_id' => $b['party_id'], 'category' => $b['category'], 'description' => $b['description'], 'amount' => $b['amount']]);
                }
            }
            if ($user->allowed('portal.manage') && (! $p->published_at || $p->published_at->lt(now()->subDays(7))) && $p->members()->where('role', 'client')->exists() && ($n = count(self::clientUpdate($p)))) {
                $add(5, 'update', self::hint("Send the client this week's update"), self::hint('{0} finished items ready to share', $n));
            }
        }

        return ['day' => today()->toDateString(), 'items' => collect($rows)->sortBy('order')->take(8)->values()];
    }

    public static function hint(string $sentence, ...$values): array
    {
        return ['t' => $sentence, 'v' => $values];
    }

    private static function lines(?string $text): Collection
    {
        return collect(preg_split('/\R+|(?<=[.।])\s+/u', trim((string) $text)))->map(fn ($l) => trim($l))->filter()->values();
    }

    private static function report(Project $project, User $user): array
    {
        $last = DailyReport::where('project_id', $project->id)->whereDate('date', '<', today())->orderByDesc('date')->orderByDesc('id')->first();
        $tasks = $user->business->has('tasks') ? Task::where('project_id', $project->id)->orderByRaw('due_date IS NULL')->orderBy('due_date')->get() : collect();
        $open = $tasks->whereNotIn('status', ['done', 'verified']);
        $came = StockMove::with('material:id,name,unit')->where('project_id', $project->id)->where('type', 'receipt')->whereDate('date', today())->get();
        $late = MaterialRequest::with('material:id,name')->where('project_id', $project->id)->where('status', 'ordered')->whereDate('expected_on', '<', today())->get();
        $text = fn ($tasks) => $tasks->map(fn ($t) => self::hint('{0}', $t->title))->values();

        return [
            // Facts from today.
            'done' => $text($tasks->filter(fn ($t) => $t->completed_at?->isToday()))
                ->concat($came->map(fn ($m) => self::hint('{0} {1} {2} received', (float) $m->quantity, $m->material->unit, $m->material->name)))->values(),
            // What somebody said would happen. Kept apart: a plan is not proof.
            'planned' => self::lines($last?->next_plan)->map(fn ($l) => self::hint('{0}', $l))->take(5),
            'planned_on' => $last?->next_plan ? $last->date->toDateString() : null,
            'ongoing' => $text($open->where('status', 'in_progress')->take(5)),
            'blockers' => $late->map(fn ($r) => self::hint('{0} has not arrived, expected {1}', $r->material->name, $r->expected_on->toDateString()))->values()
                ->concat($open->where('status', 'waiting_material')->map(fn ($t) => self::hint('{0}: waiting for material', $t->title)))
                ->concat($open->where('status', 'blocked')->map(fn ($t) => self::hint('{0}: blocked', $t->title)))->take(5)->values(),
            'next' => $text($open->whereIn('status', ['todo', 'in_progress'])->filter(fn ($t) => $t->due_date?->lte(today()->addDays(4)))->take(5)),
        ];
    }

    /** The last day anyone worked here. */
    private static function attendance(Project $project): ?array
    {
        $people = Attendance::where('project_id', $project->id)->whereDate('date', '<', today())->where('status', '!=', 'absent');
        $counts = Headcount::where('project_id', $project->id)->whereDate('date', '<', today())->where('count', '>', 0);
        $date = collect([$people->clone()->max('date'), $counts->clone()->max('date')])->filter()->map(fn ($d) => substr($d, 0, 10))->max();
        if (! $date) {
            return null;
        }

        return [
            'date' => $date,
            // Not those who left, nor anyone already marked at another site today.
            'workers' => $people->whereDate('date', $date)->whereHas('worker', fn ($q) => $q->where('is_active', true))
                ->whereNotIn('worker_id', Attendance::where('project_id', '!=', $project->id)->whereDate('date', today())->where('status', '!=', 'absent')->select('worker_id'))->pluck('worker_id'),
            'headcounts' => $counts->whereDate('date', $date)->get(['skill', 'count']),
            'marked_today' => Attendance::where('project_id', $project->id)->whereDate('date', today())->exists() || Headcount::where('project_id', $project->id)->whereDate('date', today())->exists(),
        ];
    }

    private static function materials(Project $project): array
    {
        $requests = MaterialRequest::where('project_id', $project->id)->where('status', '!=', 'rejected')->orderByDesc('id')->get()->groupBy('material_id');
        $balances = Stock::balances(collect([$project->id]))->keyBy('material_id');
        $usual = [];
        $now = [];
        foreach (Material::whereIn('id', $requests->keys()->merge($balances->keys())->unique())->get() as $m) {
            $rows = $requests[$m->id] ?? collect();
            $last = $rows->first();
            $have = $balances[$m->id]['balance'] ?? 0;
            if ($last) {
                $usual[$m->id] = (float) $last->quantity;
            }
            if ($rows->whereIn('status', ['requested', 'approved', 'ordered'])->isNotEmpty()) {
                continue;
            }
            $item = ['material_id' => $m->id, 'name' => $m->name, 'unit' => $m->unit];
            if ($m->min_stock > 0 && $have < $m->min_stock) {
                $now[] = $item + ['quantity' => $last ? (float) $last->quantity : (float) max(1, ceil($m->min_stock * 2 - $have)), 'why' => self::hint('Only {0} {1} left, minimum is {2}', $have, $m->unit, (float) $m->min_stock)];
            } elseif ($rows->count() >= 3) {
                $every = (int) round($rows->last()->created_at->diffInDays($last->created_at, true) / ($rows->count() - 1));
                $since = (int) $last->created_at->diffInDays(now(), true);
                if ($every >= 3 && $since >= $every) {
                    $now[] = $item + ['quantity' => (float) $last->quantity, 'why' => self::hint('You order this about every {0} days. Last time was {1} days ago', $every, $since)];
                }
            }
        }

        return ['now' => array_slice($now, 0, 4), 'usual' => (object) $usual];
    }

    private static function bills(User $user, Project $project): array
    {
        // Site staff may learn only from bills they entered themselves. Same rule as the Money screen.
        $rows = Transaction::with('party:id,name')->whereIn('project_id', Project::visibleTo($user)->select('projects.id'))->where('type', 'expense')
            ->whereNull('voided_at')->where('approval', '!=', 'rejected')->when(! $user->allowed('finance.view'), fn ($q) => $q->where('created_by', $user->id))
            ->whereDate('date', '>=', today()->subDays(180))->orderByDesc('date')->orderByDesc('id')->limit(600)->get();

        // Bills raised by a delivery never need typing.
        $regular = $rows->where('project_id', $project->id)->whereNull('material_request_id')->whereNull('ra_bill_id')->groupBy(fn ($t) => $t->party_id.'|'.$t->category)
            ->filter(fn ($g) => $g->count() >= 2)->map(function ($g) {
                $t = $g->first();
                $every = (int) round($g->last()->date->diffInDays($t->date, true) / ($g->count() - 1));

                return ['party_id' => $t->party_id, 'party' => $t->party?->name, 'category' => $t->category, 'description' => $t->description, 'amount' => $t->amount, 'last' => $t->date->toDateString(),
                    'times' => $g->count(), 'due' => $every >= 5 && $t->date->diffInDays(today(), true) >= $every];
            })->sortByDesc(fn ($x) => [$x['due'], $x['times']])->take(5)->values();

        return [
            'regular' => $regular,
            'party_category' => (object) $rows->whereNotNull('party_id')->groupBy('party_id')->map(fn ($g) => $g->countBy('category')->sortDesc()->keys()->first())->all(),
            'recent' => $rows->where('date', '>=', today()->subDays(45))->map(fn ($t) => ['party_id' => $t->party_id, 'amount' => $t->amount, 'date' => $t->date->toDateString(), 'voucher_no' => $t->voucher_no])->values(),
        ];
    }

    private static function tasks(User $user, Project $project): array
    {
        $stages = $project->stages->where('progress', '<', 100)->take(2);
        $mine = Task::where('project_id', $project->id)->orderByDesc('id')->get();
        $members = $project->members()->where('role', '!=', 'client')->where('is_active', true)->pluck('users.id');
        $out = [];
        foreach ($stages as $s) {
            // Whoever did this stage last, or whoever gets most work here.
            $who = $mine->where('stage_id', $s->id)->whereIn('assignee_id', $members)->first()?->assignee_id ?? $mine->whereIn('assignee_id', $members)->countBy('assignee_id')->sortDesc()->keys()->first();
            $before = Task::whereIn('project_id', Project::visibleTo($user)->where('projects.id', '!=', $project->id)->select('projects.id'))
                ->whereHas('stage', fn ($q) => $q->where('name', $s->name))->orderByDesc('id')->limit(30)->pluck('title')->unique()->take(3)->map(fn ($t) => [$t, 3]);
            foreach (collect(config("siteview.stage_tasks.{$s->name}", []))->concat($before) as [$title, $days]) {
                $out[] = ['title' => $title, 'days' => $days, 'stage_id' => $s->id, 'stage' => $s->name, 'assignee_id' => $who];
            }
        }

        return ['ideas' => collect($out)->unique('title')->values(), 'used' => $mine->pluck('title')->unique()->values()];
    }

    /** Only what was finished. Blockers and costs are never offered for the client. */
    private static function clientUpdate(Project $project): array
    {
        return DailyReport::where('project_id', $project->id)->when($project->published_at, fn ($q, $at) => $q->whereDate('date', '>=', $at))
            ->orderByDesc('date')->limit(8)->get()->reverse()->flatMap(fn ($r) => self::lines($r->work_done))->unique()->values()->all();
    }

    /** A second look at a bill before money is approved. */
    public static function billChecks(Transaction $t, Collection $projectIds, array $ledger): array
    {
        $out = $t->bill_path || $t->ra_bill_id ? [] : [self::hint('No photo of the bill')];
        $others = Transaction::whereIn('project_id', $projectIds)->where('type', 'expense')->where('id', '!=', $t->id)->whereNull('voided_at')->where('approval', '!=', 'rejected');
        $twin = $others->clone()->where('amount', $t->amount)
            ->when($t->party_id, fn ($q) => $q->where('party_id', $t->party_id)->whereDate('date', '>=', $t->date->copy()->subDays(45)), fn ($q) => $q->where('project_id', $t->project_id)->where('category', $t->category)->whereDate('date', '>=', $t->date->copy()->subDays(7)))
            ->orderByDesc('id')->first();
        if ($twin) {
            $out[] = self::hint('Same amount as {0} on {1}. Is this entered twice?', $twin->voucher_no, $twin->date->toDateString());
        }
        if ($t->party_id) {
            $past = $others->clone()->where('approval', 'approved')->where('party_id', $t->party_id)->where('category', $t->category)->pluck('amount');
            if ($past->count() >= 3 && $t->amount > 1.5 * $past->avg()) {
                $out[] = self::hint('Higher than usual. Their bills are about {0}', Attention::inr((int) $past->avg()));
            }
        }
        // A delivery's bill or a subcontractor's RA bill is already set aside in the budget.
        $left = $ledger['remaining'] - ($t->material_request_id || $t->ra_bill_id ? 0 : $t->amount);
        if ($ledger['budget'] && $left < 0) {
            $out[] = self::hint('This site will be {0} over budget', Attention::inr(-$left));
        }

        return $out;
    }

    /** Before buying more: is it already here, or lying unused at another site? */
    public static function requestChecks(MaterialRequest $r, Collection $balances, Collection $names): array
    {
        $rows = $balances->where('material_id', $r->material_id);
        $out = [];
        $here = $rows->firstWhere('project_id', $r->project_id)['balance'] ?? 0;
        if ($here > 0) {
            $out[] = self::hint('{0} {1} still in stock at this site', $here, $r->material->unit);
        }
        $spare = $rows->where('project_id', '!=', $r->project_id)->map(fn ($b) => ['name' => $names[$b['project_id']] ?? null, 'n' => round($b['balance'] - $r->material->min_stock, 2)])->filter(fn ($b) => $b['name'] && $b['n'] > 0)->sortByDesc('n')->first();
        if ($spare) {
            $out[] = self::hint('{0} has {1} {2} to spare', $spare['name'], $spare['n'], $r->material->unit);
        }

        return $out;
    }
}
