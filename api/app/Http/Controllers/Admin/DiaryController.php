<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Business;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** What we spoke about with a client, and when to call next. For our whole team, never for the client. Entries are not edited or deleted. */
class DiaryController extends Controller
{
    public function index(int $id)
    {
        $b = Business::findOrFail($id);

        return ['next_call_on' => $b->next_call_on?->toDateString(), 'notes' => DB::table('platform_notes as n')->leftJoin('platform_admins as a', 'a.id', '=', 'n.admin_id')->where('business_id', $id)
            ->orderByDesc('n.id')->limit(200)->get(['n.id', 'n.kind', 'n.body', 'n.next_on', 'n.created_at', 'a.name as admin'])
            ->map(fn ($n) => ['created_at' => Carbon::parse($n->created_at)->toIso8601String()] + (array) $n)];
    }

    /** Writing down a call settles the one that was due. Without a new date there is no next call. */
    public function store(Request $request, int $id)
    {
        $data = $request->validate(['ref' => ['required', 'uuid'], 'kind' => ['required', 'in:call,visit,message,note'], 'body' => ['required', 'string', 'max:3000'],
            'next_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today', 'before:2100-01-01']], ['next_on.after_or_equal' => 'The next call cannot be in the past.']);
        DB::transaction(function () use ($data, $id, $request) {
            $b = Business::lockForUpdate()->findOrFail($id);
            if (DB::table('platform_notes')->insertOrIgnore($data + ['next_on' => null, 'business_id' => $id, 'admin_id' => $request->user()->id, 'created_at' => now()])) {
                $b->update(['next_call_on' => $data['next_on'] ?? null]);
            }
        });

        return response()->json($this->index($id), 201);
    }
}
