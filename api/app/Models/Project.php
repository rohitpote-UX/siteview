<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Project extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = [
        'start_date' => 'date:Y-m-d', 'due_date' => 'date:Y-m-d', 'published_at' => 'datetime', 'published_stages' => 'array',
        'contract_amount' => 'integer', 'budget' => 'integer', 'lat' => 'float', 'lng' => 'float',
    ];

    /** Projects this user may open: all of them, or only the ones they are assigned to. */
    public function scopeVisibleTo($query, User $user)
    {
        if (! $user->allowed('project.all')) {
            $query->whereHas('members', fn ($q) => $q->where('users.id', $user->id));
        }

        return $query;
    }

    /** Weighted by stage, so 100% painting never looks like 100% structure. */
    public function progress(): int
    {
        $weight = $this->stages->sum('weight');

        return $weight ? (int) floor($this->stages->sum(fn ($s) => $s->weight * $s->progress) / $weight) : 0;
    }

    /** Where the plan says the project should be today. */
    public function plannedProgress(): int
    {
        $weight = $this->stages->sum('weight');
        if (! $weight) {
            return 0;
        }

        $done = $this->stages->sum(function ($s) {
            $length = max(1, $s->planned_start->diffInDays($s->planned_end) + 1);
            $elapsed = $s->planned_start->isFuture() ? 0 : $s->planned_start->diffInDays(today()) + 1;

            return $s->weight * min(1, $elapsed / $length);
        });

        return (int) floor($done / $weight * 100);
    }

    /** The first unfinished stage. */
    public function currentStage(): ?Stage
    {
        return $this->stages->first(fn ($s) => $s->progress < 100) ?? $this->stages->last();
    }

    public function stages()
    {
        return $this->hasMany(Stage::class)->orderBy('position');
    }

    public function members()
    {
        return $this->belongsToMany(User::class);
    }

    public function manager()
    {
        return $this->belongsTo(User::class, 'manager_id');
    }

    public function tasks()
    {
        return $this->hasMany(Task::class);
    }

    public function reports()
    {
        return $this->hasMany(DailyReport::class);
    }

    public function photos()
    {
        return $this->hasMany(Photo::class);
    }

    public function issues()
    {
        return $this->hasMany(Issue::class);
    }

    public function transactions()
    {
        return $this->hasMany(Transaction::class);
    }

    public function materialRequests()
    {
        return $this->hasMany(MaterialRequest::class);
    }

    public function stockMoves()
    {
        return $this->hasMany(StockMove::class);
    }

    public function documents()
    {
        return $this->hasMany(Document::class);
    }

    public function clientUpdates()
    {
        return $this->hasMany(ClientUpdate::class);
    }

    public function decisions()
    {
        return $this->hasMany(Decision::class);
    }

    public function messages()
    {
        return $this->hasMany(Message::class);
    }
}
