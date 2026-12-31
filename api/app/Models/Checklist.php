<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Checklist extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['items' => 'array', 'is_active' => 'boolean'];
}
