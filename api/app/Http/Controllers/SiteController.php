<?php

namespace App\Http\Controllers;

use App\Models\DailyReport;
use App\Models\Issue;
use App\Models\Project;
use App\Services\Audit;
use App\Services\FileStore;
use App\Services\Notify;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Daily reports, photos and issues: what the field team sends in. */
class SiteController extends Controller
{
    public function reports(Project $project)
    {
        $photos = $project->photos()->get()->groupBy(fn ($p) => $p->taken_on->toDateString());

        return $project->reports()->with('user:id,name')->orderByDesc('date')->orderByDesc('id')->limit(120)->get()
            ->map(fn ($r) => $r->toArray() + ['photos' => $photos[$r->date->toDateString()] ?? []]);
    }

    /** One report per person per day. Sending again corrects the earlier one. */
    public function storeReport(Request $request, Project $project)
    {
        $data = $request->validate([
            'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'weather' => ['nullable', 'in:clear,cloudy,rain,hot'],
            'work_done' => ['required', 'string', 'max:4000'], 'work_ongoing' => ['nullable', 'string', 'max:4000'],
            'blockers' => ['nullable', 'string', 'max:4000'], 'next_plan' => ['nullable', 'string', 'max:4000'], 'safety_incident' => ['sometimes', 'boolean'],
        ]);
        $date = substr($data['date'], 0, 10);
        $report = DailyReport::where('project_id', $project->id)->where('user_id', $request->user()->id)->whereDate('date', $date)->first()
            ?? new DailyReport(['project_id' => $project->id, 'user_id' => $request->user()->id]);
        $corrected = $report->exists;
        $report->fill(['date' => $date] + $data)->save();
        if ($corrected) {
            Audit::log('report.corrected', "Daily report {$date}", $project->id);
        }

        return response()->json($report->load('user:id,name'), 201);
    }

    public function photos(Request $request, Project $project)
    {
        return $project->photos()->when($request->boolean('deleted'), fn ($q) => $q->onlyTrashed())->with('user:id,name')->orderByDesc('taken_on')->orderByDesc('id')->limit(300)->get();
    }

    public function storePhoto(Request $request, Project $project)
    {
        $data = $request->validate([
            'photo' => FileStore::IMAGE, 'caption' => ['nullable', 'string', 'max:200'], 'taken_on' => ['required', 'date', 'before_or_equal:tomorrow'],
            'stage_id' => ['nullable', Rule::exists('stages', 'id')->where('project_id', $project->id)],
        ]);
        unset($data['photo']);
        $photo = $project->photos()->create($data + ['path' => FileStore::put($request->file('photo'), $project, 'photos'), 'user_id' => $request->user()->id]);

        return response()->json($photo, 201);
    }

    public function updatePhoto(Request $request, Project $project, int $id)
    {
        $photo = $project->photos()->findOrFail($id);
        $photo->update($request->validate(['shared' => ['sometimes', 'boolean'], 'caption' => ['sometimes', 'nullable', 'string', 'max:200']]));

        return $photo;
    }

    /** Goes to the bin. The file stays, so a mistake can be undone. */
    public function deletePhoto(Request $request, Project $project, int $id)
    {
        $photo = $project->photos()->findOrFail($id);
        abort_unless($photo->user_id === $request->user()->id || $request->user()->allowed('project.manage'), 403, 'Only the person who took this photo or a manager can delete it.');
        $photo->delete();
        Audit::log('photo.deleted', $photo->caption ?? 'Photo', $project->id);

        return ['ok' => true];
    }

    public function restorePhoto(Project $project, int $id)
    {
        $project->photos()->onlyTrashed()->findOrFail($id)->restore();

        return ['ok' => true];
    }

    public function issues(Project $project)
    {
        return $project->issues()->with(['user:id,name', 'assignee:id,name'])->orderByRaw("CASE status WHEN 'open' THEN 0 WHEN 'fixed' THEN 1 ELSE 2 END")->orderByDesc('id')->get();
    }

    private function snagRules(Request $request): array
    {
        return $request->user()->business->has('snags') ? ['location' => ['sometimes', 'nullable', 'string', 'max:120'], 'due_date' => ['sometimes', 'nullable', 'date'],
            'assignee_id' => ['sometimes', 'nullable', Rule::exists('users', 'id')->where('business_id', $request->user()->business_id)->whereNot('role', 'client')]] : [];
    }

    public function storeIssue(Request $request, Project $project)
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'], 'description' => ['nullable', 'string', 'max:2000'],
            'kind' => ['required', 'in:quality,safety,delay,design,snag,other'], 'severity' => ['required', 'in:low,medium,high'],
            'photo' => ['nullable', ...array_slice(FileStore::IMAGE, 1)],
        ] + $this->snagRules($request));
        unset($data['photo']);
        $path = $request->hasFile('photo') ? FileStore::put($request->file('photo'), $project, 'issues') : null;
        $issue = $project->issues()->create($data + ['photo_path' => $path, 'user_id' => $request->user()->id, 'status' => 'open']);
        if ($issue->severity === 'high') {
            Notify::team($project, 'task.manage', 'issues', "issue:{$issue->id}", Notify::hint('Serious issue reported'), Notify::hint('{0}, {1}', $issue->title, $project->name), "/projects/{$project->id}/issues", urgent: true);
        }

        $this->tellAssignee($issue, $project);

        return response()->json($issue->load(['user:id,name', 'assignee:id,name']), 201);
    }

    private function tellAssignee(Issue $issue, Project $project): void
    {
        if ($issue->assignee_id) {
            Notify::person($issue->assignee_id, $project, 'issues', "issue:{$issue->id}:for:{$issue->assignee_id}", Notify::hint('Something to fix'), Notify::hint('{0}, {1}', $issue->title, $project->name), "/projects/{$project->id}/issues");
        }
    }

    public function updateIssue(Request $request, Project $project, int $id)
    {
        $issue = $project->issues()->findOrFail($id);
        $data = $request->validate(['status' => ['sometimes', 'required', 'in:open,fixed,closed'], 'resolution' => ['required_if:status,fixed', 'nullable', 'string', 'max:2000']] + $this->snagRules($request));
        abort_if(($data['status'] ?? null) === 'closed' && ! $request->user()->allowed('task.verify'), 403, 'Only an engineer or manager can close an issue.');
        $issue->update($data);
        if ($issue->wasChanged('assignee_id')) {
            $this->tellAssignee($issue, $project);
        }

        return $issue->load(['user:id,name', 'assignee:id,name']);
    }
}
