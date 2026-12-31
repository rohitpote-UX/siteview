<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use App\Services\FileStore;
use Illuminate\Database\Eloquent\Model;

class Document extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['shared' => 'boolean'];

    protected $hidden = ['path'];

    protected $appends = ['url'];

    public function getUrlAttribute(): string
    {
        return FileStore::url('document', $this->id);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function approver()
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
