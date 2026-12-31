<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Headcount extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d'];
}
