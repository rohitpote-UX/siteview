<?php

namespace App\Services;

use App\Models\StockMove;
use Illuminate\Support\Collection;

class Stock
{
    /** @return Collection rows of {project_id, material_id, balance, received, used} */
    public static function balances(Collection $projectIds): Collection
    {
        return StockMove::whereIn('project_id', $projectIds)
            ->selectRaw("project_id, material_id, SUM(quantity) balance,
                SUM(CASE WHEN type = 'receipt' THEN quantity ELSE 0 END) received,
                SUM(CASE WHEN type = 'issue' THEN -quantity ELSE 0 END) used,
                SUM(CASE WHEN type = 'damage' THEN -quantity ELSE 0 END) damaged")
            ->groupBy('project_id', 'material_id')->get()
            ->map(fn ($r) => ['project_id' => $r->project_id, 'material_id' => $r->material_id, 'balance' => round((float) $r->balance, 2),
                'received' => round((float) $r->received, 2), 'used' => round((float) $r->used, 2), 'damaged' => round((float) $r->damaged, 2)]);
    }

    public static function onHand(int $projectId, int $materialId): float
    {
        return round((float) StockMove::where('project_id', $projectId)->where('material_id', $materialId)->sum('quantity'), 2);
    }
}
