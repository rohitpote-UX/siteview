<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

/** A running account bill: what was measured since the last one. */
class RaBill extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['date' => 'date:Y-m-d', 'due_date' => 'date:Y-m-d', 'gross' => 'integer', 'gst' => 'integer', 'retention' => 'integer', 'tds' => 'integer'];

    public function items()
    {
        return $this->hasMany(RaBillItem::class);
    }

    public function contract()
    {
        return $this->belongsTo(Contract::class);
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function transactions()
    {
        return $this->hasMany(Transaction::class);
    }
}
