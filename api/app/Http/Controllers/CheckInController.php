<?php

namespace App\Http\Controllers;

use App\Models\CheckIn;
use App\Models\Project;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Reaching and leaving a site. Where the person is gets recorded at that tap only, and only if they allow it. */
class CheckInController extends Controller
{
    /** Metres between two points. */
    public static function metres(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        $a = sin(deg2rad($lat2 - $lat1) / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin(deg2rad($lng2 - $lng1) / 2) ** 2;

        return (int) round(12742000 * asin(min(1, sqrt($a))));
    }

    /** My own, today. For the button on the home screen. */
    public function mine(Request $request)
    {
        return CheckIn::where('user_id', $request->user()->id)->whereDate('date', today())->get()->map(fn ($c) => $c->only('project_id', 'in_at', 'out_at'));
    }

    public function project(Request $request, Project $project)
    {
        $from = Carbon::parse($request->validate(['from' => ['sometimes', 'date']])['from'] ?? today()->subDays(13));

        return ['site' => $project->only('lat', 'lng'), 'rows' => CheckIn::with('user:id,name,role')->where('project_id', $project->id)->whereDate('date', '>=', $from)->orderByDesc('date')->orderBy('in_at')->limit(1000)->get()];
    }

    public function store(Request $request, Project $project)
    {
        $data = $request->validate(['way' => ['required', 'in:in,out'], 'at' => ['required', 'date'], 'lat' => ['nullable', 'numeric', 'between:-90,90', 'required_with:lng'], 'lng' => ['nullable', 'numeric', 'between:-180,180', 'required_with:lat']]);
        // The phone's own time, because an entry may arrive hours later. Not from the future, and not older than three days.
        $at = Carbon::parse($data['at'])->setTimezone(config('app.timezone'));
        abort_if($at->gt(now()->addMinutes(10)) || $at->lt(now()->subDays(3)), 422, 'Check the date and time on your phone.');
        $w = $data['way'];
        $row = CheckIn::where(['project_id' => $project->id, 'user_id' => $request->user()->id])->whereDate('date', $at)->lockForUpdate()->first() ?? new CheckIn(['project_id' => $project->id, 'user_id' => $request->user()->id, 'date' => $at->toDateString()]);
        abort_if($w === 'in' && $row->in_at, 422, 'You are already checked in here today.');
        abort_if($w === 'out' && ! $row->in_at, 422, 'Check in first.');
        abort_if($w === 'out' && $at->lt($row->in_at), 422, 'Check the date and time on your phone.');
        $lat = $data['lat'] ?? null;
        $lng = $data['lng'] ?? null;
        $row->fill(["{$w}_at" => $at, "{$w}_lat" => $lat, "{$w}_lng" => $lng, "{$w}_distance" => $lat !== null && $project->lat !== null ? self::metres($lat, $lng, $project->lat, $project->lng) : null])->save();

        return response()->json($row->only('project_id', 'in_at', 'out_at'), 201);
    }

    /** Where the site is, so a distance can be shown. */
    public function place(Request $request, Project $project)
    {
        $project->update($request->validate(['lat' => ['required', 'numeric', 'between:-90,90'], 'lng' => ['required', 'numeric', 'between:-180,180']]));
        Audit::log('project.place_set', $project->name, $project->id);

        return ['ok' => true];
    }
}
