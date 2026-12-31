<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use App\Services\Billing;
use App\Services\FileStore;
use Illuminate\Database\Eloquent\Model;

class Transaction extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'due_date' => 'date:Y-m-d', 'voided_at' => 'datetime', 'amount' => 'integer'];

    protected $hidden = ['bill_path'];

    protected $appends = ['bill_url'];

    public function getBillUrlAttribute(): ?string
    {
        return $this->bill_path ? FileStore::url('bill', $this->id) : null;
    }

    /** The only rows that may count towards any total, anywhere. */
    /** One row per thing to decide: an RA bill's retention and TDS follow its main entry. */
    public function scopeWhole($query)
    {
        return $query->where(fn ($q) => $q->whereNull('ra_bill_id')->orWhereNotIn('category', Billing::PARTS));
    }

    public function raBill()
    {
        return $this->belongsTo(RaBill::class);
    }

    public function cashBy()
    {
        return $this->belongsTo(User::class, 'cash_by');
    }

    public function scopeCounted($query)
    {
        return $query->where('approval', 'approved')->whereNull('voided_at');
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }

    public function party()
    {
        return $this->belongsTo(Party::class);
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function approver()
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function payments()
    {
        return $this->hasMany(Payment::class);
    }
}
