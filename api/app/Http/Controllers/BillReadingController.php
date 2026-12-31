<?php

namespace App\Http\Controllers;

use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Core\Exceptions\RateLimitException;
use App\Models\BillRead;
use App\Models\Business;
use App\Models\Project;
use App\Models\User;
use App\Services\Audit;
use App\Services\BillReader;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class BillReadingController extends Controller
{
    /** Readings the AI service charged for, or may have. A failed connection does not use up the month. */
    private static function used(int $businessId): int
    {
        return BillRead::where('business_id', $businessId)->where('created_at', '>=', now()->startOfMonth())->whereNotIn('status', ['failed', 'too_long'])->count();
    }

    private static function limit(Business $b): int
    {
        return $b->bill_limit ?? config('siteview.bill_reading.monthly_limit');
    }

    public function show(Request $request)
    {
        abort_unless($request->user()->role === 'owner', 403, 'Only the owner can change this.');
        $b = $request->user()->business;

        return ['ready' => BillReader::ready(), 'on' => $b->bill_reading_at !== null, 'since' => $b->bill_reading_at, 'by' => User::where('business_id', $b->id)->find($b->bill_reading_by)?->name,
            'used' => self::used($b->id), 'limit' => self::limit($b)];
    }

    /** The company's papers go to another company, so this is the owner's decision alone and it is written down. */
    public function agree(Request $request)
    {
        $user = $request->user();
        abort_unless($user->role === 'owner', 403, 'Only the owner can change this.');
        $on = $request->validate(['on' => ['required', 'boolean']])['on'];
        abort_if($on && ! BillReader::ready(), 422, 'Bill reading is not set up on this server yet.');
        $user->business->update(['bill_reading_at' => $on ? now() : null, 'bill_reading_by' => $on ? $user->id : null]);
        Audit::log($on ? 'bill_reading.on' : 'bill_reading.off', $user->business->name);

        return $this->show($request);
    }

    public function read(Request $request, Project $project, BillReader $reader)
    {
        $user = $request->user();
        abort_unless(BillReader::on($user->business), 422, 'Bill reading is not switched on for your company.');
        $request->validate(['bill' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:7000']]);

        // Take a place in the month first, so ten phones at once cannot pass the limit.
        $row = DB::transaction(function () use ($user, $project) {
            Business::whereKey($user->business_id)->lockForUpdate()->first();
            abort_if(self::used($user->business_id) >= self::limit($user->business), 422, "This month's bill readings are used up. Please fill in the bill by hand.");

            return BillRead::create(['project_id' => $project->id, 'user_id' => $user->id, 'status' => 'started']);
        });

        set_time_limit(100);
        try {
            $r = $reader->read($request->file('bill')->getContent(), $request->file('bill')->getMimeType());
        } catch (RateLimitException) {
            $row->update(['status' => 'failed']);
            abort(422, 'Bill reading is busy. Try again in a minute, or fill it in by hand.');
        } catch (APIConnectionException|APIStatusException $e) {
            $row->update(['status' => 'failed']);
            // The kind of error only. The message could repeat part of the bill.
            Log::error('Bill reading failed', ['error' => $e::class, 'status' => $e instanceof APIStatusException ? $e->status : null]);
            abort(422, 'The bill could not be read just now. Please fill it in by hand.');
        }
        $row->update(['status' => $r['status'], 'input_tokens' => $r['in'], 'output_tokens' => $r['out']]);
        abort_if($r['status'] === 'too_long', 422, 'This PDF is too long to read. Send only the pages with the bill.');
        abort_if($r['status'] === 'not_a_bill', 422, 'This does not look like a bill. Try another photo, or fill it in by hand.');
        abort_if(! $r['bill'], 422, 'The bill could not be read. Try a clearer photo, or fill it in by hand.');

        return $r['bill'] + ['party_id' => BillReader::party($r['bill']['supplier'], $r['bill']['gstin'])?->id];
    }
}
