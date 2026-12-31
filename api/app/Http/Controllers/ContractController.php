<?php

namespace App\Http\Controllers;

use App\Models\Contract;
use App\Models\Project;
use App\Models\RaBill;
use App\Models\User;
use App\Services\Audit;
use App\Services\Billing;
use App\Services\Notify;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Quotations to clients and work orders to subcontractors: the same paper, looked at from two sides. */
class ContractController extends Controller
{
    private const RATE = ['sometimes', 'numeric', 'between:0,100'];

    /** Quotations are client money. Work orders are costs. Each side needs its own feature and its own access. */
    private static function may(User $user, string $kind, bool $write = false): bool
    {
        return $user->business->has($kind === 'client' ? 'quotes' : 'subcontracts') && $user->allowed($kind === 'client' ? 'income.view' : 'finance.view') && (! $write || $user->allowed('finance.record'));
    }

    private function find(Request $request, Project $project, int $id, bool $write): Contract
    {
        $c = Contract::where('project_id', $project->id)->when($write, fn ($q) => $q->lockForUpdate())->findOrFail($id);
        abort_unless(self::may($request->user(), $c->kind), 404);
        abort_unless(! $write || self::may($request->user(), $c->kind, true), 403, 'Your role does not allow this.');

        return $c;
    }

    /** @return array the contract with every total worked out, so no screen has to */
    public static function present(Contract $c, bool $full = false): array
    {
        $s = Billing::split(Billing::value($c), $c);
        $live = $c->bills->whereIn('status', ['pending', 'approved']);
        $row = $c->only('id', 'project_id', 'kind', 'number', 'title', 'status', 'terms', 'gst_rate', 'retention_rate', 'tds_rate', 'created_at') + [
            'valid_until' => $c->valid_until?->toDateString(), 'retention_until' => $c->retention_until?->toDateString(), 'answered_at' => $c->answered_at?->toDateString(),
            'party' => $c->party?->only('id', 'name', 'phone', 'gstin'), 'value' => $s['gross'], 'gst' => $s['gst'], 'total' => $s['gross'] + $s['gst'],
            'billed' => (int) $live->sum(fn ($b) => $b->gross + $b->gst), 'retained' => (int) $live->sum('retention'), 'bills_count' => $live->count()];
        if (! $full) {
            return $row;
        }
        $done = Billing::measured($c);

        return $row + ['items' => $c->items->map(fn ($i) => $i->only('id', 'section', 'description', 'unit', 'quantity', 'rate') + ['amount' => (int) round($i->quantity * $i->rate), 'measured' => $done[$i->id] ?? 0]),
            'bills' => $c->bills->load(['items', 'creator:id,name'])->map(fn ($b) => $b->only('id', 'number', 'note', 'status', 'gross', 'gst', 'retention', 'tds', 'void_reason') + ['date' => $b->date->toDateString(), 'due_date' => $b->due_date?->toDateString(),
                'net' => $b->gross + $b->gst - $b->retention - $b->tds, 'creator' => $b->creator?->name, 'items' => $b->items->map->only('contract_item_id', 'quantity')])];
    }

    public function index(Request $request, Project $project)
    {
        $kinds = array_values(array_filter(['client', 'sub'], fn ($k) => self::may($request->user(), $k)));
        abort_unless($kinds, 403, 'Your role does not allow this.');

        return Contract::with(['items', 'bills', 'party'])->where('project_id', $project->id)->whereIn('kind', $kinds)->orderByDesc('id')->get()->map(fn ($c) => self::present($c));
    }

    public function show(Request $request, Project $project, int $id)
    {
        return self::present($this->find($request, $project, $id, false), true);
    }

    private function rules(Request $request): array
    {
        return [
            'title' => ['required', 'string', 'max:160'], 'party_id' => ['nullable', Rule::exists('parties', 'id')->where('business_id', $request->user()->business_id)], 'terms' => ['nullable', 'string', 'max:4000'],
            'gst_rate' => self::RATE, 'retention_rate' => self::RATE, 'tds_rate' => self::RATE, 'valid_until' => ['nullable', 'date'], 'retention_until' => ['nullable', 'date'],
        ] + $this->itemRules();
    }

    private function itemRules(): array
    {
        return ['items' => ['required', 'array', 'between:1,300'], 'items.*.section' => ['nullable', 'string', 'max:80'], 'items.*.description' => ['required', 'string', 'max:500'], 'items.*.unit' => ['required', 'string', 'max:20'],
            'items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:9999999'], 'items.*.rate' => ['required', 'integer', 'min:0', 'max:100000000000']];
    }

    private function put(Contract $c, array $items, int $from = 0): void
    {
        foreach (array_values($items) as $i => $item) {
            $c->items()->create(['section' => $item['section'] ?? null, 'position' => $from + $i] + collect($item)->only('description', 'unit', 'quantity', 'rate')->all());
        }
        $c->load('items');
        abort_if(Billing::value($c) > 90_000_000_000_000 || Billing::value($c) < 1, 422, 'Check the quantities and rates.');
        abort_if($c->retention_rate + $c->tds_rate >= 100, 422, 'Check the percentages.');
    }

    public function store(Request $request, Project $project)
    {
        $kind = $request->validate(['kind' => ['required', 'in:client,sub']])['kind'];
        abort_unless(self::may($request->user(), $kind, true), 403, 'Your role does not allow this.');
        $data = $request->validate($this->rules($request));
        abort_if($kind === 'sub' && empty($data['party_id']), 422, 'Choose the contractor.');
        $c = Contract::create(collect($data)->except('items')->all() + ['project_id' => $project->id, 'kind' => $kind, 'number' => Voucher::next($project->business_id, $kind === 'client' ? 'QT' : 'WO'), 'status' => 'draft', 'created_by' => $request->user()->id]);
        $this->put($c->refresh(), $data['items']);
        Audit::log($kind === 'client' ? 'quote.made' : 'work_order.made', $c->number, $project->id);

        return response()->json(self::present($c, true), 201);
    }

    /** Only a draft can be rewritten. After that, both sides have seen it. */
    public function update(Request $request, Project $project, int $id)
    {
        $c = $this->find($request, $project, $id, true);
        abort_if($c->status !== 'draft', 422, 'Only a draft can be changed.');
        $data = $request->validate($this->rules($request));
        abort_if($c->kind === 'sub' && empty($data['party_id']), 422, 'Choose the contractor.');
        $c->update(collect($data)->except('items')->all());
        $c->items()->delete();
        $this->put($c, $data['items']);

        return self::present($c, true);
    }

    private const MOVES = [
        'client' => ['draft' => ['sent', 'cancelled'], 'sent' => ['draft', 'accepted', 'declined', 'cancelled'], 'declined' => ['draft', 'cancelled'], 'accepted' => ['closed'], 'closed' => ['accepted']],
        'sub' => ['draft' => ['accepted', 'cancelled'], 'accepted' => ['closed'], 'closed' => ['accepted']],
    ];

    public function status(Request $request, Project $project, int $id)
    {
        $to = $request->validate(['to' => ['required', 'string']])['to'];
        $c = $this->find($request, $project, $id, true);
        abort_unless(in_array($to, self::MOVES[$c->kind][$c->status] ?? [], true), 409, 'This has changed meanwhile. Open it again.');
        abort_if($c->kind === 'sub' && $to === 'accepted' && ! $request->user()->allowed('finance.approve'), 403, 'Ask an approver to confirm this work order.');
        if ($to === 'accepted' && $c->kind === 'client' && $c->status === 'sent') {
            self::agree($c, $project, $request->user()->id);
        } else {
            $c->update(['status' => $to]);
        }
        if ($to === 'sent' && $request->user()->business->has('portal')) {
            Notify::clients($project, "quote:{$c->id}", Notify::hint('Your builder sent a quotation'), Notify::hint('{0}', $project->name));
        }
        Audit::log(($c->kind === 'client' ? 'quote.' : 'work_order.').$to, $c->number, $project->id);

        return self::present($c->load('items', 'bills', 'party'), true);
    }

    /** The client said yes, in the app or on paper. */
    public static function agree(Contract $c, Project $project, int $userId): void
    {
        $c->update(['status' => 'accepted', 'answered_by' => $userId, 'answered_at' => now()]);
        // The contract value follows the accepted quotations, as long as nobody has typed a different one.
        $total = fn (Contract $x) => ($s = Billing::split(Billing::value($x), $x))['gross'] + $s['gst'];
        $before = (int) Contract::with('items')->where('project_id', $project->id)->where('kind', 'client')->whereIn('status', ['accepted', 'closed'])->whereKeyNot($c->id)->get()->sum($total);
        if ((int) $project->contract_amount === $before) {
            $project->update(['contract_amount' => $before + $total($c)]);
            Audit::log('project.contract_set', $c->number, $project->id, ['contract_amount' => $project->contract_amount]);
        }
    }

    /** Extra work on a running work order. A client's extra work needs a new quotation that they accept. */
    public function extra(Request $request, Project $project, int $id)
    {
        $c = $this->find($request, $project, $id, true);
        abort_if($c->kind !== 'sub' || $c->status !== 'accepted', 422, 'Extra items can be added only to a running work order.');
        abort_unless($request->user()->allowed('finance.approve'), 403, 'Ask an approver to add extra work.');
        $data = $request->validate($this->itemRules());
        $before = Billing::value($c);
        $this->put($c, $data['items'], (int) $c->items()->max('position') + 1);
        Audit::log('work_order.extra', $c->number, $project->id, ['before' => $before, 'after' => Billing::value($c)]);

        return self::present($c, true);
    }

    public function bill(Request $request, Project $project, int $id)
    {
        $c = $this->find($request, $project, $id, true);
        abort_if($c->status !== 'accepted', 422, $c->kind === 'client' ? 'The client has to accept the quotation first.' : 'The work order has to be confirmed first.');
        $data = $request->validate(['date' => ['required', 'date', 'before_or_equal:tomorrow'], 'due_date' => ['nullable', 'date', 'after_or_equal:date'], 'note' => ['nullable', 'string', 'max:200'],
            'items' => ['required', 'array', 'min:1'], 'items.*.id' => ['required', 'integer', 'distinct', Rule::exists('contract_items', 'id')->where('contract_id', $c->id)], 'items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:9999999']]);
        $user = $request->user();
        $bill = Billing::raise($c, collect($data['items'])->mapWithKeys(fn ($i) => [$i['id'] => round((float) $i['quantity'], 3)])->all(), $data, $user->id, $c->kind === 'client' || $user->allowed('finance.approve'));
        if ($bill->status === 'pending') {
            Notify::team($project, 'finance.approve', 'approvals', "ra:{$bill->id}", Notify::hint('A bill needs your approval'), Notify::hint('{0} sent it for {1}.', $user->name, $project->name), '/approvals');
        }

        return response()->json(self::present($c->load('items', 'bills', 'party'), true), 201);
    }

    public function voidBill(Request $request, Project $project, int $id, int $bill)
    {
        $reason = $request->validate(['reason' => ['required', 'string', 'max:200']])['reason'];
        $c = $this->find($request, $project, $id, true);
        $b = RaBill::where('contract_id', $c->id)->lockForUpdate()->findOrFail($bill);
        abort_unless($request->user()->allowed('finance.approve') || ($b->created_by === $request->user()->id && $b->status === 'pending'), 403, 'Ask an approver to void this entry.');
        abort_unless(in_array($b->status, ['pending', 'approved']), 409, 'This entry is already void.');
        Billing::void($b, $reason);

        return self::present($c->load('items', 'bills', 'party'), true);
    }
}
