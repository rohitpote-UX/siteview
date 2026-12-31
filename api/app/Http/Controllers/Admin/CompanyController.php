<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Business;
use App\Models\PlatformPlan;
use App\Models\User;
use App\Services\BillReader;
use App\Services\Features;
use App\Services\GettingStarted;
use App\Services\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Companies, seen from the outside: how they are set up and how much they use Site View.
 * Nothing here returns a client's project names, amounts, photos or documents. Keep it that way.
 */
class CompanyController extends Controller
{
    private const GSTIN = 'regex:/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i';

    /** Everything that can be switched, for drawing the panel. */
    public function catalogue()
    {
        $kinds = collect(config('features.kinds'))->map(fn ($k, $key) => ['name' => $k['name'], 'features' => Features::pack($key), 'stages' => $k['stages'] ?? null]);

        return ['groups' => config('features.groups'), 'features' => collect(Features::all())->map(fn ($f) => ['needs' => $f['needs'] ?? []] + collect($f)->only('group', 'name', 'about')->all()), 'core' => Features::core(),
            'kinds' => $kinds, 'stages' => config('siteview.stages'), 'bill_limit' => config('siteview.bill_reading.monthly_limit'), 'bill_reading_ready' => BillReader::ready(), 'signup' => Platform::signupOpen(), 'support_phone' => Platform::phone(),
            // No price here: colleagues who only set companies up read this too.
            'plans' => PlatformPlan::where('is_active', true)->orderBy('id')->get()->map->only('id', 'name', 'about', 'features', 'max_users', 'max_projects', 'bill_limit')];
    }

    /** Usage in numbers only. */
    private function usage(array $ids): \Closure
    {
        $count = fn (string $table, ?\Closure $also = null) => DB::table($table)->whereIn('business_id', $ids)->when($also, $also)->selectRaw('business_id, COUNT(*) n')->groupBy('business_id')->pluck('n', 'business_id');
        $users = $count('users', fn ($q) => $q->where('is_active', true)->where('role', '!=', 'client'));
        $clients = $count('users', fn ($q) => $q->where('is_active', true)->where('role', 'client'));
        $projects = $count('projects', fn ($q) => $q->where('status', '!=', 'completed'));
        $recent = $count('audit_logs', fn ($q) => $q->where('created_at', '>=', now()->subDays(30))->whereNotNull('user_id'));
        $reports = $count('daily_reports', fn ($q) => $q->where('created_at', '>=', now()->subDays(30)));
        $reads = $count('bill_reads', fn ($q) => $q->where('created_at', '>=', now()->startOfMonth())->whereNotIn('status', ['failed', 'too_long']));
        $seen = DB::table('personal_access_tokens')->where('tokenable_type', User::class)->join('users', 'users.id', '=', 'tokenable_id')->whereIn('users.business_id', $ids)
            ->selectRaw('users.business_id b, MAX(last_used_at) at')->groupBy('users.business_id')->pluck('at', 'b');

        return fn (int $id) => ['users' => $users[$id] ?? 0, 'clients' => $clients[$id] ?? 0, 'projects' => $projects[$id] ?? 0, 'changes_30' => $recent[$id] ?? 0, 'reports_30' => $reports[$id] ?? 0,
            'bills_read' => $reads[$id] ?? 0, 'last_seen' => isset($seen[$id]) ? Carbon::parse($seen[$id])->toIso8601String() : null];
    }

    public function index()
    {
        $all = Business::orderByDesc('id')->get();
        $usage = $this->usage($all->pluck('id')->all());
        $start = GettingStarted::for($all);
        $owners = User::where('role', 'owner')->orderByDesc('id')->get(['business_id', 'name', 'phone'])->keyBy('business_id');

        return $all->map(fn ($b) => $b->only('id', 'name', 'city', 'kind', 'created_at', 'is_test') + ['ends_on' => $b->ends_on?->toDateString(), 'state' => $b->state(), 'features' => count($b->features()), 'next_call_on' => $b->next_call_on?->toDateString(), 'start' => collect($start[$b->id])->except('steps'),
            'owner' => $owners->get($b->id)?->only('name', 'phone')] + $usage($b->id));
    }

    public function show(int $id)
    {
        $b = Business::findOrFail($id);

        return $b->only('id', 'name', 'city', 'gstin', 'kind', 'status', 'max_users', 'max_projects', 'bill_limit', 'admin_note', 'stages', 'created_at', 'is_test') + [
            'ends_on' => $b->ends_on?->toDateString(), 'state' => $b->state(), 'features' => $b->features(), 'bill_reading_agreed' => $b->bill_reading_at !== null,
            'owners' => User::where('business_id', $id)->where('role', 'owner')->orderBy('id')->get()->map->only('id', 'name', 'email', 'phone', 'is_active'),
            'usage' => $this->usage([$id])($id), 'start' => GettingStarted::for(collect([$b]))[$id],
            'plan' => PlatformPlan::find($b->plan_id)?->only('id', 'name', 'features'),
            'logs' => $this->logs($id),
        ];
    }

    public function logs(?int $businessId = null)
    {
        return DB::table('platform_logs')->leftJoin('platform_admins', 'platform_admins.id', '=', 'admin_id')->leftJoin('businesses', 'businesses.id', '=', 'business_id')
            ->when($businessId, fn ($q) => $q->where('business_id', $businessId))->orderByDesc('platform_logs.id')->limit($businessId ? 50 : 300)
            ->get(['platform_logs.id', 'action', 'subject', 'details', 'platform_logs.created_at', 'platform_admins.name as admin', 'businesses.name as company', 'business_id'])
            ->map(fn ($r) => ['details' => $r->details ? json_decode($r->details, true) : null, 'created_at' => Carbon::parse($r->created_at)->toIso8601String()] + (array) $r);
    }

    private function rules(bool $new): array
    {
        $may = $new ? 'nullable' : 'sometimes';

        return [
            'name' => [$new ? 'required' : 'sometimes', 'string', 'max:120'], 'city' => [$may, 'nullable', 'string', 'max:80'], 'gstin' => [$may, 'nullable', 'string', self::GSTIN],
            'kind' => [$may, 'nullable', Rule::in(array_keys(config('features.kinds')))],
            'features' => [$new ? 'required' : 'sometimes', 'array'], 'features.*' => [Rule::in(array_keys(Features::all()))],
            'stages' => [$may, 'nullable', 'array', 'min:1', 'max:30'], 'stages.*' => ['array', 'size:2'], 'stages.*.0' => ['required', 'string', 'max:80', 'distinct'], 'stages.*.1' => ['required', 'integer', 'between:1,100'],
            'ends_on' => [$may, 'nullable', 'date'], 'max_users' => [$may, 'nullable', 'integer', 'between:1,10000'], 'max_projects' => [$may, 'nullable', 'integer', 'between:1,10000'],
            'bill_limit' => [$may, 'nullable', 'integer', 'between:0,10000'], 'admin_note' => [$may, 'nullable', 'string', 'max:2000'],
        ];
    }

    /** A new client: the company, how it is set up, and the owner's first login. */
    public function store(Request $request)
    {
        self::lowerEmail($request, 'owner.email');
        $data = $request->validate($this->rules(true) + ['plan_id' => ['nullable', Rule::exists('platform_plans', 'id')->where('is_active', true)],
            'owner.name' => ['required', 'string', 'max:120'], 'owner.email' => ['required', 'email', 'max:190', 'unique:users,email'], 'owner.phone' => ['nullable', 'string', 'max:20'], 'owner.language' => ['nullable', 'in:en,mr,hi'],
        ], [], ['owner.name' => 'owner name', 'owner.email' => 'owner email']);
        $password = Str::password(12, symbols: false);
        $b = DB::transaction(function () use ($data, $password) {
            // The price comes from the plan and is not shown to whoever sets the company up.
            $plan = PlatformPlan::find($data['plan_id'] ?? null)?->only('price', 'price_every', 'bill_limit') ?? [];
            $b = Business::create(['features' => Features::withNeeds($data['features'])] + collect($data)->except('owner')->all() + $plan);
            User::create(['language' => $data['owner']['language'] ?? 'en'] + $data['owner'] + ['business_id' => $b->id, 'password' => $password, 'role' => 'owner', 'is_active' => true]);
            Platform::log('company.added', $b->name, $b->id, ['kind' => $b->kind, 'features' => $b->features], tell: true);

            return $b;
        });

        return response()->json(['id' => $b->id, 'password' => $password], 201);
    }

    public function update(Request $request, int $id)
    {
        $data = $request->validate($this->rules(false) + ['status' => ['sometimes', 'in:active,read_only,closed']]);
        $full = $request->user()->role === 'full';
        DB::transaction(function () use ($data, $id, $full) {
            $b = Business::lockForUpdate()->findOrFail($id);
            abort_if(isset($data['status']) && $data['status'] !== $b->status && in_array('closed', [$data['status'], $b->status]) && ! $full, 403, 'Only a full admin can close or reopen a company.');
            $before = $b->features();
            if (isset($data['features'])) {
                $data['features'] = Features::withNeeds($data['features']);
            }
            $b->fill($data);
            $changed = array_keys($b->getDirty());
            $b->save();
            if ($b->status === 'closed') {
                DB::table('personal_access_tokens')->where('tokenable_type', User::class)->whereIn('tokenable_id', User::where('business_id', $id)->select('id'))->delete();
            }
            Platform::features($b, $before);
            if (in_array('status', $changed)) {
                Platform::log("status_{$b->status}", $b->name, $id, tell: true);
            }
            // Our own note is not theirs to see, and its text does not belong in a log.
            if ($rest = array_values(array_diff($changed, ['features', 'status', 'updated_at']))) {
                Platform::log('company.updated', $b->name, $id, ['changed' => $rest], tell: $rest !== ['admin_note']);
            }
        });

        return $this->show($id);
    }

    /**
     * An owner who forgot their password has nobody above them to ask. Whoever holds the new password can open the
     * company, so only a full admin may do this, with a reason, and the owner sees it in their own history.
     */
    public function ownerPassword(Request $request, int $id, int $user)
    {
        $reason = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:200']])['reason'];
        $owner = User::where('business_id', $id)->where('role', 'owner')->findOrFail($user);
        $password = Str::password(12, symbols: false);
        DB::transaction(function () use ($owner, $password, $id, $reason) {
            $owner->update(['password' => $password]);
            $owner->tokens()->delete();
            Platform::log('owner_password', $owner->name, $id, ['reason' => $reason], tell: true);
        });

        return ['password' => $password];
    }

    public function settings(Request $request)
    {
        $data = $request->validate(['signup' => ['required_without:support_phone', 'boolean'], 'support_phone' => ['sometimes', 'nullable', 'string', 'max:20', 'regex:/^\+?[0-9 ]{8,20}$/']], ['support_phone.regex' => 'Type the phone number with digits only.']);
        if (isset($data['signup'])) {
            Platform::set('signup', $data['signup'] ? 'open' : 'closed');
            Platform::log($data['signup'] ? 'signup.opened' : 'signup.closed', 'Sign-up on the website');
        }
        if (array_key_exists('support_phone', $data)) {
            Platform::set('support_phone', $data['support_phone'] ?? '');
            Platform::log('support_phone', $data['support_phone'] ?? 'none');
        }

        return ['signup' => Platform::signupOpen(), 'support_phone' => Platform::phone()];
    }
}
