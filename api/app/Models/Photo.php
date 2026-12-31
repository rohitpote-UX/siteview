<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use App\Services\FileStore;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Photo extends Model
{
    use BelongsToBusiness, SoftDeletes;

    protected $guarded = ['id'];

    protected $casts = ['taken_on' => 'date:Y-m-d', 'shared' => 'boolean'];

    protected $hidden = ['path'];

    protected $appends = ['url'];

    public function getUrlAttribute(): string
    {
        return FileStore::url('photo', $this->id);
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
