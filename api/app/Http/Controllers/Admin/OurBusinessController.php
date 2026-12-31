<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Business;
use App\Models\PlatformPayment;
use App\Services\OurBusiness;
use App\Services\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * What clients pay us. Full admins only, on every route.
 * Amounts are never written to the logs, because colleagues who only set companies up can read those.
 */
class OurBusinessController extends Controller
{
    public function summary()
    {
        return OurBusiness::summary();
    }

    private function list(?int $businessId = null)
    {
        return PlatformPayment::leftJoin('businesses', 'businesses.id', '=', 'business_id')->leftJoin('platform_admins as a', 'a.id', '=', 'platform_payments.admin_id')
            ->when($businessId, fn ($q) => $q->where('business_id', $businessId))->orderByDesc('paid_on')->orderByDesc('platform_payments.id')
            ->get(['platform_payments.*', 'businesses.name as company', 'businesses.gstin as gstin', 'businesses.is_test as is_test', 'a.name as admin'])
            ->map(fn ($p) => ['is_test' => (bool) $p->is_test] + collect($p->toArray())->except('ref', 'admin_id', 'void_by', 'updated_at')->all());
    }

    public function payments()
    {
        return $this->list();
    }

    public function company(int $id)
    {
        $b = Business::findOrFail($id);

        return $b->only('price', 'price_every', 'is_test') + ['ends_on' => $b->ends_on?->toDateString(), 'payments' => $this->list($id)];
    }

    public function price(Request $request, int $id)
    {
        $data = $request->validate(['price' => ['present', 'nullable', 'integer', 'between:0,100000000000'], 'price_every' => ['required', Rule::in(array_keys(OurBusiness::MONTHS))], 'is_test' => ['required', 'boolean']]);
        DB::transaction(function () use ($data, $id) {
            $b = Business::lockForUpdate()->findOrFail($id);
            abort_if($data['is_test'] && ! $b->is_test && PlatformPayment::where('business_id', $id)->whereNull('void_at')->exists(), 422, 'This company has paid you, so it cannot be a test company. Cancel its payments first if they were a mistake.');
            $b->fill($data);
            if ($b->isDirty()) {
                $b->save();
                Platform::log('price.set', $b->name, $id);
            }
        });

        return $this->company($id);
    }

    public function pay(Request $request, int $id)
    {
        $data = $request->validate([
            'ref' => ['required', 'uuid'], 'purpose' => ['required', 'in:plan,setup,other'], 'amount' => ['required', 'integer', 'between:1,100000000000'], 'gst' => ['required', 'integer', 'min:0', 'lt:amount'],
            'paid_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today', 'after:2000-01-01'], 'covers_until' => ['nullable', 'date_format:Y-m-d', 'prohibited_unless:purpose,plan', 'before:2100-01-01'],
            'method' => ['required', 'in:upi,bank,cash,cheque,card'], 'reference' => ['nullable', 'string', 'max:80'], 'note' => ['nullable', 'string', 'max:300'],
        ], ['gst.lt' => 'GST must be less than the amount received.', 'paid_on.before_or_equal' => 'The payment date cannot be in the future.']);
        DB::transaction(function () use ($data, $id, $request) {
            $b = Business::lockForUpdate()->findOrFail($id);
            if ($before = PlatformPayment::where('ref', $data['ref'])->first()) {
                abort_unless($before->business_id === $id, 422, 'This payment was already recorded for another company.');

                return;
            }
            abort_if($b->is_test, 422, 'This is a test company, so its payments are not counted. Change that first.');
            PlatformPayment::create($data + ['business_id' => $id, 'admin_id' => $request->user()->id]);
            Platform::log('payment.added', $b->name, $id);
            // Never shortens what a client already has.
            if (! empty($data['covers_until']) && (! $b->ends_on || $b->ends_on->toDateString() < $data['covers_until'])) {
                $b->update(['ends_on' => $data['covers_until']]);
                Platform::log('company.updated', $b->name, $id, ['changed' => ['ends_on']], tell: true);
            }
        });

        return response()->json($this->company($id), 201);
    }

    /** The company's "paid until" date stays: only a person can say what it should be now. */
    public function cancel(Request $request, int $payment)
    {
        $reason = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:200']])['reason'];
        $p = DB::transaction(function () use ($payment, $reason, $request) {
            $p = PlatformPayment::lockForUpdate()->findOrFail($payment);
            abort_if($p->void_at, 422, 'This payment is already cancelled.');
            $p->update(['void_at' => now(), 'void_reason' => $reason, 'void_by' => $request->user()->id]);
            Platform::log('payment.cancelled', Business::find($p->business_id)?->name ?? '', $p->business_id);

            return $p;
        });

        return $this->company($p->business_id);
    }
}
