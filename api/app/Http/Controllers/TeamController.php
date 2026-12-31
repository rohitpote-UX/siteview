<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Business;
use App\Models\Project;
use App\Models\User;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class TeamController extends Controller
{
    public function index(Request $request)
    {
        $manage = $request->user()->allowed('team.manage');
        $users = User::where('business_id', $request->user()->business_id)->with(['projects:id,name', 'business'])->orderByDesc('is_active')->orderBy('name')->get();

        return $users->map(fn ($u) => $u->only('id', 'name', 'role', 'is_active')
            + ($manage ? $u->only('email', 'phone', 'permission_overrides') + ['abilities' => $u->granted(), 'project_ids' => $u->projects->pluck('id')] : []));
    }

    private function rules(Request $request): array
    {
        $grantable = array_diff(config('siteview.abilities'), ['export.all', 'team.manage']);

        return [
            'role' => ['required', Rule::in(array_diff(array_keys(config('siteview.roles')), ['owner']))],
            'project_ids' => ['sometimes', 'array'], 'project_ids.*' => [Rule::exists('projects', 'id')->where('business_id', $request->user()->business_id)],
            // Ability names contain dots, which the validator would read as nesting. Check the keys by hand.
            'permission_overrides' => ['sometimes', 'nullable', 'array', function ($attribute, $value, $fail) use ($grantable) {
                foreach ($value ?? [] as $ability => $on) {
                    if (! in_array($ability, $grantable, true) || ! is_bool($on)) {
                        $fail('That permission cannot be changed.');
                    }
                }
            }],
        ];
    }

    /** Nobody can hand out a power they do not have themselves. */
    private function guard(Request $request, array $data): void
    {
        // What the role gives, not what is switched on today. Otherwise nobody could add a manager while one feature is off.
        $mine = $request->user()->granted();
        $wanted = array_unique([...config('siteview.roles.'.($data['role'] ?? ''), []), ...array_keys(array_filter($data['permission_overrides'] ?? []))]);
        foreach ($data['permission_overrides'] ?? [] as $ability => $on) {
            if (! $on) {
                $wanted = array_diff($wanted, [$ability]);
            }
        }
        abort_if(array_diff($wanted, $mine), 403, 'You cannot give someone more access than you have.');
    }

    /** Clients are free: only people who work here count. */
    private function room(Request $request): void
    {
        $b = Business::lockForUpdate()->find($request->user()->business_id);
        abort_if($b->max_users && User::where('business_id', $b->id)->where('is_active', true)->where('role', '!=', 'client')->count() >= $b->max_users, 422, "Your plan has room for {$b->max_users} people. Contact us to add more.");
    }

    /** Creates the login with a one-time password, shown once so it can be sent on WhatsApp. */
    public function store(Request $request)
    {
        self::lowerEmail($request);
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'email' => ['required', 'email', 'max:190', 'unique:users'], 'phone' => ['nullable', 'string', 'max:20']] + $this->rules($request));
        $this->guard($request, $data);
        if ($data['role'] !== 'client') {
            $this->room($request);
        }
        $password = Str::password(10, symbols: false);
        $user = User::create(collect($data)->except('project_ids')->all() + ['business_id' => $request->user()->business_id, 'password' => $password, 'is_active' => true]);
        $user->update(['email' => strtolower($user->email)]);
        $user->projects()->sync($data['project_ids'] ?? []);
        Audit::log('team.added', $user->name, null, ['role' => $user->role]);

        return response()->json(['id' => $user->id, 'password' => $password], 201);
    }

    public function update(Request $request, int $id)
    {
        $user = User::where('business_id', $request->user()->business_id)->where('role', '!=', 'owner')->findOrFail($id);
        abort_if($user->id === $request->user()->id, 403, 'Ask the owner to change your own access.');
        $data = $request->validate(collect($this->rules($request))->map(fn ($r) => $r[0] === 'required' ? ['sometimes', ...array_slice($r, 1)] : $r)->all()
            + ['name' => ['sometimes', 'string', 'max:120'], 'phone' => ['sometimes', 'nullable', 'string', 'max:20'], 'is_active' => ['sometimes', 'boolean']]);
        $this->guard($request, $data + ['role' => $user->role, 'permission_overrides' => $user->permission_overrides]);
        $counted = $user->is_active && $user->role !== 'client';
        if (! $counted && ($data['is_active'] ?? $user->is_active) && ($data['role'] ?? $user->role) !== 'client') {
            $this->room($request);
        }
        $user->update(collect($data)->except('project_ids')->all());
        if (isset($data['project_ids'])) {
            $user->projects()->sync($data['project_ids']);
        }
        if (! $user->is_active) {
            $user->tokens()->delete();
        }
        Audit::log('team.updated', $user->name, null, collect($data)->except('project_ids')->all());

        return ['ok' => true];
    }

    /** For someone who forgot theirs. Shown once, and every device they were signed in on is signed out. */
    public function resetPassword(Request $request, int $id)
    {
        $user = User::where('business_id', $request->user()->business_id)->where('role', '!=', 'owner')->findOrFail($id);
        abort_if($user->id === $request->user()->id, 403, 'Change your own password in Settings.');
        // Signing in as someone gives you their powers, so the same rule applies as for granting them.
        $this->guard($request, ['role' => $user->role, 'permission_overrides' => $user->permission_overrides]);
        $password = Str::password(10, symbols: false);
        $user->update(['password' => $password]);
        $user->tokens()->delete();
        Audit::log('team.password_reset', $user->name);

        return ['password' => $password];
    }

    public function audit(Request $request)
    {
        $names = Project::pluck('name', 'id');

        return AuditLog::with('user:id,name')->orderByDesc('id')->limit(200)->get()->map(fn ($a) => $a->toArray() + ['project' => $names[$a->project_id] ?? null]);
    }
}
