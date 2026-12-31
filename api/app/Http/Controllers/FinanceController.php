<?php

namespace App\Http\Controllers;

use App\Models\MachineLog;
use App\Models\MaterialRequest;
use App\Models\Party;
use App\Models\Payment;
use App\Models\Project;
use App\Models\RaBill;
use App\Models\Transaction;
use App\Models\WorkerPayment;
use App\Services\Audit;
use App\Services\Billing;
use App\Services\FileStore;
use App\Services\Ledger;
use App\Services\Notify;
use App\Services\Stock;
use App\Services\Suggest;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class FinanceController extends Controller
{
    public const METHODS = 'in:cash,bank,upi,cheque,other';

    private const WITH = ['party:id,name', 'project:id,name', 'creator:id,name', 'approver:id,name', 'payments.creator:id,name'];

    /** Adds paid, due and a payment status that is calculated, never typed in. */
    public static function present(Transaction $t): array
    {
        $paid = (int) $t->payments->whereNull('voided_at')->sum('amount');
        $status = match (true) {
            $t->voided_at !== null => 'void',
            $t->approval !== 'approved' => $t->approval,
            $paid >= $t->amount => 'paid',
            $t->due_date?->lt(today()) => 'overdue',
            $paid > 0 => 'part_paid',
            default => 'unpaid',
        };

        return $t->toArray() + ['paid' => $paid, 'due' => $t->amount - $paid, 'status' => $status];
    }

    public function overview(Request $request)
    {
        $user = $request->user();
        $income = $user->allowed('income.view');
        $projects = Project::visibleTo($user)->with('stages')->get();
        $ledger = Ledger::forProjects($projects);
        $ids = $projects->pluck('id');

        // Money in and out, by the month it moved.
        $from = today()->startOfMonth()->subMonths(5);
        $moves = Payment::whereNull('payments.voided_at')->join('transactions', 'transactions.id', '=', 'payments.transaction_id')
            ->whereNull('transactions.voided_at')->whereIn('transactions.project_id', $ids)->whereDate('payments.date', '>=', $from)
            ->get(['payments.date', 'payments.amount', 'transactions.type as kind'])->map(fn ($p) => [$p->date->format('Y-m'), $p->kind, $p->amount])
            ->concat(WorkerPayment::whereNull('voided_at')->whereIn('project_id', $ids)->whereDate('date', '>=', $from)->get()->map(fn ($p) => [$p->date->format('Y-m'), 'expense', $p->amount]));
        $months = collect(range(0, 5))->map(function ($i) use ($from, $moves, $income) {
            $m = $from->copy()->addMonths($i);
            $row = ['month' => $m->format('Y-m'), 'out' => (int) $moves->where(0, $m->format('Y-m'))->where(1, 'expense')->sum(2)];

            return $income ? $row + ['in' => (int) $moves->where(0, $m->format('Y-m'))->where(1, 'income')->sum(2)] : $row;
        });

        return [
            'totals' => Ledger::redact(Ledger::total($ledger->values()), $income),
            'projects' => $projects->map(fn ($p) => ['id' => $p->id, 'name' => $p->name, 'progress' => $p->progress(), 'money' => Ledger::redact($ledger[$p->id], $income)]),
            'categories' => Ledger::categories($ids),
            'months' => $months,
        ];
    }

    public function project(Request $request, Project $project)
    {
        $user = $request->user();
        $full = $user->allowed('finance.view');
        $income = $user->allowed('income.view');
        $rows = $project->transactions()->with(self::WITH)
            ->when(! $income, fn ($q) => $q->where('type', 'expense'))
            // Site staff may submit bills without seeing the project's finances: they see only their own.
            ->when(! $full, fn ($q) => $q->where('created_by', $user->id))
            ->orderByDesc('date')->orderByDesc('id')->limit(500)->get();

        return [
            'totals' => $full ? Ledger::redact(Ledger::forProjects(collect([$project]))[$project->id], $income) : null,
            'categories' => $full ? Ledger::categories(collect([$project->id])) : [],
            'transactions' => $rows->map(fn ($t) => self::present($t)),
        ];
    }

    public function store(Request $request, Project $project)
    {
        $user = $request->user();
        $data = $request->validate([
            'type' => ['required', 'in:expense,income'], 'category' => ['required', 'string', 'max:40'], 'description' => ['nullable', 'string', 'max:200'],
            'amount' => ['required', 'integer', 'min:1', 'max:900000000000'], 'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'due_date' => ['nullable', 'date', 'after_or_equal:date'],
            'party_id' => ['nullable', Rule::exists('parties', 'id')->where('business_id', $user->business_id)],
            'bill' => FileStore::BILL,
            // "I already paid this" in the same step.
            'paid_amount' => ['nullable', 'integer', 'min:1', 'lte:amount'], 'method' => ['required_with:paid_amount', 'nullable', self::METHODS], 'reference' => ['nullable', 'string', 'max:80'],
            // Paid from the cash this person holds for the site.
            'cash_by' => ['nullable', 'prohibits:paid_amount', Rule::exists('users', 'id')->where('business_id', $user->business_id)->whereNot('role', 'client')],
        ]);
        if ($cash = (int) ($data['cash_by'] ?? 0)) {
            abort_unless($user->business->has('petty_cash') && $data['type'] === 'expense', 422, 'Site cash is not switched on for your company.');
            abort_unless($cash === $user->id || $user->allowed('finance.record'), 403, 'You can use only your own site cash.');
        }
        abort_if($data['type'] === 'income' && ! ($user->allowed('income.view') && $user->allowed('finance.record')), 403, 'Your role does not allow recording client money.');

        // Client bills are ours to raise. Costs wait for approval unless an approver enters them.
        $approved = $data['type'] === 'income' || $user->allowed('finance.approve');
        abort_if(isset($data['paid_amount']) && ! $approved, 422, 'This bill needs approval before a payment can be recorded.');

        $t = $project->transactions()->create(collect($data)->only('type', 'category', 'description', 'amount', 'date', 'due_date', 'party_id')->all() + [
            'voucher_no' => Voucher::next($user->business_id, $data['type'] === 'income' ? 'INV' : 'EXP'),
            'approval' => $approved ? 'approved' : 'pending', 'approved_by' => $approved ? $user->id : null, 'created_by' => $user->id, 'cash_by' => $cash ?: null,
            'bill_path' => $request->hasFile('bill') ? FileStore::put($request->file('bill'), $project, 'bills') : null,
        ]);
        Audit::log("{$t->type}.recorded", $t->voucher_no, $project->id, ['amount' => $t->amount]);

        if (! $approved) {
            Notify::team($project, 'finance.approve', 'approvals', "bill:{$t->id}", Notify::hint('A bill needs your approval'), Notify::hint('{0} sent it for {1}.', $user->name, $project->name), '/approvals');
        }

        if ($cash && $approved) {
            $this->recordPayment($t, $t->amount, 'cash', $data['date'], null, $user->id);
        }
        if (isset($data['paid_amount'])) {
            $this->recordPayment($t, $data['paid_amount'], $data['method'], $data['date'], $data['reference'] ?? null, $user->id);
        }

        return response()->json(self::present($t->load(self::WITH)), 201);
    }

    public function decide(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['approve' => ['required', 'boolean']]);
        $t = $project->transactions()->lockForUpdate()->findOrFail($id);
        abort_if($t->approval !== 'pending' || $t->voided_at, 409, 'Someone has already decided this one.');
        if ($t->ra_bill_id) {
            Billing::decide(RaBill::findOrFail($t->ra_bill_id), $data['approve'], $request->user()->id);
            $t->refresh();
        } else {
            $t->update(['approval' => $data['approve'] ? 'approved' : 'rejected', 'approved_by' => $request->user()->id]);
        }
        if ($t->cash_by && $data['approve']) {
            // The money left the site cash on the day of the bill. This only writes it in the books.
            $this->recordPayment($t, $t->amount, 'cash', $t->date->toDateString(), null, $request->user()->id);
        }
        Audit::log('expense.'.$t->approval, $t->voucher_no, $project->id, ['amount' => $t->amount]);
        Notify::person($t->created_by, $project, 'answers', "bill:{$t->id}:{$t->approval}", Notify::hint($data['approve'] ? 'Your bill was approved' : 'Your bill was not approved'),
            Notify::hint('{0}, {1}', $t->voucher_no, $project->name), "/projects/{$project->id}/money");

        return self::present($t->load(self::WITH));
    }

    public function pay(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:1'], 'method' => ['required', self::METHODS], 'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'reference' => ['nullable', 'string', 'max:80']]);
        // The lock stops two people paying the same bill twice at the same moment.
        $t = $project->transactions()->lockForUpdate()->findOrFail($id);
        abort_if($t->type === 'income' && ! $request->user()->allowed('income.view'), 404);
        abort_if($t->voided_at || $t->approval !== 'approved', 422, 'Only an approved bill can be paid.');
        $due = $t->amount - (int) $t->payments()->whereNull('voided_at')->sum('amount');
        abort_if($data['amount'] > $due, 422, 'That is more than the amount due.');
        $this->recordPayment($t, $data['amount'], $data['method'], $data['date'], $data['reference'] ?? null, $request->user()->id);

        return self::present($t->load(self::WITH));
    }

    private function recordPayment(Transaction $t, int $amount, string $method, string $date, ?string $reference, int $userId): void
    {
        $p = $t->payments()->create([
            'voucher_no' => Voucher::next($t->business_id, $t->type === 'income' ? 'REC' : 'PAY'),
            'amount' => $amount, 'method' => $method, 'date' => $date, 'reference' => $reference, 'created_by' => $userId,
        ]);
        Audit::log('payment.recorded', $p->voucher_no, $t->project_id, ['amount' => $amount, 'for' => $t->voucher_no]);
    }

    /** Money rows are never deleted. A void keeps the number, the row and the reason. */
    public function void(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);
        $t = $project->transactions()->lockForUpdate()->findOrFail($id);
        $user = $request->user();
        abort_if($t->type === 'income' && ! $user->allowed('income.view'), 404);
        abort_unless($user->allowed('finance.approve') || ($t->created_by === $user->id && $t->approval === 'pending'), 403, 'Ask an approver to void this entry.');
        abort_if($t->voided_at, 409, 'This entry is already void.');
        abort_if($t->ra_bill_id, 422, 'This is part of an RA bill. Void the RA bill instead.');
        if ($t->cash_by) {
            $t->payments()->whereNull('voided_at')->update(['voided_at' => now(), 'void_reason' => $data['reason']]);
        }
        abort_if($t->payments()->whereNull('voided_at')->exists(), 422, 'Void its payments first.');
        $t->update(['voided_at' => now(), 'void_reason' => $data['reason']]);
        MachineLog::where('transaction_id', $t->id)->update(['transaction_id' => null]); // those hours can be billed again
        Audit::log("{$t->type}.voided", $t->voucher_no, $project->id, ['amount' => $t->amount, 'reason' => $data['reason']]);

        return self::present($t->load(self::WITH));
    }

    public function voidPayment(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);
        $p = Payment::whereHas('transaction', fn ($q) => $q->where('project_id', $project->id))->lockForUpdate()->findOrFail($id);
        abort_if($p->transaction->type === 'income' && ! $request->user()->allowed('income.view'), 404);
        abort_unless($request->user()->allowed('finance.approve') || $p->created_by === $request->user()->id, 403, 'Ask an approver to void this payment.');
        abort_if($p->voided_at, 409, 'This payment is already void.');
        abort_if($p->transaction->cash_by, 422, 'This was paid from site cash. Void the bill instead.');
        $p->update(['voided_at' => now(), 'void_reason' => $data['reason']]);
        Audit::log('payment.voided', $p->voucher_no, $project->id, ['amount' => $p->amount, 'reason' => $data['reason']]);

        return self::present($p->transaction->load(self::WITH));
    }

    public function approvals(Request $request)
    {
        $user = $request->user();
        $projects = Project::visibleTo($user)->with('stages')->get();
        $ids = $projects->pluck('id');
        $bills = $user->allowed('finance.approve')
            ? Transaction::with([...self::WITH, 'raBill:id,gross,gst,retention,tds', 'cashBy:id,name'])->whole()->whereIn('project_id', $ids)->where('approval', 'pending')->whereNull('voided_at')->orderBy('date')->get() : collect();
        $materials = $user->allowed('material.approve')
            ? MaterialRequest::with(['material', 'project:id,name', 'requester:id,name'])->whereIn('project_id', $ids)->where('status', 'requested')->orderBy('needed_by')->get() : collect();
        $ledger = $bills->isEmpty() ? [] : Ledger::forProjects($projects);
        $stock = $materials->isEmpty() ? collect() : Stock::balances($projects->where('status', '!=', 'completed')->pluck('id'));

        return [
            'bills' => $bills->map(fn ($t) => self::present($t) + ['checks' => $t->type === 'expense' && $user->allowed('finance.view') ? Suggest::billChecks($t, $ids, $ledger[$t->project_id]) : []]),
            'materials' => $materials->map(fn ($r) => $r->toArray() + ['checks' => Suggest::requestChecks($r, $stock, $projects->pluck('name', 'id'))]),
        ];
    }

    public function parties(Request $request)
    {
        $user = $request->user();
        $parties = Party::orderBy('name')->when(! $user->allowed('income.view'), fn ($q) => $q->where('type', '!=', 'client'))->get();
        if (! $user->allowed('finance.view')) {
            return $parties->map->only('id', 'name', 'type');
        }
        $balances = Ledger::partyBalances($parties);

        return $parties->map(fn ($p) => $p->toArray() + $balances[$p->id]);
    }

    public function storeParty(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'], 'type' => ['required', 'in:supplier,contractor,client,other'], 'phone' => ['nullable', 'string', 'max:20'],
            'gstin' => ['nullable', 'string', 'regex:/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i'], 'opening_balance' => ['sometimes', 'integer', 'between:-900000000000,900000000000'],
        ]);
        if (! $request->user()->allowed('finance.record')) {
            unset($data['opening_balance']);
        }

        return response()->json(Party::create($data), 201);
    }

    /** A statement: every bill and payment with this party across all projects the user can see. */
    public function party(Request $request, int $id)
    {
        $user = $request->user();
        $party = Party::when(! $user->allowed('income.view'), fn ($q) => $q->where('type', '!=', 'client'))->findOrFail($id);
        $rows = Transaction::with(self::WITH)->where('party_id', $id)->whereIn('project_id', Project::visibleTo($user)->pluck('id'))
            ->when(! $user->allowed('income.view'), fn ($q) => $q->where('type', 'expense'))->orderByDesc('date')->orderByDesc('id')->get();

        return $party->toArray() + Ledger::partyBalances(collect([$party]))[$id] + ['transactions' => $rows->map(fn ($t) => self::present($t))];
    }
}
