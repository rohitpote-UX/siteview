<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/** Gap-free running numbers per business: EXP-0001, REC-0001, PAY-0001, PO-0001. */
class Voucher
{
    public static function next(int $businessId, string $prefix): string
    {
        return DB::transaction(function () use ($businessId, $prefix) {
            $where = ['business_id' => $businessId, 'prefix' => $prefix];
            DB::table('counters')->insertOrIgnore($where + ['value' => 0]);
            $value = DB::table('counters')->where($where)->lockForUpdate()->value('value') + 1;
            DB::table('counters')->where($where)->update(['value' => $value]);

            return sprintf('%s-%04d', $prefix, $value);
        });
    }
}
