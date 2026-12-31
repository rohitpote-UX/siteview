<?php

namespace App\Services;

use App\Models\Contract;
use App\Models\Payment;
use App\Models\RaBill;
use App\Models\RaBillItem;
use App\Models\Transaction;

/**
 * Running account (RA) bills, to a client or from a subcontractor. One rule for both.
 *
 * A bill puts up to three entries in the books: what is payable now, the retention kept back, and the TDS.
 * Together they are the work plus its GST, so the project's cost or income is complete on the day of the bill,
 * and each part can be paid on its own date. They are approved and voided together, never one by one.
 */
class Billing
{
    /** Parts of an RA bill that nobody approves separately. */
    public const PARTS = ['Retention', 'TDS'];

    /** The value of items in paise, and what is added and held back. Percentages are of the work, before GST. */
    public static function split(int $gross, Contract $c): array
    {
        $of = fn (float $rate) => (int) round($gross * $rate / 100);
        $gst = $of($c->gst_rate);
        $retention = $of($c->retention_rate);
        $tds = $of($c->tds_rate);

        return compact('gross', 'gst', 'retention', 'tds') + ['net' => $gross + $gst - $retention - $tds];
    }

    public static function value(Contract $c): int
    {
        return (int) $c->items->sum(fn ($i) => (int) round($i->quantity * $i->rate));
    }

    /** Quantity already billed, by item. Declined and void bills give their quantity back. */
    public static function measured(Contract $c): array
    {
        return RaBillItem::whereIn('ra_bill_id', RaBill::where('contract_id', $c->id)->whereIn('status', ['pending', 'approved'])->select('id'))
            ->selectRaw('contract_item_id, SUM(quantity) q')->groupBy('contract_item_id')->pluck('q', 'contract_item_id')->map(fn ($q) => round((float) $q, 3))->all();
    }

    /** @param array<int, float> $quantities item id => measured now. The caller holds a lock on the contract. */
    public static function raise(Contract $c, array $quantities, array $data, int $userId, bool $approved): RaBill
    {
        $done = self::measured($c);
        $gross = 0;
        foreach ($c->items->whereIn('id', array_keys($quantities)) as $item) {
            $left = round($item->quantity - ($done[$item->id] ?? 0), 3);
            abort_if($quantities[$item->id] > $left, 422, "Only {$left} {$item->unit} left for \"{$item->description}\".");
            $gross += (int) round($quantities[$item->id] * $item->rate);
        }
        $s = self::split($gross, $c);
        abort_if($s['net'] < 1, 422, 'This bill comes to nothing.');
        $bill = RaBill::create(['project_id' => $c->project_id, 'contract_id' => $c->id, 'number' => (int) $c->bills()->max('number') + 1, 'date' => $data['date'], 'due_date' => $data['due_date'] ?? null,
            'note' => $data['note'] ?? null, 'status' => $approved ? 'approved' : 'pending', 'created_by' => $userId, 'approved_by' => $approved ? $userId : null] + collect($s)->except('net')->all());
        foreach ($quantities as $item => $q) {
            $bill->items()->create(['contract_item_id' => $item, 'quantity' => $q]);
        }
        $ours = $c->kind === 'client';
        $base = ['project_id' => $c->project_id, 'type' => $ours ? 'income' : 'expense', 'date' => $data['date'], 'ra_bill_id' => $bill->id, 'created_by' => $userId,
            'approval' => $bill->status, 'approved_by' => $bill->approved_by];
        $title = mb_substr("RA {$bill->number}, {$c->number}, {$c->title}", 0, 180);
        Transaction::create($base + ['voucher_no' => Voucher::next($c->business_id, $ours ? 'INV' : 'EXP'), 'category' => $ours ? 'Milestone' : 'Contractor', 'description' => $title, 'amount' => $s['net'], 'party_id' => $c->party_id, 'due_date' => $data['due_date'] ?? null]);
        if ($s['retention']) {
            Transaction::create($base + ['voucher_no' => Voucher::next($c->business_id, 'RET'), 'category' => 'Retention', 'description' => $title, 'amount' => $s['retention'], 'party_id' => $c->party_id, 'due_date' => $c->retention_until?->toDateString()]);
        }
        if ($s['tds']) {
            // Paid to the government, not to the contractor. So it is not in the contractor's balance.
            Transaction::create($base + ['voucher_no' => Voucher::next($c->business_id, 'TDS'), 'category' => 'TDS', 'description' => $title, 'amount' => $s['tds'], 'party_id' => $ours ? $c->party_id : null]);
        }
        Audit::log('ra_bill.raised', "RA {$bill->number}, {$c->number}", $c->project_id, $s);

        return $bill;
    }

    /** One decision for every part. */
    public static function decide(RaBill $bill, bool $approve, int $userId): void
    {
        $status = $approve ? 'approved' : 'rejected';
        $bill->update(['status' => $status, 'approved_by' => $userId]);
        $bill->transactions()->update(['approval' => $status, 'approved_by' => $userId]);
    }

    public static function void(RaBill $bill, string $reason): void
    {
        abort_if(Payment::whereIn('transaction_id', $bill->transactions()->select('id'))->whereNull('voided_at')->exists(), 422, 'Void its payments first.');
        $bill->update(['status' => 'void', 'void_reason' => $reason]);
        $bill->transactions()->update(['voided_at' => now(), 'void_reason' => $reason]);
        Audit::log('ra_bill.voided', "RA {$bill->number}, {$bill->contract->number}", $bill->project_id, ['reason' => $reason]);
    }
}
