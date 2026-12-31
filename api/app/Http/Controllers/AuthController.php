<?php

namespace App\Http\Controllers;

use App\Models\Business;
use App\Models\PushSubscription;
use App\Models\User;
use App\Services\BillReader;
use App\Services\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /** The start page asks this before showing the form. */
    public function signup()
    {
        return ['open' => Platform::signupOpen()];
    }

    public function register(Request $request)
    {
        abort_unless(Platform::signupOpen(), 403, 'New companies are added by our team. Please contact us.');
        self::lowerEmail($request);
        $data = $request->validate([
            'business' => ['required', 'string', 'max:120'], 'city' => ['nullable', 'string', 'max:80'],
            'name' => ['required', 'string', 'max:120'], 'email' => ['required', 'email', 'max:190', 'unique:users'],
            'phone' => ['nullable', 'string', 'max:20'], 'password' => ['required', Password::min(8)],
            'language' => ['nullable', 'in:en,mr,hi'],
        ]);

        $user = DB::transaction(function () use ($data) {
            $business = Business::create(['name' => $data['business'], 'city' => $data['city'] ?? null]);
            Platform::log('company.signed_up', $business->name, $business->id);

            return User::create([
                'business_id' => $business->id, 'name' => $data['name'], 'email' => strtolower($data['email']), 'phone' => $data['phone'] ?? null,
                'password' => $data['password'], 'role' => 'owner', 'language' => $data['language'] ?? 'en', 'is_active' => true,
            ]);
        });

        return response()->json(['token' => $user->createToken('app')->plainTextToken, 'user' => $this->profile($user)], 201);
    }

    public function login(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        $user = User::where('email', strtolower($data['email']))->first();

        if (! $user || ! Hash::check($data['password'], $user->password) || ! $user->is_active) {
            throw ValidationException::withMessages(['email' => 'That email and password do not match.']);
        }
        if ($user->business->state() === 'closed') {
            throw ValidationException::withMessages(['email' => 'This company account is closed.']);
        }

        return ['token' => $user->createToken('app')->plainTextToken, 'user' => $this->profile($user)];
    }

    public function me(Request $request)
    {
        return $this->profile($request->user());
    }

    public function update(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'], 'phone' => ['sometimes', 'nullable', 'string', 'max:20'],
            'language' => ['sometimes', 'in:en,mr,hi'],
            'password' => ['sometimes', Password::min(8)], 'current_password' => ['required_with:password', 'string'],
        ]);

        if (isset($data['password']) && ! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is not right.']);
        }
        unset($data['current_password']);
        $user->update($data);

        if (isset($data['password'])) {
            // Sign every other device out.
            $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete();
        }

        return $this->profile($user);
    }

    public function logout(Request $request)
    {
        $token = $request->user()->currentAccessToken();
        PushSubscription::where('token_id', $token->id ?? 0)->delete();
        $token->delete();

        return ['ok' => true];
    }

    private function profile(User $user): array
    {
        return $user->only('id', 'name', 'email', 'phone', 'role', 'language')
            + ['abilities' => $user->abilities(), 'features' => $user->business->features(),
                'business' => $user->business->only('id', 'name', 'city', 'gstin') + ['state' => $user->business->state(), 'ends_on' => $user->business->ends_on?->toDateString()] + ($user->role === 'owner' ? ['support_phone' => Platform::phone()] : []),
                'bill_reading' => $user->allowed('expense.submit') && BillReader::on($user->business)];
    }
}
