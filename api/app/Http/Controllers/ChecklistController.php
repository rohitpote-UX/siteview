<?php

namespace App\Http\Controllers;

use App\Models\Checklist;
use App\Models\Inspection;
use App\Models\Issue;
use App\Models\Project;
use App\Services\Audit;
use App\Services\FileStore;
use App\Services\Notify;
use Illuminate\Http\Request;

class ChecklistController extends Controller
{
    public function index()
    {
        $mine = Checklist::orderByDesc('is_active')->orderBy('name')->get();

        return ['checklists' => $mine, 'ready' => collect(config('features.checklists'))->whereNotIn('name', $mine->pluck('name'))->values()];
    }

    private function rules(string $need): array
    {
        return ['name' => [$need, 'string', 'max:80'], 'kind' => [$need, 'in:quality,safety'], 'items' => [$need, 'array', 'between:1,50'], 'items.*' => ['required', 'string', 'max:200'], 'is_active' => ['sometimes', 'boolean']];
    }

    public function store(Request $request)
    {
        $c = Checklist::create($request->validate($this->rules('required')));
        Audit::log('checklist.added', $c->name);

        return response()->json($c, 201);
    }

    public function update(Request $request, int $id)
    {
        $c = Checklist::findOrFail($id);
        $c->update($request->validate($this->rules('sometimes')));
        Audit::log('checklist.updated', $c->name);

        return $c;
    }

    public function project(Project $project)
    {
        return Inspection::with('user:id,name')->where('project_id', $project->id)->orderByDesc('date')->orderByDesc('id')->limit(200)->get();
    }

    /** Every "no" becomes an issue, so a failed check cannot be filed and forgotten. */
    public function check(Request $request, Project $project)
    {
        $data = $request->validate(['checklist_id' => ['required', 'integer'], 'answers' => ['required', 'json'], 'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'location' => ['nullable', 'string', 'max:120'],
            'photo' => ['nullable', ...array_slice(FileStore::IMAGE, 1)]]);
        $list = Checklist::findOrFail($data['checklist_id']);
        // The questions come back from the phone as they were shown, even if someone changed the list meanwhile.
        $answers = validator(['a' => json_decode($data['answers'], true)], ['a' => ['required', 'array', 'between:1,50'], 'a.*.q' => ['required', 'string', 'max:200'], 'a.*.a' => ['required', 'in:yes,no,na'], 'a.*.note' => ['nullable', 'string', 'max:300']])->validate()['a'];
        $answers = array_map(fn ($a) => ['q' => $a['q'], 'a' => $a['a'], 'note' => $a['note'] ?? null], array_values($answers));
        $failed = array_filter($answers, fn ($a) => $a['a'] === 'no');
        $path = $request->hasFile('photo') ? FileStore::put($request->file('photo'), $project, 'checks') : null;
        $check = Inspection::create(['project_id' => $project->id, 'checklist_id' => $list->id, 'user_id' => $request->user()->id, 'name' => $list->name, 'kind' => $list->kind, 'answers' => $answers, 'passed' => ! $failed,
            'location' => $data['location'] ?? null, 'photo_path' => $path, 'date' => $data['date']]);
        if ($request->user()->business->has('issues')) {
            foreach ($failed as $f) {
                Issue::create(['project_id' => $project->id, 'user_id' => $request->user()->id, 'title' => 'Not passed: '.mb_substr($f['q'], 0, 140), 'description' => trim(($f['note'] ?? '')."\n".$list->name), 'kind' => $list->kind, 'severity' => $list->kind === 'safety' ? 'high' : 'medium',
                    'status' => 'open', 'location' => $data['location'] ?? null, 'photo_path' => $path]);
            }
        }
        if ($failed) {
            Notify::team($project, 'task.verify', 'issues', "check:{$check->id}", Notify::hint('A check did not pass'), Notify::hint('{0}, {1}', $list->name, $project->name), "/projects/{$project->id}/checks", urgent: $list->kind === 'safety');
        }

        return response()->json($check->load('user:id,name'), 201);
    }
}
