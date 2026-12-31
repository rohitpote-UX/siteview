<?php

namespace App\Http\Controllers;

use App\Models\Attendance;
use App\Models\DailyReport;
use App\Models\Headcount;
use App\Models\Lead;
use App\Models\Photo;
use App\Models\Project;
use App\Models\Task;
use App\Services\Attention;
use App\Services\Ledger;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __invoke(Request $request)
    {
        $user = $request->user();
        $projects = Project::visibleTo($user)->with(['stages', 'manager:id,name'])->orderByRaw("CASE status WHEN 'active' THEN 0 WHEN 'planning' THEN 1 WHEN 'on_hold' THEN 2 ELSE 3 END")->orderBy('due_date')->get();
        $ledger = Ledger::forProjects($projects);
        $ids = $projects->pluck('id');
        $money = $user->allowed('finance.view');
        $income = $user->allowed('income.view');

        return [
            'projects' => $projects->map(fn ($p) => ProjectController::summary($p, $user, $ledger[$p->id])),
            'money' => $money ? Ledger::redact(Ledger::total($ledger->values()), $income) : null,
            'attention' => Attention::for($user, $projects, $ledger),
            'workers_today' => Attendance::whereIn('project_id', $ids)->whereDate('date', today())->where('status', '!=', 'absent')->distinct()->count('worker_id')
                + (int) Headcount::whereIn('project_id', $ids)->whereDate('date', today())->sum('count'),
            'my_tasks' => ! $user->business->has('tasks') ? [] : Task::with(['project:id,name', 'stage:id,name'])->whereIn('project_id', $ids)->where('assignee_id', $user->id)
                ->whereNotIn('status', ['done', 'verified'])->orderByRaw('due_date IS NULL')->orderBy('due_date')->limit(20)->get(),
            'leads_due' => $user->business->has('leads') && $user->allowed('project.manage') ? Lead::whereNotIn('status', ['won', 'lost'])->whereDate('next_on', '<=', today())->count() : 0,
            'recent_reports' => ! $user->business->has('reports') ? [] : DailyReport::with(['user:id,name', 'project:id,name'])->whereIn('project_id', $ids)->orderByDesc('date')->orderByDesc('id')->limit(6)->get(),
            'recent_photos' => ! $user->business->has('reports') ? [] : Photo::with('project:id,name')->whereIn('project_id', $ids)->orderByDesc('taken_on')->orderByDesc('id')->limit(8)->get(),
            // Has this person already filed today's report, per project?
            'reported_today' => DailyReport::whereIn('project_id', $ids)->where('user_id', $user->id)->whereDate('date', today())->pluck('project_id'),
        ];
    }
}
