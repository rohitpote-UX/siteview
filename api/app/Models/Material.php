<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Material extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['min_stock' => 'float', 'last_rate' => 'integer'];
}
