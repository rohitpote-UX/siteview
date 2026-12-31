<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ClientUpdate extends Model
{
    protected $guarded = ['id'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
