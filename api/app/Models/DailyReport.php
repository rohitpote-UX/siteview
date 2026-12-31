<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class DailyReport extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'safety_incident' => 'boolean'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
