<?php

namespace App\Services;

use App\Models\Attendance;
use App\Models\Contract;
use App\Models\MaterialRequest;
use App\Models\Payment;
use App\Models\Transaction;
use App\Models\WorkerPayment;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The one place totals are calculated. Dashboard, project, party and report screens all read from here,
 * which is why they cannot disagree.
 *
 * recorded  approved bills + wages earned. A cost, whether or not it has been paid.
 * paid      money that has actually left.
 * payable   recorded - paid.
 * committed ordered from suppliers or agreed with subcontractors, until the bill is approved. Not a cost yet, but no longer free to spend.
 * pending   all bills waiting for approval. Not a cost yet. Bills for delivered orders are also inside committed.
 */
class Ledger
{
    /** @return Collection<int, array> keyed by project id */
    public static function forProjects(Collection $projects): Collection
    {
        $ids = $projects->pluck('id');
        $bills = Transaction::whereIn('project_id', $ids)->whereNull('voided_at')->where('approval', '!=', 'rejected')
            ->selectRaw('project_id, type, approval, SUM(amount) total')->groupBy('project_id', 'type', 'approval')->get();
        $payments = Payment::whereNull('payments.voided_at')
            ->join('transactions', 'transactions.id', '=', 'payments.transaction_id')
            ->whereNull('transactions.voided_at')->whereIn('transactions.project_id', $ids)
            ->selectRaw('transactions.project_id pid, transactions.type type, SUM(payments.amount) total')
            ->groupBy('transactions.project_id', 'transactions.type')->get();
        $wages = Attendance::whereIn('project_id', $ids)->selectRaw('project_id, SUM(earned) total')->groupBy('project_id')->pluck('total', 'project_id');
        $wagePaid = WorkerPayment::whereIn('project_id', $ids)->whereNull('voided_at')->selectRaw('project_id, SUM(amount) total')->groupBy('project_id')->pluck('total', 'project_id');
        $orders = MaterialRequest::whereIn('project_id', $ids)->where('status', 'ordered')->get(['project_id', 'quantity', 'received', 'rate'])->groupBy('project_id');

        // Delivered, but the bill is not approved yet. Without this the budget would look freer the moment goods arrive.
        $arrived = Transaction::whereIn('project_id', $ids)->whereNull('voided_at')->where('approval', 'pending')->whereNotNull('material_request_id')
            ->selectRaw('project_id, SUM(amount) total')->groupBy('project_id')->pluck('total', 'project_id');

        // Agreed with subcontractors, GST included, less what their approved RA bills already put in the cost.
        $agreed = Contract::with('items')->whereIn('project_id', $ids)->where('kind', 'sub')->where('status', 'accepted')->get()->map(function ($c) {
            $s = Billing::split(Billing::value($c), $c);

            return ['project_id' => $c->project_id, 'left' => max(0, $s['gross'] + $s['gst'] - (int) $c->bills()->where('status', 'approved')->sum(DB::raw('gross + gst')))];
        })->groupBy('project_id')->map->sum('left');

        return $projects->mapWithKeys(function ($p) use ($bills, $payments, $wages, $wagePaid, $orders, $arrived, $agreed) {
            $bill = fn ($type, $approval) => (int) $bills->where('project_id', $p->id)->where('type', $type)->where('approval', $approval)->sum('total');
            $pay = fn ($type) => (int) $payments->where('pid', $p->id)->where('type', $type)->sum('total');

            $labour = (int) ($wages[$p->id] ?? 0);
            $recorded = $bill('expense', 'approved') + $labour;
            $paid = $pay('expense') + (int) ($wagePaid[$p->id] ?? 0);
            $billed = $bill('income', 'approved');
            $received = $pay('income');
            $committed = (int) ($orders[$p->id] ?? collect())->sum(fn ($o) => (int) round(max(0, $o->quantity - $o->received) * $o->rate)) + (int) ($arrived[$p->id] ?? 0) + (int) ($agreed[$p->id] ?? 0);

            return [$p->id => [
                'contract' => $p->contract_amount, 'budget' => $p->budget,
                'recorded' => $recorded, 'labour' => $labour, 'pending' => $bill('expense', 'pending'),
                'committed' => $committed, 'remaining' => $p->budget - $recorded - $committed,
                'paid' => $paid, 'payable' => $recorded - $paid,
                'billed' => $billed, 'received' => $received, 'receivable' => $billed - $received,
                'margin_so_far' => $billed - $recorded,
            ]];
        });
    }

    public static function total(Collection $rows): array
    {
        $keys = ['contract', 'budget', 'recorded', 'labour', 'pending', 'committed', 'remaining', 'paid', 'payable', 'billed', 'received', 'receivable', 'margin_so_far'];

        return collect($keys)->mapWithKeys(fn ($k) => [$k => (int) $rows->sum($k)])->all();
    }

    /** Income figures are a separate permission: strip them for people who may not see client money. */
    public static function redact(array $row, bool $canSeeIncome): array
    {
        return $canSeeIncome ? $row : array_diff_key($row, array_flip(['contract', 'billed', 'received', 'receivable', 'margin_so_far']));
    }

    /** Cost by category, wages included, largest first. */
    public static function categories(Collection $projectIds): Collection
    {
        $rows = Transaction::counted()->where('type', 'expense')->whereIn('project_id', $projectIds)
            ->selectRaw('category, SUM(amount) total')->groupBy('category')->pluck('total', 'category')->map(fn ($v) => (int) $v);
        $wages = (int) Attendance::whereIn('project_id', $projectIds)->sum('earned');
        if ($wages) {
            $rows['Site wages'] = $wages;
        }

        return $rows->sortDesc()->map(fn ($v, $k) => ['category' => $k, 'amount' => $v])->values();
    }

    /** Balances per party. positive = we owe them, negative = they owe us. */
    public static function partyBalances(Collection $parties): Collection
    {
        $ids = $parties->pluck('id');
        $bills = Transaction::counted()->whereIn('party_id', $ids)->selectRaw('party_id, type, SUM(amount) total')->groupBy('party_id', 'type')->get();
        $paid = Payment::whereNull('payments.voided_at')->join('transactions', 'transactions.id', '=', 'payments.transaction_id')
            ->whereNull('transactions.voided_at')->whereIn('transactions.party_id', $ids)
            ->selectRaw('transactions.party_id pid, transactions.type type, SUM(payments.amount) total')->groupBy('transactions.party_id', 'transactions.type')->get();

        return $parties->mapWithKeys(function ($p) use ($bills, $paid) {
            $b = fn ($t) => (int) $bills->where('party_id', $p->id)->where('type', $t)->sum('total');
            $d = fn ($t) => (int) $paid->where('pid', $p->id)->where('type', $t)->sum('total');

            return [$p->id => [
                'billed' => $b('expense') + $b('income'), 'settled' => $d('expense') + $d('income'),
                'balance' => $p->opening_balance + ($b('expense') - $d('expense')) - ($b('income') - $d('income')),
            ]];
        });
    }
}
