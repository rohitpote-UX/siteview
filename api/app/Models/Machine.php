<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Machine extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['hired' => 'boolean', 'is_active' => 'boolean', 'rate' => 'integer', 'return_on' => 'date:Y-m-d'];

    public function party()
    {
        return $this->belongsTo(Party::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
