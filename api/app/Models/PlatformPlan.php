<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A ready-made set of features, limits and price. Giving it to a company copies the values. */
class PlatformPlan extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['features' => 'array', 'price' => 'integer', 'is_active' => 'boolean'];
}
