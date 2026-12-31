<?php

namespace App\Http\Controllers;

use App\Models\Lead;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** People who may become clients. */
class LeadController extends Controller
{
    public function index()
    {
        return Lead::with(['user:id,name', 'project:id,name'])->orderByRaw("CASE status WHEN 'won' THEN 1 WHEN 'lost' THEN 2 ELSE 0 END")->orderByRaw('next_on IS NULL')->orderBy('next_on')->orderByDesc('id')->limit(500)->get();
    }

    private function rules(Request $request, string $need): array
    {
        $ours = fn (string $table) => Rule::exists($table, 'id')->where('business_id', $request->user()->business_id);

        return ['name' => [$need, 'string', 'max:120'], 'phone' => ['nullable', 'string', 'max:20'], 'location' => ['nullable', 'string', 'max:160'], 'source' => ['sometimes', 'in:reference,site_board,phone,website,social,other'],
            'wants' => ['nullable', 'string', 'max:500'], 'value' => ['nullable', 'integer', 'between:0,900000000000000'], 'status' => ['sometimes', 'in:new,visited,quoted,won,lost'], 'next_on' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:4000'], 'user_id' => ['sometimes', 'nullable', $ours('users')], 'project_id' => ['sometimes', 'nullable', $ours('projects')]];
    }

    public function store(Request $request)
    {
        $lead = Lead::create($request->validate($this->rules($request, 'required')) + ['user_id' => $request->user()->id]);
        Audit::log('lead.added', $lead->name);

        return response()->json($lead->refresh()->load('user:id,name'), 201);
    }

    public function update(Request $request, int $id)
    {
        $lead = Lead::findOrFail($id);
        $lead->update($request->validate($this->rules($request, 'sometimes')));
        if ($lead->wasChanged('status')) {
            Audit::log("lead.{$lead->status}", $lead->name, $lead->project_id);
        }

        return $lead->load(['user:id,name', 'project:id,name']);
    }
}
