<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * Someone who runs Site View, not someone who uses it. Has no business_id on purpose: every company record is
 * limited to the signed-in person's company, so for them those queries find nothing.
 */
class PlatformAdmin extends Authenticatable
{
    use HasApiTokens;

    protected $guarded = ['id'];

    protected $hidden = ['password'];

    protected $casts = ['password' => 'hashed', 'is_active' => 'boolean'];

    protected function email(): Attribute
    {
        return Attribute::set(fn (string $v) => strtolower(trim($v)));
    }
}
