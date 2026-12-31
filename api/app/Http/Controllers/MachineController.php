<?php

namespace App\Http\Controllers;

use App\Models\Machine;
use App\Models\MachineLog;
use App\Models\Project;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Attention;
use App\Services\Audit;
use App\Services\Notify;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Own and hired machines: where they are, how long they worked, and one bill for the hire. */
class MachineController extends Controller
{
    private const MANAGE = ['project.manage', 'finance.record'];

    private static function manages(User $u): bool
    {
        return $u->allowed(self::MANAGE[0]) || $u->allowed(self::MANAGE[1]);
    }

    private static function card(Machine $m, User $u): array
    {
        return $m->only('id', 'name', 'hired', 'unit', 'project_id', 'is_active') + ['return_on' => $m->return_on?->toDateString(), 'project' => $m->project?->only('id', 'name'), 'party' => $m->party?->only('id', 'name')]
            + (self::manages($u) ? ['rate' => $m->rate, 'party_id' => $m->party_id] : []);
    }

    public function index(Request $request)
    {
        $sites = Project::visibleTo($request->user())->pluck('id');

        return Machine::with(['party', 'project'])->orderByDesc('is_active')->orderBy('name')->get()
            ->when(! self::manages($request->user()), fn ($l) => $l->filter(fn ($m) => ! $m->project_id || $sites->contains($m->project_id)))
            ->map(fn ($m) => self::card($m, $request->user()))->values();
    }

    private function rules(Request $request, string $need): array
    {
        $ours = fn (string $table) => Rule::exists($table, 'id')->where('business_id', $request->user()->business_id);

        return ['name' => [$need, 'string', 'max:80'], 'hired' => [$need, 'boolean'], 'party_id' => ['sometimes', 'nullable', $ours('parties')], 'unit' => [$need, 'in:hour,day'], 'rate' => ['sometimes', 'integer', 'between:0,100000000000'],
            'project_id' => ['sometimes', 'nullable', $ours('projects')], 'return_on' => ['sometimes', 'nullable', 'date'], 'is_active' => ['sometimes', 'boolean']];
    }

    public function store(Request $request)
    {
        $m = Machine::create($request->validate($this->rules($request, 'required')));
        Audit::log('machine.added', $m->name, $m->project_id);

        return response()->json(self::card($m->refresh(), $request->user()), 201);
    }

    public function update(Request $request, int $id)
    {
        $m = Machine::findOrFail($id);
        $m->update($request->validate($this->rules($request, 'sometimes')));
        Audit::log('machine.updated', $m->name, $m->project_id, ['changed' => array_keys($m->getChanges())]);

        return self::card($m->refresh(), $request->user());
    }

    public function project(Request $request, Project $project)
    {
        $user = $request->user();
        $see = self::manages($user);
        $logs = MachineLog::with(['machine:id,name,unit', 'user:id,name'])->where('project_id', $project->id)->whereNull('voided_at')->orderByDesc('date')->orderByDesc('id')->limit(200)->get();
        $open = MachineLog::where('project_id', $project->id)->whereNull('voided_at')->whereNull('transaction_id')->selectRaw('machine_id, SUM(quantity) q, SUM(amount) total')->groupBy('machine_id')->get()->keyBy('machine_id');

        return [
            'machines' => Machine::with(['party', 'project'])->where(fn ($q) => $q->where('project_id', $project->id)->where('is_active', true)->orWhereIn('id', $logs->pluck('machine_id')))->orderBy('name')->get()
                ->map(fn ($m) => self::card($m, $user) + ['unbilled' => round((float) ($open[$m->id]->q ?? 0), 2)] + ($see ? ['unbilled_amount' => (int) ($open[$m->id]->total ?? 0)] : [])),
            'logs' => $see ? $logs : $logs->makeHidden('amount'),
            'diesel_30' => round((float) MachineLog::where('project_id', $project->id)->whereNull('voided_at')->whereDate('date', '>=', today()->subDays(30))->sum('diesel'), 2),
        ];
    }

    public function log(Request $request, Project $project)
    {
        $data = $request->validate(['machine_id' => ['required', Rule::exists('machines', 'id')->where('business_id', $request->user()->business_id)->where('is_active', true)], 'date' => ['required', 'date', 'before_or_equal:tomorrow'],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:31'], 'diesel' => ['sometimes', 'numeric', 'between:0,9999'], 'note' => ['nullable', 'string', 'max:200']]);
        $m = Machine::findOrFail($data['machine_id']);
        abort_if($m->unit === 'hour' && $data['quantity'] > 24, 422, 'A day has 24 hours.');
        $log = MachineLog::create($data + ['project_id' => $project->id, 'user_id' => $request->user()->id, 'amount' => (int) round($data['quantity'] * $m->rate)]);

        return response()->json(['id' => $log->id], 201);
    }

    public function voidLog(Request $request, Project $project, int $id)
    {
        $log = MachineLog::where('project_id', $project->id)->whereNull('voided_at')->lockForUpdate()->findOrFail($id);
        abort_unless($log->user_id === $request->user()->id || self::manages($request->user()), 403, 'Your role does not allow this.');
        abort_if($log->transaction_id, 422, 'This is already on a bill. Void the bill first.');
        $log->update(['voided_at' => now()]);
        Audit::log('machine.log_voided', $log->machine->name, $project->id, ['quantity' => $log->quantity]);

        return ['ok' => true];
    }

    /** One bill for every hour or day not billed yet. */
    public function bill(Request $request, Project $project, int $id)
    {
        $m = Machine::lockForUpdate()->findOrFail($id);
        $user = $request->user();
        $logs = MachineLog::where('project_id', $project->id)->where('machine_id', $m->id)->whereNull('voided_at')->whereNull('transaction_id')->lockForUpdate()->get();
        abort_if(! $m->hired, 422, 'Only a hired machine has a hire bill.');
        abort_if($logs->sum('amount') < 1, 422, 'There is nothing to bill. Check the rate of this machine.');
        $approved = $user->allowed('finance.approve');
        $t = Transaction::create(['project_id' => $project->id, 'party_id' => $m->party_id, 'type' => 'expense', 'category' => 'Machinery', 'amount' => $logs->sum('amount'), 'date' => today(), 'voucher_no' => Voucher::next($project->business_id, 'EXP'),
            'description' => $m->name.', '.Attention::qty($logs->sum('quantity')).' '.($m->unit === 'hour' ? 'hours' : 'days').', '.$logs->min('date')->format('j M').' to '.$logs->max('date')->format('j M'),
            'approval' => $approved ? 'approved' : 'pending', 'approved_by' => $approved ? $user->id : null, 'created_by' => $user->id]);
        MachineLog::whereIn('id', $logs->pluck('id'))->update(['transaction_id' => $t->id]);
        Audit::log('expense.recorded', $t->voucher_no, $project->id, ['amount' => $t->amount]);
        if (! $approved) {
            Notify::team($project, 'finance.approve', 'approvals', "bill:{$t->id}", Notify::hint('A bill needs your approval'), Notify::hint('{0} sent it for {1}.', $user->name, $project->name), '/approvals');
        }

        return response()->json(['voucher_no' => $t->voucher_no], 201);
    }
}
