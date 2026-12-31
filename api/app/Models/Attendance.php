<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Attendance extends Model
{
    use BelongsToBusiness;

    protected $table = 'attendance';

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'overtime_hours' => 'float', 'earned' => 'integer'];

    public function worker()
    {
        return $this->belongsTo(Worker::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
