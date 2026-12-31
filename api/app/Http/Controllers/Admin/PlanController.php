<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Business;
use App\Models\PlatformPlan;
use App\Services\Features;
use App\Services\OurBusiness;
use App\Services\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Our price list. Full admins only: colleagues who set companies up choose a plan by name and never see its price. */
class PlanController extends Controller
{
    private const COPIED = ['features', 'max_users', 'max_projects', 'bill_limit'];

    public function index()
    {
        $used = Business::where('is_test', false)->whereNotNull('plan_id')->selectRaw('plan_id, COUNT(*) n')->groupBy('plan_id')->pluck('n', 'plan_id');

        return PlatformPlan::orderByDesc('is_active')->orderBy('id')->get()->map(fn ($p) => ['clients' => $used[$p->id] ?? 0] + $p->only('id', 'name', 'about', 'price', 'price_every', 'is_active', ...self::COPIED));
    }

    private function data(Request $request, ?int $id = null): array
    {
        $need = $id ? 'sometimes' : 'required';
        $data = $request->validate([
            'name' => [$need, 'string', 'max:60', Rule::unique('platform_plans')->ignore($id)], 'about' => ['nullable', 'string', 'max:200'],
            'price' => ['nullable', 'integer', 'between:0,100000000000'], 'price_every' => [$need, Rule::in(array_keys(OurBusiness::MONTHS))],
            'features' => [$need, 'array', 'min:1'], 'features.*' => [Rule::in(array_keys(Features::all()))],
            'max_users' => ['nullable', 'integer', 'between:1,10000'], 'max_projects' => ['nullable', 'integer', 'between:1,10000'], 'bill_limit' => ['nullable', 'integer', 'between:0,10000'], 'is_active' => ['sometimes', 'boolean'],
        ]);

        return isset($data['features']) ? ['features' => Features::withNeeds($data['features'])] + $data : $data;
    }

    public function store(Request $request)
    {
        $plan = PlatformPlan::create($this->data($request));
        Platform::log('plan.added', $plan->name);

        return response()->json($this->index(), 201);
    }

    /** Companies already on the plan keep what they were given. */
    public function update(Request $request, int $id)
    {
        $plan = PlatformPlan::findOrFail($id);
        $plan->update($this->data($request, $id));
        Platform::log('plan.changed', $plan->name);

        return $this->index();
    }

    /** Moves a company to a plan: features, limits and price together. The "paid until" date is not touched. */
    public function use(Request $request, int $company)
    {
        $id = $request->validate(['plan_id' => ['required', Rule::exists('platform_plans', 'id')->where('is_active', true)]])['plan_id'];
        DB::transaction(function () use ($company, $id) {
            $b = Business::lockForUpdate()->findOrFail($company);
            $plan = PlatformPlan::findOrFail($id);
            $before = $b->features();
            $b->update(['plan_id' => $plan->id] + $plan->only('price', 'price_every', ...self::COPIED));
            Platform::log('plan.used', $plan->name, $b->id);
            Platform::features($b, $before);
        });

        return app(CompanyController::class)->show($company);
    }
}
