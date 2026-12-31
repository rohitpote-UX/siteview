<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

/** A quotation to a client (kind client) or a work order to a subcontractor (kind sub). */
class Contract extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['valid_until' => 'date:Y-m-d', 'retention_until' => 'date:Y-m-d', 'answered_at' => 'datetime', 'gst_rate' => 'float', 'retention_rate' => 'float', 'tds_rate' => 'float'];

    public function items()
    {
        return $this->hasMany(ContractItem::class)->orderBy('position')->orderBy('id');
    }

    public function bills()
    {
        return $this->hasMany(RaBill::class)->orderBy('number');
    }

    public function party()
    {
        return $this->belongsTo(Party::class);
    }

    public function project()
    {
        return $this->belongsTo(Project::class);
    }
}
