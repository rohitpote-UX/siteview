<?php

namespace App\Http\Controllers;

use App\Models\Material;
use App\Models\MaterialRequest;
use App\Models\Project;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Attention;
use App\Services\Audit;
use App\Services\Notify;
use App\Services\Stock;
use App\Services\Voucher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class MaterialController extends Controller
{
    private const WITH = ['material:id,name,unit', 'requester:id,name', 'approver:id,name', 'party:id,name'];

    /** Buying prices are for people who buy or keep accounts. */
    private function seesRates(User $user): bool
    {
        return $user->allowed('material.approve') || $user->allowed('finance.view');
    }

    /** Rates and supplier offers, for people who may see them. */
    private function show($requests, User $user)
    {
        if (! $this->seesRates($user)) {
            return $requests->makeHidden('rate');
        }

        return $user->business->has('supplier_quotes') ? $requests->load('quotes.party:id,name') : $requests;
    }

    public function catalogue(Request $request)
    {
        $rows = Material::orderBy('name')->get();

        return $this->seesRates($request->user()) ? $rows : $rows->makeHidden('last_rate');
    }

    public function storeMaterial(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('materials')->where('business_id', $request->user()->business_id)],
            'unit' => ['required', 'string', 'max:20'], 'category' => ['nullable', 'string', 'max:40'], 'min_stock' => ['sometimes', 'numeric', 'between:0,9999999'],
        ]);

        return response()->json(Material::create($data), 201);
    }

    /** Stock at every site, for the operations screen. */
    public function stock(Request $request)
    {
        $projects = Project::visibleTo($request->user())->where('status', '!=', 'completed')->get(['id', 'name']);
        $requests = MaterialRequest::with([...self::WITH, 'project:id,name'])->whereIn('project_id', $projects->pluck('id'))->whereIn('status', ['requested', 'approved', 'ordered'])->orderBy('needed_by')->get();

        return ['projects' => $projects, 'materials' => $this->catalogue($request), 'balances' => Stock::balances($projects->pluck('id')),
            'requests' => $this->show($requests, $request->user())];
    }

    public function project(Request $request, Project $project)
    {
        $requests = $project->materialRequests()->with(self::WITH)->orderByDesc('id')->limit(200)->get();

        return [
            'balances' => Stock::balances(collect([$project->id])),
            'requests' => $this->show($requests, $request->user()),
            'moves' => $project->stockMoves()->with(['material:id,name,unit', 'user:id,name'])->orderByDesc('date')->orderByDesc('id')->limit(100)->get(),
        ];
    }

    public function request(Request $request, Project $project)
    {
        $data = $request->validate([
            'material_id' => ['required', Rule::exists('materials', 'id')->where('business_id', $request->user()->business_id)],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:9999999'], 'needed_by' => ['nullable', 'date'], 'note' => ['nullable', 'string', 'max:200'],
        ]);
        $r = $project->materialRequests()->create($data + ['requested_by' => $request->user()->id, 'status' => 'requested']);
        Notify::team($project, 'material.approve', 'approvals', "material:{$r->id}", Notify::hint('Material is requested'), Notify::hint('{0} for {1}, asked by {2}.', $r->material->name, $project->name, $request->user()->name), '/approvals');

        return response()->json($r->load(self::WITH), 201);
    }

    public function decide(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['approve' => ['required', 'boolean']]);
        $r = $project->materialRequests()->lockForUpdate()->findOrFail($id);
        abort_if($r->status !== 'requested', 409, 'Someone has already decided this one.');
        $r->update(['status' => $data['approve'] ? 'approved' : 'rejected', 'approved_by' => $request->user()->id]);
        Audit::log("material.{$r->status}", $r->material->name, $project->id, ['quantity' => $r->quantity]);
        Notify::person($r->requested_by, $project, 'answers', "material:{$r->id}:{$r->status}", Notify::hint($data['approve'] ? 'Your material request was approved' : 'Your material request was not approved'),
            Notify::hint('{0}, {1}', $r->material->name, $project->name), "/projects/{$project->id}/materials");

        return $r->load(self::WITH);
    }

    public function order(Request $request, Project $project, int $id)
    {
        $data = $request->validate([
            'party_id' => ['required', Rule::exists('parties', 'id')->where('business_id', $request->user()->business_id)],
            'rate' => ['required', 'integer', 'min:1', 'max:100000000000'], 'expected_on' => ['required', 'date'], 'quantity' => ['sometimes', 'numeric', 'gt:0', 'max:9999999'],
        ]);
        $r = $project->materialRequests()->lockForUpdate()->findOrFail($id);
        abort_if($r->status !== 'approved', 422, 'Approve the request before ordering.');
        $r->update($data + ['status' => 'ordered', 'po_no' => Voucher::next($r->business_id, 'PO')]);
        $r->material->update(['last_rate' => $data['rate']]);
        Audit::log('material.ordered', $r->po_no, $project->id, ['rate' => $data['rate'], 'quantity' => $r->quantity]);

        return $r->load(self::WITH);
    }

    /** What one supplier would charge. A second answer from the same supplier replaces the first. */
    public function quote(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['party_id' => ['required', Rule::exists('parties', 'id')->where('business_id', $request->user()->business_id)],
            'rate' => ['required', 'integer', 'min:1', 'max:100000000000'], 'delivery_on' => ['nullable', 'date'], 'note' => ['nullable', 'string', 'max:200']]);
        $r = $project->materialRequests()->lockForUpdate()->findOrFail($id);
        abort_unless(in_array($r->status, ['requested', 'approved']), 422, 'This is already ordered.');
        $r->quotes()->updateOrCreate(['party_id' => $data['party_id']], ['rate' => $data['rate'], 'delivery_on' => $data['delivery_on'] ?? null, 'note' => $data['note'] ?? null, 'user_id' => $request->user()->id]);

        return response()->json($r->load([...self::WITH, 'quotes.party:id,name']), 201);
    }

    /**
     * One entry, every record: stock goes up, the order moves on, and the supplier's bill is raised
     * for the quantity that actually arrived. The bill still waits for approval.
     */
    public function receive(Request $request, Project $project, int $id)
    {
        $data = $request->validate(['quantity' => ['required', 'numeric', 'gt:0', 'max:9999999'], 'date' => ['required', 'date', 'before_or_equal:tomorrow'], 'note' => ['nullable', 'string', 'max:200']]);
        $r = $project->materialRequests()->lockForUpdate()->findOrFail($id);
        abort_if($r->status !== 'ordered', 422, 'Only an open order can be received.');
        $left = round($r->quantity - $r->received, 2);
        abort_if($data['quantity'] > $left, 422, 'Only '.$left.' '.$r->material->unit.' left on this order.');

        $project->stockMoves()->create(['material_id' => $r->material_id, 'material_request_id' => $r->id, 'user_id' => $request->user()->id,
            'type' => 'receipt', 'quantity' => $data['quantity'], 'note' => $data['note'] ?? $r->po_no, 'date' => $data['date']]);
        $received = round($r->received + $data['quantity'], 2);
        $r->update(['received' => $received, 'status' => $received >= $r->quantity ? 'received' : 'ordered']);

        // A company without the money part has nobody to approve a bill, so none is raised.
        $bill = ! $request->user()->business->has('money') ? null : Transaction::create([
            'project_id' => $project->id, 'party_id' => $r->party_id, 'type' => 'expense', 'category' => 'Materials',
            'description' => $r->material->name.', '.Attention::qty($data['quantity']).' '.$r->material->unit.' against '.$r->po_no,
            'amount' => max(1, (int) round($data['quantity'] * $r->rate)), 'date' => $data['date'], 'approval' => 'pending',
            'voucher_no' => Voucher::next($r->business_id, 'EXP'), 'created_by' => $request->user()->id, 'material_request_id' => $r->id,
        ]);
        Audit::log('material.received', $r->po_no, $project->id, ['quantity' => $data['quantity'], 'bill' => $bill?->voucher_no]);

        return ['request' => $this->seesRates($request->user()) ? $r->load(self::WITH) : $r->load(self::WITH)->makeHidden('rate'), 'bill_no' => $bill?->voucher_no, 'on_hand' => Stock::onHand($project->id, $r->material_id)];
    }

    public function move(Request $request, Project $project)
    {
        $data = $request->validate([
            'material_id' => ['required', Rule::exists('materials', 'id')->where('business_id', $request->user()->business_id)],
            'type' => ['required', 'in:issue,return,damage,transfer,adjust'], 'quantity' => ['required', 'numeric', 'max:9999999', $request->input('type') === 'adjust' ? 'min:0' : 'gt:0'],
            'to_project_id' => ['required_if:type,transfer', 'nullable', 'integer'], 'note' => ['nullable', 'string', 'max:200', 'required_if:type,damage,adjust'], 'date' => ['required', 'date', 'before_or_equal:tomorrow'],
        ]);
        // Serialise stock changes for this material so two issues cannot both take the last bag.
        Material::lockForUpdate()->find($data['material_id']);
        $onHand = Stock::onHand($project->id, $data['material_id']);
        $base = ['material_id' => $data['material_id'], 'user_id' => $request->user()->id, 'type' => $data['type'], 'note' => $data['note'] ?? null, 'date' => $data['date']];

        if ($data['type'] === 'adjust') {
            // Physical count: the user enters what is there, we record the difference.
            $project->stockMoves()->create($base + ['quantity' => round($data['quantity'] - $onHand, 2)]);
        } else {
            abort_if($data['type'] !== 'return' && $data['quantity'] > $onHand, 422, "Only {$onHand} in stock at this site.");
            if ($data['type'] === 'transfer') {
                $to = Project::visibleTo($request->user())->findOrFail($data['to_project_id']);
                abort_if($to->id === $project->id, 422, 'Choose a different site.');
                $to->stockMoves()->create(['note' => "From {$project->name}", 'quantity' => $data['quantity']] + $base);
                $base['note'] = "To {$to->name}";
            }
            $project->stockMoves()->create($base + ['quantity' => $data['type'] === 'return' ? $data['quantity'] : -$data['quantity']]);
        }
        Audit::log("stock.{$data['type']}", Material::find($data['material_id'])->name, $project->id, ['quantity' => $data['quantity'], 'before' => $onHand]);

        return response()->json(['on_hand' => Stock::onHand($project->id, $data['material_id'])], 201);
    }
}
