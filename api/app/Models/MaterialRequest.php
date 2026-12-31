<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBusiness;
use Illuminate\Database\Eloquent\Model;

class MaterialRequest extends Model
{
    use BelongsToBusiness;

    protected $guarded = ['id'];

    protected $casts = ['needed_by' => 'date:Y-m-d', 'expected_on' => 'date:Y-m-d', 'quantity' => 'float', 'received' => 'float', 'rate' => 'integer'];

    public function project()
    {
        return $this->belongsTo(Project::class);
    }

    public function material()
    {
        return $this->belongsTo(Material::class);
    }

    public function requester()
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function approver()
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function party()
    {
        return $this->belongsTo(Party::class);
    }

    /** Cheapest first. */
    public function quotes()
    {
        return $this->hasMany(SupplierQuote::class)->orderBy('rate');
    }
}
