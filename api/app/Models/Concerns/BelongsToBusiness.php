<?php

namespace App\Models\Concerns;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * Tenant isolation. While a user is signed in, every query on the model is limited to their business,
 * and new rows are stamped with it. This is the last line of defence behind the route checks.
 *
 * A platform admin is signed in without a business, so for them every query here finds nothing.
 */
trait BelongsToBusiness
{
    protected static function bootBelongsToBusiness(): void
    {
        static::addGlobalScope('business', function (Builder $query) {
            if (auth()->hasUser()) {
                $query->where($query->getModel()->getTable().'.business_id', auth()->user()->business_id);
            }
        });

        static::creating(function ($model) {
            if (auth()->user() instanceof User) {
                $model->business_id = auth()->user()->business_id;
            }
        });
    }
}
