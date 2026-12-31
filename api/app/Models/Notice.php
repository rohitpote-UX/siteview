<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class Notice extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    public $timestamps = false;

    protected $casts = ['title' => 'array', 'body' => 'array', 'urgent' => 'boolean', 'created_at' => 'datetime', 'done_at' => 'datetime'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
