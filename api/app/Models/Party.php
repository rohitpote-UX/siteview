<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Party extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['opening_balance' => 'integer'];

    public function transactions()
    {
        return $this->hasMany(Transaction::class);
    }
}
