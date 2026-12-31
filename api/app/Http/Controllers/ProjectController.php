<?php

namespace App\Http\Controllers;

use App\Models\Attendance;
use App\Models\Business;
use App\Models\Headcount;
use App\Models\Project;
use App\Models\Stage;
use App\Models\User;
use App\Services\Attention;
use App\Services\Audit;
use App\Services\Ledger;
use App\Services\Suggest;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class ProjectController extends Controller
{
    /** The card every project list shows. */
    public static function summary(Project $p, User $user, array $ledger): array
    {
        $income = $user->allowed('income.view');
        $row = $p->only('id', 'name', 'client_name', 'location', 'category', 'status', 'floors', 'budget', 'contract_amount', 'manager_id', 'published_progress')
            + ['start_date' => $p->start_date->toDateString(), 'due_date' => $p->due_date->toDateString(),
                'progress' => $p->progress(), 'planned_progress' => $p->plannedProgress(), 'stage' => $p->currentStage()?->name,
                'manager' => $p->manager?->only('id', 'name'),
                'money' => $user->allowed('finance.view') ? Ledger::redact($ledger, $income) : null];
        if (! $income) {
            unset($row['contract_amount']);
        }
        if (! $user->allowed('finance.view')) {
            unset($row['budget']);
        }

        return $row;
    }

    public function index(Request $request)
    {
        $projects = Project::visibleTo($request->user())->with(['stages', 'manager:id,name'])->orderBy('due_date')->get();
        $ledger = Ledger::forProjects($projects);

        return $projects->map(fn ($p) => self::summary($p, $request->user(), $ledger[$p->id]));
    }

    public function show(Request $request, Project $project)
    {
        $user = $request->user();
        $ledger = Ledger::forProjects(collect([$project]));

        return self::summary($project->load('manager:id,name'), $user, $ledger[$project->id]) + [
            'stages' => $project->stages,
            'members' => $project->members()->get(['users.id', 'name', 'role', 'phone'])->map->only('id', 'name', 'role', 'phone'),
            'attention' => Attention::for($user, collect([$project]), $ledger),
            'counts' => [
                'tasks_open' => $project->tasks()->whereNotIn('status', ['done', 'verified'])->count(),
                'tasks_late' => $project->tasks()->overdue()->count(),
                'issues_open' => $project->issues()->where('status', 'open')->count(),
                'workers_today' => Attendance::where('project_id', $project->id)->whereDate('date', today())->where('status', '!=', 'absent')->count()
                    + (int) Headcount::where('project_id', $project->id)->whereDate('date', today())->sum('count'),
            ],
            'photos' => $project->photos()->orderByDesc('taken_on')->orderByDesc('id')->limit(6)->get(),
            'latest_report' => $project->reports()->with('user:id,name')->orderByDesc('date')->first(),
        ];
    }

    private function rules(Request $request, bool $creating): array
    {
        $need = $creating ? 'required' : 'sometimes';
        $colleague = Rule::exists('users', 'id')->where('business_id', $request->user()->business_id);

        return [
            'name' => [$need, 'string', 'max:120'], 'client_name' => ['nullable', 'string', 'max:120'], 'location' => ['nullable', 'string', 'max:160'],
            'category' => ['sometimes', 'in:residential,commercial,industrial,renovation,interior,infrastructure,civil,institutional'],
            'status' => ['sometimes', 'in:planning,active,on_hold,completed'], 'floors' => ['sometimes', 'integer', 'between:1,12'],
            'start_date' => [$need, 'date'], 'due_date' => [$need, 'date', 'after:start_date'],
            'contract_amount' => ['sometimes', 'integer', 'min:0', 'max:9000000000000000'], 'budget' => ['sometimes', 'integer', 'min:0', 'max:9000000000000000'],
            'manager_id' => ['sometimes', 'nullable', $colleague], 'member_ids' => ['sometimes', 'array'], 'member_ids.*' => [$colleague],
        ];
    }

    private function room(Request $request): void
    {
        $b = Business::lockForUpdate()->find($request->user()->business_id);
        abort_if($b->max_projects && Project::where('status', '!=', 'completed')->count() >= $b->max_projects, 422, "Your plan has room for {$b->max_projects} running projects. Contact us to add more.");
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules($request, true) + ['stages' => ['sometimes', 'array', 'min:1', 'max:30'], 'stages.*' => ['string', 'max:80']]);
        $user = $request->user();
        $this->room($request);
        $project = Project::create(collect($data)->except('member_ids', 'stages')->all());
        $project->members()->sync(collect($data['member_ids'] ?? [])->push($user->id)->push($data['manager_id'] ?? null)->filter()->unique());

        // Lay the stages end to end across the project, each as long as its weight. Easy to correct later.
        $defaults = collect($user->business->stages ?: config('siteview.stages'))->pluck(1, 0);
        $names = $data['stages'] ?? $defaults->keys()->all();
        $weights = collect($names)->map(fn ($n) => $defaults[$n] ?? 5);
        $days = $project->start_date->diffInDays($project->due_date);
        $before = 0;
        foreach ($names as $i => $name) {
            $from = (int) floor($days * $before / $weights->sum());
            $before += $weights[$i];
            $to = max($from, (int) floor($days * $before / $weights->sum()) - 1);
            Stage::create(['project_id' => $project->id, 'name' => $name, 'position' => $i, 'weight' => $weights[$i], 'progress' => 0,
                'planned_start' => $project->start_date->copy()->addDays($from), 'planned_end' => $project->start_date->copy()->addDays($to)]);
        }
        Audit::log('project.created', $project->name, $project->id);

        return response()->json(['id' => $project->id], 201);
    }

    public function update(Request $request, Project $project)
    {
        $data = $request->validate($this->rules($request, false));
        if (! $request->user()->allowed('income.view')) {
            unset($data['contract_amount']);
        }
        // A manager runs the job but does not rewrite what it was sold or budgeted for.
        if (! $request->user()->allowed('finance.approve')) {
            unset($data['budget'], $data['contract_amount']);
        }

        $start = Carbon::parse($data['start_date'] ?? $project->start_date);
        abort_unless(Carbon::parse($data['due_date'] ?? $project->due_date)->gt($start), 422, 'The finish date must be after the start date.');

        if ($project->status === 'completed' && ($data['status'] ?? 'completed') !== 'completed') {
            $this->room($request);
        }
        $before = $project->only('budget', 'contract_amount', 'status');
        $before['due_date'] = $project->due_date->toDateString();
        $project->update(collect($data)->except('member_ids')->all());
        if (isset($data['member_ids'])) {
            $project->members()->sync(collect($data['member_ids'])->push($project->manager_id)->filter()->unique());
        }
        Audit::log('project.updated', $project->name, $project->id, ['before' => $before, 'changed' => array_keys($data)]);

        return ['ok' => true];
    }

    public function updateStage(Request $request, Project $project, int $id)
    {
        $stage = $project->stages()->findOrFail($id);
        $data = $request->validate(['progress' => ['sometimes', 'integer', 'between:0,100'], 'planned_start' => ['sometimes', 'date'], 'planned_end' => ['sometimes', 'date', 'after_or_equal:planned_start']]);
        $from = $stage->progress;
        $stage->update($data);
        Audit::log('stage.updated', $stage->name, $project->id, ['from' => $from, 'to' => $stage->progress]);

        return ['progress' => $project->load('stages')->progress()];
    }

    /** The short "Ready for you" list on the home screen. */
    public function assistant(Request $request)
    {
        if (! $request->user()->business->has('assistant')) {
            return ['day' => today()->toDateString(), 'items' => []];
        }

        return Suggest::today($request->user(), Project::visibleTo($request->user())->with('stages')->get());
    }

    /** Each part of the answer is included only if this person may do that job. */
    public function suggest(Request $request, Project $project)
    {
        return (object) ($request->user()->business->has('assistant') ? Suggest::for($request->user(), $project) : []);
    }
}
