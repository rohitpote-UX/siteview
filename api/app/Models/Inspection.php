<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use App\Services\FileStore;
use Illuminate\Database\Eloquent\Model;

class Inspection extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['answers' => 'array', 'passed' => 'boolean', 'date' => 'date:Y-m-d'];

    protected $hidden = ['photo_path'];

    protected $appends = ['photo_url'];

    public function getPhotoUrlAttribute(): ?string
    {
        return $this->photo_path ? FileStore::url('inspection', $this->id) : null;
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
