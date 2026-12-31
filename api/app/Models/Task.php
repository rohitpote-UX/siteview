<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Task extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['due_date' => 'date:Y-m-d', 'completed_at' => 'datetime'];

    public function project()
    {
        return $this->belongsTo(Project::class);
    }

    public function stage()
    {
        return $this->belongsTo(Stage::class);
    }

    public function dependsOn()
    {
        return $this->belongsTo(Task::class, 'depends_on_id');
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assignee_id');
    }

    public function verifier()
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function comments()
    {
        return $this->hasMany(TaskComment::class);
    }

    /** Open work whose date has passed. Finished and verified tasks are never late. */
    public function scopeOverdue($query)
    {
        return $query->whereNotIn('status', ['done', 'verified'])->whereDate('due_date', '<', today());
    }
}
