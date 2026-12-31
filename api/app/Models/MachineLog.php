<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class MachineLog extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'quantity' => 'float', 'diesel' => 'float', 'amount' => 'integer', 'voided_at' => 'datetime'];

    public function machine()
    {
        return $this->belongsTo(Machine::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
