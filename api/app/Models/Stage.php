<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Stage extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['planned_start' => 'date:Y-m-d', 'planned_end' => 'date:Y-m-d'];
}
