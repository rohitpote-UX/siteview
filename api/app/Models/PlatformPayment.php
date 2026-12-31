<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** Money a client company paid to us. Never deleted: a mistake is cancelled, with a reason. */
class PlatformPayment extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['paid_on' => 'date:Y-m-d', 'covers_until' => 'date:Y-m-d', 'void_at' => 'datetime', 'amount' => 'integer', 'gst' => 'integer', 'business_id' => 'integer'];

    /** What may be added up: not cancelled, and not from a test company. */
    public function scopeCounted(Builder $q): void
    {
        $q->whereNull('void_at')->whereIn('business_id', Business::where('is_test', false)->select('id'));
    }
}
