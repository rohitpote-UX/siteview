<?php

namespace App\Models;

use App\Services\Features;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * Deliberately has no tenant scope: signing in has to look a user up before any business is known.
 * Always reach colleagues through $user->business->users() or TeamController.
 */
class User extends Authenticatable
{
    use HasApiTokens;

    protected $guarded = ['id'];

    protected $hidden = ['password', 'remember_token'];

    protected $casts = ['password' => 'hashed', 'is_active' => 'boolean', 'permission_overrides' => 'array', 'notify' => 'array'];

    public function business()
    {
        return $this->belongsTo(Business::class);
    }

    public function projects()
    {
        return $this->belongsToMany(Project::class);
    }

    /** What this person can do now: their role, minus whatever is not switched on for the company. */
    public function abilities(): array
    {
        return array_values(array_diff($this->granted(), Features::withheld($this->business->features())));
    }

    /** What their role and personal changes give them, whether or not the company has the feature today. */
    public function granted(): array
    {
        $abilities = array_fill_keys(config("siteview.roles.{$this->role}", []), true);

        // Clients can never be granted staff abilities, whatever the overrides say.
        if ($this->role !== 'client' && $this->role !== 'owner') {
            $abilities = array_merge($abilities, $this->permission_overrides ?? []);
        }

        return array_keys(array_filter($abilities));
    }

    public function allowed(string $ability): bool
    {
        return in_array($ability, $this->abilities(), true);
    }

    public function isClient(): bool
    {
        return $this->role === 'client';
    }

    /** Sign-in looks up the lowercase address, so that is the only form ever stored. */
    protected function email(): Attribute
    {
        return Attribute::set(fn (string $v) => strtolower(trim($v)));
    }
}
