<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PlatformAdmin;
use App\Services\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

/** Signing in to the Super Admin panel, and the people who may. */
class AdminAuthController extends Controller
{
    public const HOURS = 12;

    public function login(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        $admin = PlatformAdmin::where('email', strtolower($data['email']))->first();
        if (! $admin || ! Hash::check($data['password'], $admin->password) || ! $admin->is_active) {
            throw ValidationException::withMessages(['email' => 'That email and password do not match.']);
        }

        return ['token' => $admin->createToken('admin', expiresAt: now()->addHours(self::HOURS))->plainTextToken, 'admin' => self::card($admin)];
    }

    private static function card(PlatformAdmin $a): array
    {
        return $a->only('id', 'name', 'email', 'role', 'is_active');
    }

    public function me(Request $request)
    {
        return self::card($request->user());
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return ['ok' => true];
    }

    public function password(Request $request)
    {
        $data = $request->validate(['current_password' => ['required', 'string'], 'password' => ['required', Password::min(12)]]);
        $admin = $request->user();
        if (! Hash::check($data['current_password'], $admin->password)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is not right.']);
        }
        $admin->update(['password' => $data['password']]);
        $admin->tokens()->where('id', '!=', $admin->currentAccessToken()->id)->delete();
        Platform::log('admin.password', $admin->name);

        return ['ok' => true];
    }

    // ---- Our team. Full admins only. ----

    public function index()
    {
        return PlatformAdmin::orderByDesc('is_active')->orderBy('name')->get()->map(fn ($a) => self::card($a));
    }

    public function store(Request $request)
    {
        self::lowerEmail($request);
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'email' => ['required', 'email', 'max:190', 'unique:platform_admins'], 'role' => ['required', 'in:full,setup']]);
        $password = Str::password(14, symbols: false);
        $admin = PlatformAdmin::create($data + ['password' => $password, 'is_active' => true]);
        Platform::log('admin.added', $admin->name, null, ['role' => $admin->role]);

        return response()->json(['id' => $admin->id, 'password' => $password], 201);
    }

    public function update(Request $request, int $id)
    {
        $data = $request->validate(['name' => ['sometimes', 'string', 'max:120'], 'role' => ['sometimes', Rule::in(['full', 'setup'])], 'is_active' => ['sometimes', 'boolean'], 'new_password' => ['sometimes', 'boolean']]);
        abort_if($id === $request->user()->id, 422, 'Ask another full admin to change your own access.');

        return DB::transaction(function () use ($data, $id) {
            $admin = PlatformAdmin::lockForUpdate()->findOrFail($id);
            $password = ($data['new_password'] ?? false) ? Str::password(14, symbols: false) : null;
            $admin->update(collect($data)->except('new_password')->all() + ($password ? ['password' => $password] : []));
            if ($password || ! $admin->is_active) {
                $admin->tokens()->delete();
            }
            Platform::log('admin.updated', $admin->name, null, collect($data)->all());

            return ['ok' => true] + ($password ? ['password' => $password] : []);
        });
    }
}
