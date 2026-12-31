<?php

namespace App\Http\Controllers;

use App\Models\ClientUpdate;
use App\Models\Contract;
use App\Models\Decision;
use App\Models\Project;
use App\Services\Audit;
use App\Services\Notify;
use Illuminate\Http\Request;

/**
 * Two halves: what the client sees (index, show, respond, ...) and what the team controls (manage, publish, ...).
 * The client half never reads live figures. It reads the snapshot taken when the team pressed Publish.
 */
class PortalController extends Controller
{
    private function clientProject(Request $request, int $id): Project
    {
        abort_unless($request->user()->isClient(), 403, 'This page is for clients.');

        return $request->user()->projects()->findOrFail($id);
    }

    public function index(Request $request)
    {
        abort_unless($request->user()->isClient(), 403, 'This page is for clients.');

        return $request->user()->projects()->get()->map(fn ($p) => $p->only('id', 'name', 'location', 'published_progress'));
    }

    public function show(Request $request, int $id)
    {
        $p = $this->clientProject($request, $id);
        $stages = collect($p->published_stages ?? []);
        $has = fn (string $f) => $request->user()->business->has($f);
        $bills = ! $has('money') ? collect() : $p->transactions()->counted()->where('type', 'income')->with('payments')->orderBy('date')->get();

        return $p->only('id', 'name', 'location', 'floors', 'published_progress', 'published_at') + [
            'start_date' => $p->start_date->toDateString(), 'due_date' => $p->due_date->toDateString(),
            'contractor' => $request->user()->business->name, 'manager' => $p->manager?->only('name', 'phone'),
            'stages' => $stages->values(), 'stage' => ($stages->first(fn ($s) => $s['progress'] < 100) ?? $stages->last())['name'] ?? null,
            'updates' => $p->clientUpdates()->with('user:id,name')->orderByDesc('id')->limit(30)->get(),
            'photos' => $p->photos()->where('shared', true)->orderByDesc('taken_on')->orderByDesc('id')->limit(100)->get(['id', 'caption', 'taken_on']),
            'documents' => ! $has('documents') ? [] : $p->documents()->where('shared', true)->where('status', 'approved')->orderByDesc('id')->get(['id', 'title', 'category', 'revision', 'original_name', 'created_at']),
            'decisions' => $p->decisions()->orderByRaw("CASE status WHEN 'pending' THEN 0 ELSE 1 END")->orderByDesc('id')->get(['id', 'kind', 'title', 'details', 'cost_impact', 'due_date', 'status', 'response', 'options', 'chosen', 'created_at']),
            // Only what was sent. Drafts, and how much has been measured, stay with the team.
            'quotes' => ! $has('quotes') ? [] : Contract::with(['items', 'bills', 'party'])->where('project_id', $p->id)->where('kind', 'client')->whereIn('status', ['sent', 'accepted', 'declined', 'closed'])->orderByDesc('id')->get()
                ->map(fn ($c) => collect(ContractController::present($c))->only('id', 'number', 'title', 'status', 'terms', 'gst_rate', 'valid_until', 'value', 'gst', 'total', 'answered_at')->all()
                    + ['items' => $c->items->map(fn ($i) => $i->only('id', 'section', 'description', 'unit', 'quantity', 'rate') + ['amount' => (int) round($i->quantity * $i->rate)])]),
            'messages' => $p->messages()->with('user:id,name,role')->orderBy('id')->limit(300)->get(),
            'payments' => [
                'billed' => (int) $bills->sum('amount'),
                'paid' => (int) $bills->sum(fn ($b) => $b->payments->whereNull('voided_at')->sum('amount')),
                'bills' => $bills->map(function ($b) {
                    $full = FinanceController::present($b);

                    return collect($full)->only('id', 'voucher_no', 'description', 'category', 'amount', 'date', 'due_date', 'paid', 'due', 'status')->all()
                        + ['receipts' => $b->payments->whereNull('voided_at')->map->only('voucher_no', 'amount', 'method', 'date')->values()];
                }),
            ],
        ];
    }

    public function respond(Request $request, int $id, int $decision)
    {
        $p = $this->clientProject($request, $id);
        $data = $request->validate(['approve' => ['required', 'boolean'], 'response' => ['nullable', 'string', 'max:1000'], 'chosen' => ['nullable', 'string', 'max:120']]);
        $d = $p->decisions()->where('kind', 'decision')->lockForUpdate()->findOrFail($decision);
        if ($d->options && $data['approve']) {
            $pick = collect($d->options)->firstWhere('name', $data['chosen'] ?? null);
            abort_unless($pick, 422, 'Choose one of the options.');
            $data['cost_impact'] = $pick['cost_impact'];
        } else {
            unset($data['chosen']);
        }

        return $this->settle($d, $data, $request);
    }

    /** The client's yes or no to a quotation. */
    public function answerQuote(Request $request, int $id, int $quote)
    {
        $p = $this->clientProject($request, $id);
        $yes = $request->validate(['approve' => ['required', 'boolean']])['approve'];
        $c = Contract::where('project_id', $p->id)->where('kind', 'client')->where('status', '!=', 'draft')->lockForUpdate()->findOrFail($quote);
        abort_if($c->status !== 'sent', 409, 'This has already been answered.');
        abort_if($yes && $c->valid_until?->lt(today()), 422, 'This quotation is too old. Ask your builder for a new one.');
        if ($yes) {
            ContractController::agree($c, $p, $request->user()->id);
        } else {
            $c->update(['status' => 'declined', 'answered_by' => $request->user()->id, 'answered_at' => now()]);
        }
        Audit::log("quote.{$c->status}", $c->number, $p->id, ['by' => 'client']);
        Notify::team($p, 'income.view', 'client', "quote:{$c->id}:{$c->status}", Notify::hint($yes ? 'Your client accepted the quotation' : 'Your client did not accept the quotation'), Notify::hint('{0}, {1}', $c->number, $p->name), "/projects/{$p->id}/quotes");

        return ['ok' => true];
    }

    public function requestChange(Request $request, int $id)
    {
        $p = $this->clientProject($request, $id);
        $data = $request->validate(['title' => ['required', 'string', 'max:160'], 'details' => ['nullable', 'string', 'max:2000']]);
        $d = $p->decisions()->create($data + ['kind' => 'change', 'created_by' => $request->user()->id]);
        Notify::team($p, 'portal.manage', 'client', "decision:{$d->id}", Notify::hint('Your client asked for a change'), Notify::hint('{0}', $p->name), "/projects/{$p->id}/client");

        return response()->json($d, 201);
    }

    public function message(Request $request, int $id)
    {
        return $this->say($request, $this->clientProject($request, $id));
    }

    // ---- Team side ----

    public function manage(Project $project)
    {
        return [
            'progress' => $project->progress(), 'published_progress' => $project->published_progress, 'published_at' => $project->published_at,
            'clients' => $project->members()->where('role', 'client')->get(['users.id', 'name', 'email', 'phone'])->map->only('id', 'name', 'email', 'phone'),
            'updates' => $project->clientUpdates()->with('user:id,name')->orderByDesc('id')->limit(30)->get(),
            'decisions' => $project->decisions()->with('responder:id,name')->orderByRaw("CASE status WHEN 'pending' THEN 0 ELSE 1 END")->orderByDesc('id')->get(),
            'messages' => $project->messages()->with('user:id,name,role')->orderBy('id')->limit(300)->get(),
        ];
    }

    public function publish(Request $request, Project $project)
    {
        $data = $request->validate(['body' => ['required', 'string', 'max:2000'], 'photo_ids' => ['sometimes', 'array'], 'photo_ids.*' => ['integer']]);
        $progress = $project->progress();
        $project->update([
            'published_progress' => $progress, 'published_at' => now(),
            'published_stages' => $project->stages->map(fn ($s) => ['name' => $s->name, 'progress' => $s->progress, 'weight' => $s->weight,
                'planned_start' => $s->planned_start->toDateString(), 'planned_end' => $s->planned_end->toDateString()])->all(),
        ]);
        if ($data['photo_ids'] ?? []) {
            $project->photos()->whereIn('id', $data['photo_ids'])->update(['shared' => true]);
        }
        $update = ClientUpdate::create(['project_id' => $project->id, 'user_id' => $request->user()->id, 'progress' => $progress, 'body' => $data['body']]);
        Audit::log('client.published', $project->name, $project->id, ['progress' => $progress]);
        Notify::clients($project, "update:{$update->id}", Notify::hint('There is news about your home'), Notify::hint('{0}', $project->name));

        return response()->json($update, 201);
    }

    public function ask(Request $request, Project $project)
    {
        $data = $request->validate(['title' => ['required', 'string', 'max:160'], 'details' => ['nullable', 'string', 'max:2000'], 'cost_impact' => ['sometimes', 'integer', 'between:-900000000000,900000000000'], 'due_date' => ['nullable', 'date'],
            'options' => ['sometimes', 'array', 'between:2,6'], 'options.*.name' => ['required', 'string', 'max:120', 'distinct'], 'options.*.cost_impact' => ['required', 'integer', 'between:-900000000000,900000000000']]);
        abort_if(isset($data['options']) && ! $request->user()->business->has('selections'), 422, 'This is not switched on for your company.');
        $d = $project->decisions()->create($data + ['kind' => 'decision', 'created_by' => $request->user()->id]);
        Notify::clients($project, "decision:{$d->id}", Notify::hint('Your builder needs your decision'), Notify::hint('{0}', $project->name));

        return response()->json($d, 201);
    }

    public function answerChange(Request $request, Project $project, int $decision)
    {
        $data = $request->validate(['approve' => ['required', 'boolean'], 'response' => ['nullable', 'string', 'max:1000'], 'cost_impact' => ['sometimes', 'integer', 'between:-900000000000,900000000000']]);
        $d = $project->decisions()->where('kind', 'change')->lockForUpdate()->findOrFail($decision);

        return $this->settle($d, $data, $request);
    }

    public function reply(Request $request, Project $project)
    {
        return $this->say($request, $project);
    }

    private function settle(Decision $d, array $data, Request $request): Decision
    {
        abort_if($d->status !== 'pending', 409, 'This has already been answered.');
        $d->update(['status' => $data['approve'] ? 'approved' : 'declined', 'response' => $data['response'] ?? null,
            'responded_by' => $request->user()->id, 'responded_at' => now()] + collect($data)->only('cost_impact', 'chosen')->all());
        Audit::log("client.{$d->status}", $d->title, $d->project_id, ['cost_impact' => $d->cost_impact]);
        $project = Project::findOrFail($d->project_id);
        if ($request->user()->isClient()) {
            Notify::team($project, 'portal.manage', 'client', "decision:{$d->id}:done", Notify::hint('Your client answered'), Notify::hint('{0}', $project->name), "/projects/{$project->id}/client");
        } else {
            Notify::clients($project, "decision:{$d->id}:done", Notify::hint('Your request has an answer'), Notify::hint('{0}', $project->name));
        }

        return $d;
    }

    private function say(Request $request, Project $project)
    {
        $data = $request->validate(['body' => ['required', 'string', 'max:2000']]);
        $message = $project->messages()->create($data + ['user_id' => $request->user()->id]);
        if ($request->user()->isClient()) {
            Notify::team($project, 'portal.manage', 'client', "message:{$message->id}", Notify::hint('New message from your client'), Notify::hint('{0}', $project->name), "/projects/{$project->id}/client");
        } else {
            Notify::clients($project, "message:{$message->id}", Notify::hint('New message from your builder'), Notify::hint('{0}', $project->name));
        }

        return response()->json($message->load('user:id,name,role'), 201);
    }
}
