<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Lead extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['next_on' => 'date:Y-m-d', 'value' => 'integer'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
