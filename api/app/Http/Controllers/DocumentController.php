<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Services\Audit;
use App\Services\FileStore;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class DocumentController extends Controller
{
    public function index(Project $project)
    {
        return $project->documents()->with(['user:id,name', 'approver:id,name'])->orderBy('title')->orderByDesc('revision')->get()
            ->groupBy('series')->map(fn ($g) => ['series' => $g[0]->series, 'title' => $g[0]->title, 'category' => $g[0]->category, 'revisions' => $g->values()])->values();
    }

    /** A new file for an existing drawing becomes the next revision. Older ones are always kept. */
    public function store(Request $request, Project $project)
    {
        $data = $request->validate([
            'file' => FileStore::DOCUMENT, 'series' => ['nullable', 'uuid'], 'title' => ['required_without:series', 'nullable', 'string', 'max:160'],
            'category' => ['required_without:series', 'nullable', 'in:architectural,structural,electrical,plumbing,contract,permit,invoice,inspection,certificate,other'],
        ]);
        $last = isset($data['series']) ? $project->documents()->where('series', $data['series'])->lockForUpdate()->orderByDesc('revision')->firstOrFail() : null;
        $file = $request->file('file');
        $doc = $project->documents()->create([
            'series' => $last->series ?? (string) Str::uuid(), 'revision' => ($last->revision ?? 0) + 1,
            'title' => $last->title ?? $data['title'], 'category' => $last->category ?? $data['category'],
            'path' => FileStore::put($file, $project, 'documents'), 'original_name' => mb_substr($file->getClientOriginalName(), 0, 190),
            'status' => 'draft', 'shared' => false, 'user_id' => $request->user()->id,
        ]);
        Audit::log('document.uploaded', "{$doc->title} R{$doc->revision}", $project->id);

        return response()->json($doc, 201);
    }

    public function update(Request $request, Project $project, int $id)
    {
        $doc = $project->documents()->findOrFail($id);
        $data = $request->validate(['approve' => ['sometimes', 'accepted'], 'shared' => ['sometimes', 'boolean']]);
        if (isset($data['approve'])) {
            abort_unless($request->user()->allowed('task.verify'), 403, 'Only an engineer or manager can approve a drawing.');
            $doc->update(['status' => 'approved', 'approved_by' => $request->user()->id]);
            Audit::log('document.approved', "{$doc->title} R{$doc->revision}", $project->id);
        }
        if (isset($data['shared'])) {
            abort_unless($request->user()->allowed('portal.manage'), 403, 'Your role does not allow sharing with the client.');
            abort_if($data['shared'] && $doc->status !== 'approved', 422, 'Approve this revision before sharing it with the client.');
            $doc->update(['shared' => $data['shared']]);
            Audit::log($data['shared'] ? 'document.shared' : 'document.unshared', "{$doc->title} R{$doc->revision}", $project->id);
        }

        return $doc;
    }
}
