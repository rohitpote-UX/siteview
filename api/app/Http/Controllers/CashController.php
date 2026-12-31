<?php

namespace App\Http\Controllers;

use App\Models\CashMove;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Audit;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Cash handed to people on site. Balance = given - returned - bills they paid from it. Never typed in. */
class CashController extends Controller
{
    /** @return array<int, array{given: int, spent: int, balance: int}> by person */
    public static function balances(int $businessId, ?int $only = null): array
    {
        $moves = CashMove::where('business_id', $businessId)->whereNull('voided_at')->when($only, fn ($q) => $q->where('user_id', $only))->selectRaw('user_id, kind, SUM(amount) total')->groupBy('user_id', 'kind')->get();
        // A bill waiting for approval has been paid already, so that cash is gone. A declined one is theirs to give back.
        $spent = Transaction::where('business_id', $businessId)->whereNotNull('cash_by')->whereNull('voided_at')->where('approval', '!=', 'rejected')->when($only, fn ($q) => $q->where('cash_by', $only))
            ->selectRaw('cash_by, SUM(amount) total')->groupBy('cash_by')->pluck('total', 'cash_by');
        $out = [];
        foreach ($moves->pluck('user_id')->concat($spent->keys())->unique() as $id) {
            $sum = fn ($kind) => (int) $moves->where('user_id', $id)->where('kind', $kind)->sum('total');
            $given = $sum('give') - $sum('return');
            $out[$id] = ['given' => $given, 'spent' => (int) ($spent[$id] ?? 0), 'balance' => $given - (int) ($spent[$id] ?? 0)];
        }

        return $out;
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $all = $user->allowed('finance.view');
        $only = $all ? null : $user->id;
        $balances = self::balances($user->business_id, $only);
        $people = User::where('business_id', $user->business_id)->where('role', '!=', 'client')->when($only, fn ($q) => $q->whereKey($only))->orderBy('name')->get();

        return [
            'people' => $people->filter(fn ($u) => $u->is_active || ($balances[$u->id]['balance'] ?? 0) !== 0)->map(fn ($u) => $u->only('id', 'name', 'role', 'is_active') + ($balances[$u->id] ?? ['given' => 0, 'spent' => 0, 'balance' => 0]))->values(),
            'moves' => CashMove::with(['user:id,name', 'creator:id,name'])->when($only, fn ($q) => $q->where('user_id', $only))->orderByDesc('date')->orderByDesc('id')->limit(200)->get(),
            'bills' => Transaction::with('project:id,name')->whereNotNull('cash_by')->when($only, fn ($q) => $q->where('cash_by', $only))->orderByDesc('date')->orderByDesc('id')->limit(200)->get(['id', 'voucher_no', 'description', 'category', 'amount', 'date', 'approval', 'voided_at', 'cash_by', 'project_id']),
        ];
    }

    public function store(Request $request)
    {
        $data = $request->validate(['user_id' => ['required', Rule::exists('users', 'id')->where('business_id', $request->user()->business_id)->whereNot('role', 'client')], 'kind' => ['required', 'in:give,return'],
            'amount' => ['required', 'integer', 'min:1', 'max:900000000000'], 'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'note' => ['nullable', 'string', 'max:200']]);
        User::whereKey($data['user_id'])->lockForUpdate()->first();
        abort_if($data['kind'] === 'return' && $data['amount'] > (self::balances($request->user()->business_id, $data['user_id'])[$data['user_id']]['balance'] ?? 0), 422, 'They do not have that much cash left.');
        $m = CashMove::create($data + ['voucher_no' => Voucher::next($request->user()->business_id, 'CSH'), 'created_by' => $request->user()->id]);
        Audit::log("cash.{$m->kind}", $m->voucher_no, null, ['amount' => $m->amount, 'person' => $m->user->name]);

        return response()->json(['voucher_no' => $m->voucher_no], 201);
    }

    public function void(Request $request, int $id)
    {
        $reason = $request->validate(['reason' => ['required', 'string', 'max:200']])['reason'];
        $m = CashMove::lockForUpdate()->findOrFail($id);
        abort_unless($request->user()->allowed('finance.approve') || $m->created_by === $request->user()->id, 403, 'Ask an approver to void this entry.');
        abort_if($m->voided_at, 409, 'This entry is already void.');
        $m->update(['voided_at' => now(), 'void_reason' => $reason]);
        Audit::log('cash.voided', $m->voucher_no, null, ['amount' => $m->amount, 'reason' => $reason]);

        return ['ok' => true];
    }
}
