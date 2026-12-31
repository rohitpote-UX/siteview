<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class ContractItem extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['quantity' => 'float', 'rate' => 'integer'];

    public $timestamps = false;
}
