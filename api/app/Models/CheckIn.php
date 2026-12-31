<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class CheckIn extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'in_at' => 'datetime', 'out_at' => 'datetime', 'in_lat' => 'float', 'in_lng' => 'float', 'out_lat' => 'float', 'out_lng' => 'float', 'in_distance' => 'integer', 'out_distance' => 'integer'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
