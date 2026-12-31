<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class SupplierQuote extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['rate' => 'integer', 'delivery_on' => 'date:Y-m-d'];

    public function party()
    {
        return $this->belongsTo(Party::class);
    }
}
