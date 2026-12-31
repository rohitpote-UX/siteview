<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Belongs to a person, not a company screen: always reached through the signed-in user. */
class PushSubscription extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['endpoint', 'p256dh', 'auth'];
}
