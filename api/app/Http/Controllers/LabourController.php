<?php

namespace App\Http\Controllers;

use App\Models\Attendance;
use App\Models\Headcount;
use App\Models\Project;
use App\Models\Worker;
use App\Models\WorkerPayment;
use App\Services\Audit;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LabourController extends Controller
{
    private const DAY = ['present' => 1.0, 'half' => 0.5, 'absent' => 0.0];

    /** One worker list for the whole company, whichever site they are on. */
    public function workers(Request $request)
    {
        $rows = Worker::where('is_active', true)->orderBy('name')->get();
        if (! $request->user()->allowed('labour.wages')) {
            return $rows->makeHidden('daily_wage');
        }
        $earned = Attendance::selectRaw('worker_id, SUM(earned) total')->groupBy('worker_id')->pluck('total', 'worker_id');
        $paid = WorkerPayment::whereNull('voided_at')->selectRaw('worker_id, SUM(amount) total')->groupBy('worker_id')->pluck('total', 'worker_id');

        return $rows->map(fn ($w) => $w->toArray() + ['earned' => (int) ($earned[$w->id] ?? 0), 'paid' => (int) ($paid[$w->id] ?? 0), 'balance' => (int) ($earned[$w->id] ?? 0) - (int) ($paid[$w->id] ?? 0)]);
    }

    public function storeWorker(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:80'], 'phone' => ['nullable', 'string', 'max:20'], 'skill' => ['required', 'string', 'max:40'], 'daily_wage' => ['required', 'integer', 'between:0,10000000']]);
        $worker = Worker::create($data);
        Audit::log('worker.added', $worker->name, null, ['daily_wage' => $worker->daily_wage]);

        return response()->json($worker, 201);
    }

    public function updateWorker(Request $request, int $id)
    {
        $worker = Worker::findOrFail($id);
        $old = $worker->daily_wage;
        $worker->update($request->validate(['name' => ['sometimes', 'string', 'max:80'], 'phone' => ['sometimes', 'nullable', 'string', 'max:20'], 'skill' => ['sometimes', 'string', 'max:40'], 'daily_wage' => ['sometimes', 'integer', 'between:0,10000000'], 'is_active' => ['sometimes', 'boolean']]));
        Audit::log('worker.updated', $worker->name, null, ['wage_before' => $old, 'wage_after' => $worker->daily_wage]);

        return $worker;
    }

    public function project(Request $request, Project $project)
    {
        $date = $request->validate(['date' => ['sometimes', 'date']])['date'] ?? today()->toDateString();
        $wages = $request->user()->allowed('labour.wages');
        $rows = Attendance::with('worker:id,name,skill')->where('project_id', $project->id)->whereDate('date', $date)->get();

        // Two weeks of man-days for the small chart.
        $from = today()->subDays(13);
        $week = Attendance::where('project_id', $project->id)->whereDate('date', '>=', $from)->where('status', '!=', 'absent')->get()->groupBy(fn ($a) => $a->date->toDateString());
        $heads = Headcount::where('project_id', $project->id)->whereDate('date', '>=', $from)->get()->groupBy(fn ($h) => $h->date->toDateString());

        return [
            'date' => $date,
            'attendance' => $wages ? $rows : $rows->makeHidden('earned'),
            'headcounts' => Headcount::where('project_id', $project->id)->whereDate('date', $date)->get(),
            // People who worked here in the last two weeks, so the likely names come first.
            'regulars' => $week->flatten(1)->pluck('worker_id')->unique()->values(),
            // How much of today each worker has already given to another site.
            'elsewhere' => Attendance::where('project_id', '!=', $project->id)->whereDate('date', $date)->where('status', '!=', 'absent')->get()
                ->groupBy('worker_id')->map(fn ($g) => $g->sum(fn ($a) => self::DAY[$a->status])),
            'days' => collect(range(0, 13))->map(function ($i) use ($from, $week, $heads) {
                $d = $from->copy()->addDays($i)->toDateString();

                return ['date' => $d, 'workers' => ($week[$d] ?? collect())->count() + (int) ($heads[$d] ?? collect())->sum('count')];
            }),
            'cost' => $wages ? (int) Attendance::where('project_id', $project->id)->sum('earned') : null,
            'payments' => $wages ? WorkerPayment::with('worker:id,name')->where('project_id', $project->id)->orderByDesc('date')->orderByDesc('id')->limit(50)->get() : [],
        ];
    }

    /** Saves the whole muster for one day. Marking again corrects it, and the change is logged. */
    public function mark(Request $request, Project $project)
    {
        $user = $request->user();
        $data = $request->validate([
            'date' => ['required', 'date', 'before_or_equal:tomorrow'],
            'entries' => ['present', 'array', 'max:500'], 'entries.*.worker_id' => ['required', 'distinct', Rule::exists('workers', 'id')->where('business_id', $user->business_id)],
            'entries.*.status' => ['required', 'in:present,half,absent'], 'entries.*.overtime_hours' => ['sometimes', 'numeric', 'between:0,12'],
            'headcounts' => ['sometimes', 'array', 'max:20'], 'headcounts.*.skill' => ['required', 'string', 'max:40', 'distinct'], 'headcounts.*.count' => ['required', 'integer', 'between:0,2000'],
        ]);
        $date = substr($data['date'], 0, 10);
        // Lock the workers so two sites marking the same person at once cannot both pass the one-day check.
        $workers = Worker::whereIn('id', collect($data['entries'])->pluck('worker_id'))->lockForUpdate()->get()->keyBy('id');
        $elsewhere = Attendance::with('project:id,name')->whereIn('worker_id', $workers->keys())->where('project_id', '!=', $project->id)->whereDate('date', $date)->get()->groupBy('worker_id');
        $existing = Attendance::where('project_id', $project->id)->whereDate('date', $date)->get()->keyBy('worker_id');
        $corrections = [];

        foreach ($data['entries'] as $e) {
            $w = $workers[$e['worker_id']];
            $other = $elsewhere[$w->id] ?? collect();
            abort_if($other->sum(fn ($a) => self::DAY[$a->status]) + self::DAY[$e['status']] > 1, 422,
                "{$w->name} is already marked at {$other->first()?->project->name} on this day. Use half day at both sites.");

            $row = $existing[$w->id] ?? new Attendance(['project_id' => $project->id, 'worker_id' => $w->id, 'date' => $date]);
            $hours = $e['status'] === 'absent' ? 0 : ($e['overtime_hours'] ?? 0);
            if ($row->exists && $row->status === $e['status'] && $row->overtime_hours == $hours) {
                continue;
            }
            if ($row->exists) {
                $corrections[] = "{$w->name}: {$row->status} to {$e['status']}";
            }
            // Overtime is paid at the normal hourly rate of an 8-hour day.
            $row->fill(['status' => $e['status'], 'overtime_hours' => $hours, 'marked_by' => $user->id,
                'earned' => (int) round($w->daily_wage * (self::DAY[$e['status']] + $hours / 8))])->save();
        }

        foreach ($data['headcounts'] ?? [] as $h) {
            $row = Headcount::where('project_id', $project->id)->whereDate('date', $date)->where('skill', $h['skill'])->first()
                ?? new Headcount(['project_id' => $project->id, 'date' => $date, 'skill' => $h['skill']]);
            $row->fill(['count' => $h['count']])->save();
        }
        if ($corrections) {
            Audit::log('attendance.corrected', "Attendance {$date}", $project->id, ['changes' => $corrections]);
        }

        return response()->json(['ok' => true], 201);
    }

    public function pay(Request $request, Project $project)
    {
        $data = $request->validate([
            'worker_id' => ['required', Rule::exists('workers', 'id')->where('business_id', $request->user()->business_id)], 'kind' => ['required', 'in:wage,advance'],
            'amount' => ['required', 'integer', 'between:1,1000000000'], 'method' => ['required', FinanceController::METHODS], 'date' => ['required', 'date', 'before_or_equal:tomorrow'],
        ]);
        $p = WorkerPayment::create($data + ['project_id' => $project->id, 'voucher_no' => Voucher::next($request->user()->business_id, 'WGE'), 'created_by' => $request->user()->id]);
        Audit::log("worker.{$p->kind}", $p->voucher_no, $project->id, ['amount' => $p->amount, 'worker' => $p->worker->name]);

        return response()->json($p->load('worker:id,name'), 201);
    }
}
