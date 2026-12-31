<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Worker extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['daily_wage' => 'integer', 'is_active' => 'boolean'];
}
