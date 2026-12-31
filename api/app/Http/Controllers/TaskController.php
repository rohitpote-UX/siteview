<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Models\Task;
use App\Services\Notify;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TaskController extends Controller
{
    private const STATUSES = ['todo', 'in_progress', 'waiting_material', 'waiting_approval', 'blocked', 'done', 'verified'];

    private const WITH = ['stage:id,name', 'assignee:id,name', 'verifier:id,name', 'dependsOn:id,title,status', 'comments.user:id,name'];

    public function index(Project $project)
    {
        return $project->tasks()->with(self::WITH)->orderByRaw('due_date IS NULL')->orderBy('due_date')->get();
    }

    private function rules(Project $project): array
    {
        return [
            'title' => ['required', 'string', 'max:160'], 'description' => ['nullable', 'string', 'max:2000'], 'location' => ['nullable', 'string', 'max:120'],
            'stage_id' => ['nullable', Rule::exists('stages', 'id')->where('project_id', $project->id)],
            'depends_on_id' => ['nullable', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
            'assignee_id' => ['nullable', Rule::exists('project_user', 'user_id')->where('project_id', $project->id)],
            'priority' => ['sometimes', 'in:low,normal,high'], 'due_date' => ['nullable', 'date'],
        ];
    }

    public function store(Request $request, Project $project)
    {
        $task = $project->tasks()->create($request->validate($this->rules($project)) + ['created_by' => $request->user()->id, 'status' => 'todo']);
        $this->tellAssignee($project, $task);

        return response()->json($task->load(self::WITH), 201);
    }

    public function update(Request $request, Project $project, int $id)
    {
        $task = $project->tasks()->findOrFail($id);
        $user = $request->user();
        $rules = ['status' => ['sometimes', Rule::in(self::STATUSES)], 'progress' => ['sometimes', 'integer', 'between:0,100']];
        if ($user->allowed('task.manage')) {
            $rules += collect($this->rules($project))->map(fn ($r) => ['sometimes', ...$r])->all();
        } else {
            abort_unless($task->assignee_id === $user->id, 403, 'This task is assigned to someone else.');
        }
        $data = $request->validate($rules);

        $status = $data['status'] ?? $task->status;
        abort_if(in_array('verified', [$status, $task->status]) && $status !== $task->status && ! $user->allowed('task.verify'), 403, 'Only an engineer or manager can verify or reopen this.');
        abort_if($status === 'verified' && ! in_array($task->status, ['done', 'verified']), 422, 'Mark the task done before verifying it.');
        abort_if(($data['depends_on_id'] ?? null) === $task->id, 422, 'A task cannot wait for itself.');
        if (isset($data['status']) && in_array($status, ['in_progress', 'done']) && $task->dependsOn && ! in_array($task->dependsOn->status, ['done', 'verified'])) {
            abort(422, "Finish \"{$task->dependsOn->title}\" first.");
        }

        if (in_array($status, ['done', 'verified'])) {
            $data['progress'] = 100;
            $data['completed_at'] = $task->completed_at ?? now();
        } elseif (isset($data['status'])) {
            $data['completed_at'] = null;
            $data['progress'] = min(95, $data['progress'] ?? $task->progress);
        }
        $data['verified_by'] = $status === 'verified' ? ($task->verified_by ?? $user->id) : null;
        $task->update($data);
        if ($task->wasChanged('assignee_id')) {
            $this->tellAssignee($project, $task);
        }

        return $task->load(self::WITH);
    }

    private function tellAssignee(Project $project, Task $task): void
    {
        if ($task->assignee_id) {
            Notify::person($task->assignee_id, $project, 'tasks', "task:{$task->id}:{$task->assignee_id}", Notify::hint('You have a new task'), Notify::hint('{0}, {1}', $task->title, $project->name), "/projects/{$project->id}/tasks");
        }
    }

    public function comment(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['body' => ['required', 'string', 'max:2000']]);
        $task = $project->tasks()->findOrFail($id);

        return response()->json($task->comments()->create($data + ['user_id' => $request->user()->id])->load('user:id,name'), 201);
    }
}
