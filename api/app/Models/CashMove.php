<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class CashMove extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['amount' => 'integer', 'date' => 'date:Y-m-d', 'voided_at' => 'datetime'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
