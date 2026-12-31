<?php

namespace App\Services;

use App\Models\DailyReport;
use App\Models\Decision;
use App\Models\Issue;
use App\Models\Machine;
use App\Models\Material;
use App\Models\MaterialRequest;
use App\Models\Task;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * "What needs me today?" Plain rules over real rows, no guesses. Every item says why it is there and
 * links to the screen where it can be fixed. Items a user cannot act on are left out.
 */
class Attention
{
    public static function for(User $user, Collection $projects, Collection $ledger): array
    {
        $ids = $projects->pluck('id');
        $names = $projects->pluck('name', 'id');
        $active = $projects->where('status', 'active');
        $has = fn (string $feature) => $user->business->has($feature);
        $items = [];
        $add = function (string $type, string $level, int $pid, string $title, string $detail, string $link) use (&$items, $names) {
            $items[] = compact('type', 'level', 'title', 'detail', 'link') + ['project_id' => $pid, 'project' => $names[$pid]];
        };

        if ($user->allowed('finance.view')) {
            foreach ($active as $p) {
                $l = $ledger[$p->id];
                if ($p->budget && $l['recorded'] > $p->budget) {
                    $add('budget', 'high', $p->id, 'Over budget', self::inr(-$l['remaining']).' more than the budget'.($l['committed'] ? ', counting open orders' : ''), "/projects/{$p->id}/money");
                } elseif ($p->budget && $l['remaining'] < 0) {
                    $add('budget', 'medium', $p->id, 'Open orders will pass the budget', 'By '.self::inr(-$l['remaining']).' once they are delivered', "/projects/{$p->id}/money");
                }
            }
        }

        if ($user->allowed('finance.approve')) {
            foreach (Transaction::whole()->whereIn('project_id', $ids)->where('approval', 'pending')->whereNull('voided_at')
                ->selectRaw('project_id, COUNT(*) n, SUM(amount) total')->groupBy('project_id')->get() as $r) {
                $add('approval', 'medium', $r->project_id, $r->n == 1 ? '1 bill needs approval' : "{$r->n} bills need approval", self::inr($r->total).' in total', '/approvals');
            }
        }

        if ($user->allowed('material.approve')) {
            foreach (MaterialRequest::with('material')->whereIn('project_id', $ids)->where('status', 'requested')->get() as $r) {
                $add('material', $r->needed_by?->lte(today()->addDay()) ? 'high' : 'medium', $r->project_id, "{$r->material->name} requested",
                    self::qty($r->quantity)." {$r->material->unit}".($r->needed_by ? ', needed by '.$r->needed_by->format('j M') : ''), '/approvals');
            }
            foreach (MaterialRequest::with('material')->whereIn('project_id', $ids)->where('status', 'ordered')->whereDate('expected_on', '<', today())->get() as $r) {
                $add('delivery', 'high', $r->project_id, "{$r->material->name} delivery is late", 'Expected '.$r->expected_on->format('j M').", {$r->po_no}", "/projects/{$r->project_id}/materials");
            }
        }

        if ($user->allowed('income.view')) {
            foreach (Transaction::with('payments')->counted()->whereIn('project_id', $ids)->where('type', 'income')->whereDate('due_date', '<', today())->get() as $t) {
                $left = $t->amount - $t->payments->whereNull('voided_at')->sum('amount');
                if ($left > 0) {
                    $add('receivable', 'high', $t->project_id, 'Client payment overdue', self::inr($left).' was due '.$t->due_date->format('j M'), "/projects/{$t->project_id}/money");
                }
            }
        }

        if ($user->allowed('task.manage') && $has('tasks')) {
            foreach (Task::overdue()->whereIn('project_id', $ids)->selectRaw('project_id, COUNT(*) n, MIN(due_date) oldest')->groupBy('project_id')->get() as $r) {
                $add('task', 'medium', $r->project_id, $r->n == 1 ? '1 task is late' : "{$r->n} tasks are late", 'Oldest was due '.date('j M', strtotime($r->oldest)), "/projects/{$r->project_id}/tasks");
            }
        }
        if ($user->allowed('task.manage') && $has('reports')) {
            $latest = DailyReport::whereIn('project_id', $active->pluck('id'))->selectRaw('project_id, MAX(date) d')->groupBy('project_id')->pluck('d', 'project_id');
            foreach ($active as $p) {
                $last = isset($latest[$p->id]) ? substr($latest[$p->id], 0, 10) : null;
                // A site that starts today has nothing to report yet.
                if (($last ?? $p->start_date->toDateString()) < today()->subDay()->toDateString()) {
                    $add('report', 'medium', $p->id, 'No daily report', $last ? 'Last one was '.date('j M', strtotime($last)) : 'None submitted yet', "/projects/{$p->id}/reports");
                }
            }
        }

        foreach ($has('issues') ? Issue::whereIn('project_id', $ids)->where('status', 'open')->where('severity', 'high')->get() : [] as $i) {
            $add('issue', 'high', $i->project_id, $i->title, ucfirst($i->kind).' issue, open since '.$i->created_at->format('j M'), "/projects/{$i->project_id}/issues");
        }

        if ($has('snags')) {
            $late = Issue::whereIn('project_id', $ids)->where('status', 'open')->where('severity', '!=', 'high')->whereDate('due_date', '<', today())->when(! $user->allowed('task.manage'), fn ($q) => $q->where('assignee_id', $user->id));
            foreach ($late->selectRaw('project_id, COUNT(*) n, MIN(due_date) oldest')->groupBy('project_id')->get() as $r) {
                $add('issue', 'medium', $r->project_id, $r->n == 1 ? '1 snag is late' : "{$r->n} snags are late", 'Oldest was due '.date('j M', strtotime($r->oldest)), "/projects/{$r->project_id}/issues");
            }
        }

        if ($has('machines') && ($user->allowed('project.manage') || $user->allowed('finance.record'))) {
            foreach (Machine::whereIn('project_id', $ids)->where('is_active', true)->where('hired', true)->whereDate('return_on', '<=', today()->addDay())->get() as $m) {
                $add('machine', $m->return_on->lt(today()) ? 'high' : 'medium', $m->project_id, "{$m->name} should go back", 'Return date is '.$m->return_on->format('j M'), "/projects/{$m->project_id}/machines");
            }
        }

        if ($user->allowed('finance.view')) {
            foreach (Transaction::with('payments')->counted()->whereIn('project_id', $ids)->where('type', 'expense')->where('category', 'Retention')->whereDate('due_date', '<=', today())->get() as $t) {
                $left = $t->amount - $t->payments->whereNull('voided_at')->sum('amount');
                if ($left > 0) {
                    $add('approval', 'medium', $t->project_id, 'Retention can be released', self::inr($left).' was held until '.$t->due_date->format('j M'), "/projects/{$t->project_id}/money");
                }
            }
        }

        if ($user->allowed('portal.manage')) {
            foreach (Decision::whereIn('project_id', $ids)->where('kind', 'change')->where('status', 'pending')->get() as $d) {
                $add('client', 'medium', $d->project_id, 'Client asked for a change', $d->title, "/projects/{$d->project_id}/client");
            }
        }

        if ($user->allowed('stock.manage') || $user->allowed('material.approve')) {
            $materials = Material::all()->keyBy('id');
            foreach (Stock::balances($active->pluck('id')) as $b) {
                $m = $materials[$b['material_id']];
                if ($m->min_stock > 0 && $b['balance'] < $m->min_stock) {
                    $add('stock', 'medium', $b['project_id'], "{$m->name} is running low", self::qty($b['balance'])." {$m->unit} left, minimum is ".self::qty($m->min_stock), "/projects/{$b['project_id']}/materials");
                }
            }
        }

        usort($items, fn ($a, $b) => ($a['level'] === 'high' ? 0 : 1) <=> ($b['level'] === 'high' ? 0 : 1));

        return $items;
    }

    public static function qty(float $n): string
    {
        return rtrim(rtrim(number_format($n, 2, '.', ''), '0'), '.');
    }

    /** Indian grouping: 12,34,567 */
    public static function inr(int $paise): string
    {
        $rupees = (string) abs(intdiv($paise, 100));
        $last = substr($rupees, -3);
        $rest = substr($rupees, 0, -3);

        return ($paise < 0 ? '-' : '').'₹'.($rest !== '' ? preg_replace('/\B(?=(\d{2})+$)/', ',', $rest).',' : '').$last;
    }
}
