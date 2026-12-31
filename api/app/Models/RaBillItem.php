<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class RaBillItem extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['quantity' => 'float'];

    public $timestamps = false;
}
