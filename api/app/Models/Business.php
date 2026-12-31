<?php

namespace App\Models;

use App\Services\Features;
use Illuminate\Database\Eloquent\Model;

class Business extends Model
{
    protected $guarded = ['id'];

    /** Ours, not theirs. */
    protected $hidden = ['admin_note', 'price', 'price_every', 'is_test', 'plan_id', 'next_call_on'];

    protected $casts = ['bill_reading_at' => 'datetime', 'features' => 'array', 'stages' => 'array', 'ends_on' => 'date:Y-m-d', 'price' => 'integer', 'is_test' => 'boolean', 'plan_id' => 'integer', 'next_call_on' => 'date:Y-m-d'];

    public function features(): array
    {
        return Features::working($this->features);
    }

    public function has(string $feature): bool
    {
        return in_array($feature, $this->features(), true);
    }

    /** active, read_only or closed. A company whose time is up can still see and download everything. */
    public function state(): string
    {
        return ($this->status ?? 'active') === 'active' && $this->ends_on?->lt(today()) ? 'read_only' : ($this->status ?? 'active');
    }
}
