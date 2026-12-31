<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Decision extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['due_date' => 'date:Y-m-d', 'responded_at' => 'datetime', 'cost_impact' => 'integer', 'options' => 'array'];

    public function project()
    {
        return $this->belongsTo(Project::class);
    }

    public function responder()
    {
        return $this->belongsTo(User::class, 'responded_by');
    }
}
