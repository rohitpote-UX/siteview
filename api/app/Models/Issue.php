<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use App\Services\FileStore;
use Illuminate\Database\Eloquent\Model;

class Issue extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['due_date' => 'date:Y-m-d'];

    protected $hidden = ['photo_path'];

    protected $appends = ['photo_url'];

    public function getPhotoUrlAttribute(): ?string
    {
        return $this->photo_path ? FileStore::url('issue', $this->id) : null;
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assignee_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
