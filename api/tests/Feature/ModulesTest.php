<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\Checklist;
use App\Models\Contract;
use App\Models\Machine;
use App\Models\Material;
use App\Models\Party;
use App\Models\Project;
use App\Models\User;
use App\Services\Features;
use App\Services\Ledger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The optional modules, all switched on. */
class ModulesTest extends TestCase
{
    use RefreshDatabase;

    private Business $biz;

    private User $owner;

    private int $pid;

    private int $sub;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->biz = Business::create(['name' => 'A', 'features' => array_keys(Features::all())]);
        $this->owner = $this->user('owner');
        $this->pid = $this->as($this->owner)->postJson('/api/projects', ['name' => 'One', 'start_date' => today()->subDays(50)->toDateString(), 'due_date' => today()->addDays(50)->toDateString(), 'budget' => 10_000_000_00])->json('id');
        $this->sub = Party::create(['name' => 'Tile team', 'type' => 'contractor'])->id;
    }

    private function user(string $role, ?Business $biz = null, bool $here = false): User
    {
        $u = User::create(['business_id' => ($biz ?? $this->biz)->id, 'name' => ucfirst($role), 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => $role, 'is_active' => true]);
        $u->projects()->sync($here ? [$this->pid] : []);

        return $u;
    }

    private function as(User $u): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($u, 'sanctum');
    }

    private function url(string $path): string
    {
        return "/api/projects/{$this->pid}/{$path}";
    }

    private function money(): array
    {
        return Ledger::forProjects(Project::whereKey($this->pid)->get())[$this->pid];
    }

    private function paper(string $kind, array $extra = []): array
    {
        return $extra + ['kind' => $kind, 'title' => 'Tiles', 'party_id' => $kind === 'sub' ? $this->sub : null, 'gst_rate' => 18, 'retention_rate' => 5, 'tds_rate' => 1,
            'items' => [['description' => 'Floor tiles', 'unit' => 'sq ft', 'quantity' => 1000, 'rate' => 100_00], ['description' => 'Skirting', 'unit' => 'ft', 'quantity' => 200, 'rate' => 50_00]]];
    }

    private function workOrder(): array
    {
        $c = $this->as($this->owner)->postJson($this->url('contracts'), $this->paper('sub'))->assertCreated()->json();

        return $this->postJson($this->url("contracts/{$c['id']}/status"), ['to' => 'accepted'])->assertOk()->json();
    }

    public function test_work_order_bills_add_up_everywhere(): void
    {
        $c = $this->workOrder();
        $this->assertSame([110_000_00, 19_800_00, 129_800_00], [$c['value'], $c['gst'], $c['total']]);
        $this->assertSame(129_800_00, $this->money()['committed']);

        // An accountant measures the work, the owner approves.
        $acc = $this->user('accountant');
        $line = fn ($q) => ['date' => today()->toDateString(), 'items' => [['id' => $c['items'][0]['id'], 'quantity' => $q]]];
        $this->as($acc)->postJson($this->url("contracts/{$c['id']}/bills"), $line(1000.5))->assertUnprocessable();
        $b = $this->postJson($this->url("contracts/{$c['id']}/bills"), $line(400))->assertCreated()->json('bills.0');
        // 40,000 of work: +7,200 GST, -2,000 retention, -400 TDS.
        $this->assertSame([40_000_00, 7_200_00, 2_000_00, 400_00, 44_800_00, 'pending'], [$b['gross'], $b['gst'], $b['retention'], $b['tds'], $b['net'], $b['status']]);
        $this->postJson($this->url("contracts/{$c['id']}/bills"), $line(601))->assertUnprocessable();
        $this->assertSame(0, $this->money()['recorded']);

        $list = $this->as($this->owner)->getJson('/api/approvals')->assertJsonCount(1, 'bills')->json('bills');
        $this->assertSame(1, collect($this->getJson('/api/dashboard')->json('attention'))->where('type', 'approval')->count());
        $this->postJson($this->url("transactions/{$list[0]['id']}/decide"), ['approve' => true])->assertOk();
        $m = $this->money();
        $this->assertSame([47_200_00, 82_600_00, 0], [$m['recorded'], $m['committed'], $m['pending']]);
        // TDS goes to the government, so the contractor is owed the net and the retention.
        $this->assertSame(46_800_00, $this->getJson("/api/parties/{$this->sub}")->json('balance'));

        // No part of the bill can be voided alone, and not while money is paid against it.
        $this->postJson($this->url("transactions/{$list[0]['id']}/void"), ['reason' => 'x'])->assertUnprocessable();
        $paid = $this->postJson($this->url("transactions/{$list[0]['id']}/payments"), ['amount' => 100, 'method' => 'upi', 'date' => today()->toDateString()])->assertOk()->json('payments.0.id');
        $this->postJson($this->url("contracts/{$c['id']}/bills/{$b['id']}/void"), ['reason' => 'x'])->assertUnprocessable();
        $this->postJson($this->url("payments/{$paid}/void"), ['reason' => 'x'])->assertOk();
        $this->postJson($this->url("contracts/{$c['id']}/bills/{$b['id']}/void"), ['reason' => 'x'])->assertOk()->assertJsonPath('items.0.measured', 0);
        $m = $this->money();
        $this->assertSame([0, 129_800_00], [$m['recorded'], $m['committed']]);
        $next = $this->postJson($this->url("contracts/{$c['id']}/bills"), $line(1000))->assertCreated()->json('bills');
        $this->assertSame([2, 'approved'], [$next[1]['number'], $next[1]['status']]);
    }

    public function test_only_the_right_people_see_contracts(): void
    {
        $c = $this->workOrder();
        $q = $this->as($this->owner)->postJson($this->url('contracts'), $this->paper('client'))->json();
        $this->as($this->user('supervisor', here: true))->getJson($this->url('contracts'))->assertForbidden();
        $spy = $this->user('owner', Business::create(['name' => 'B', 'features' => array_keys(Features::all())]));
        $this->as($spy)->getJson($this->url("contracts/{$c['id']}"))->assertNotFound();
        // Someone who may see costs but not client money sees work orders only.
        $eng = $this->user('engineer', here: true);
        $eng->update(['permission_overrides' => ['finance.view' => true, 'income.view' => false]]);
        $this->as($eng)->getJson($this->url('contracts'))->assertOk()->assertJsonCount(1)->assertJsonPath('0.kind', 'sub');
        $this->getJson($this->url("contracts/{$q['id']}"))->assertNotFound();
        $this->postJson($this->url("contracts/{$c['id']}/status"), ['to' => 'closed'])->assertForbidden();
        // One feature off hides that side only.
        $this->biz->update(['features' => array_values(array_diff(array_keys(Features::all()), ['subcontracts']))]);
        $this->as($this->owner->fresh())->getJson($this->url('contracts'))->assertJsonCount(1)->assertJsonPath('0.kind', 'client');
        $this->getJson($this->url("contracts/{$c['id']}"))->assertNotFound();
    }

    public function test_quotation_from_draft_to_client_bill(): void
    {
        $client = $this->user('client', here: true);
        $q = $this->as($this->owner)->postJson($this->url('contracts'), $this->paper('client', ['tds_rate' => 0, 'retention_rate' => 0]))->assertCreated()->json();
        $portal = "/api/portal/projects/{$this->pid}";
        $this->as($client)->getJson($portal)->assertJsonCount(0, 'quotes');
        $this->postJson("{$portal}/quotes/{$q['id']}", ['approve' => true])->assertNotFound();
        $bill = ['date' => today()->toDateString(), 'items' => [['id' => $q['items'][0]['id'], 'quantity' => 500]]];
        $this->as($this->owner)->postJson($this->url("contracts/{$q['id']}/bills"), $bill)->assertUnprocessable();
        $this->postJson($this->url("contracts/{$q['id']}/status"), ['to' => 'sent'])->assertOk();
        $this->putJson($this->url("contracts/{$q['id']}"), $this->paper('client'))->assertUnprocessable();

        $shown = $this->as($client)->getJson($portal)->assertJsonCount(1, 'quotes')->assertJsonPath('quotes.0.total', 129_800_00)->json('quotes.0');
        $this->assertArrayNotHasKey('billed', $shown);
        $this->postJson("{$portal}/quotes/{$q['id']}", ['approve' => true])->assertOk();
        $this->postJson("{$portal}/quotes/{$q['id']}", ['approve' => false])->assertConflict();
        $this->assertSame(129_800_00, Project::find($this->pid)->contract_amount);

        $this->as($this->owner)->postJson($this->url("contracts/{$q['id']}/bills"), $bill)->assertCreated();
        $this->assertSame([59_000_00, 0], [$this->money()['billed'], $this->money()['recorded']]);
        // Extra work is a second quotation, and it adds to the contract value.
        $x = $this->postJson($this->url('contracts'), $this->paper('client'))->json('id');
        $this->postJson($this->url("contracts/{$x}/status"), ['to' => 'sent']);
        $this->postJson($this->url("contracts/{$x}/status"), ['to' => 'accepted'])->assertOk();
        $this->assertSame(259_600_00, Project::find($this->pid)->contract_amount);
        // A value somebody typed is never overwritten.
        Project::find($this->pid)->update(['contract_amount' => 1]);
        $y = $this->postJson($this->url('contracts'), $this->paper('client'))->json('id');
        $this->postJson($this->url("contracts/{$y}/status"), ['to' => 'sent']);
        $this->postJson($this->url("contracts/{$y}/status"), ['to' => 'accepted'])->assertOk();
        $this->assertSame(1, Project::find($this->pid)->contract_amount);
    }

    public function test_an_old_quotation_cannot_be_accepted(): void
    {
        $client = $this->user('client', here: true);
        $q = $this->as($this->owner)->postJson($this->url('contracts'), $this->paper('client', ['valid_until' => today()->subDay()->toDateString()]))->json('id');
        $this->postJson($this->url("contracts/{$q}/status"), ['to' => 'sent']);
        $this->as($client)->postJson("/api/portal/projects/{$this->pid}/quotes/{$q}", ['approve' => true])->assertUnprocessable();
        $this->assertSame('sent', Contract::find($q)->status);
    }

    public function test_site_cash_balance(): void
    {
        $sup = $this->user('supervisor', here: true);
        $other = $this->user('engineer', here: true);
        $today = today()->toDateString();
        $this->as($this->owner)->postJson('/api/cash', ['user_id' => $sup->id, 'kind' => 'give', 'amount' => 10_000_00, 'date' => $today])->assertCreated();
        $this->as($sup)->postJson('/api/cash', ['user_id' => $sup->id, 'kind' => 'give', 'amount' => 1, 'date' => $today])->assertForbidden();
        $bill = ['type' => 'expense', 'category' => 'Transport', 'amount' => 3_000_00, 'date' => $today];
        $this->postJson($this->url('transactions'), $bill + ['cash_by' => $other->id])->assertForbidden();
        $id = $this->postJson($this->url('transactions'), $bill + ['cash_by' => $sup->id])->assertCreated()->assertJsonPath('status', 'pending')->json('id');
        $balance = fn () => collect($this->as($sup)->getJson('/api/cash')->assertOk()->assertJsonCount(1, 'people')->json('people'))->first()['balance'];
        $this->assertSame(7_000_00, $balance());

        $this->as($this->owner)->postJson($this->url("transactions/{$id}/decide"), ['approve' => true])->assertOk()->assertJsonPath('status', 'paid');
        $this->assertSame(7_000_00, $balance());
        $this->assertSame([3_000_00, 3_000_00], [$this->money()['recorded'], $this->money()['paid']]);
        $this->as($this->owner)->postJson('/api/cash', ['user_id' => $sup->id, 'kind' => 'return', 'amount' => 7_000_01, 'date' => $today])->assertUnprocessable();
        $pay = $this->getJson($this->url('money'))->json('transactions.0.payments.0.id');
        $this->postJson($this->url("payments/{$pay}/void"), ['reason' => 'x'])->assertUnprocessable();
        $this->postJson($this->url("transactions/{$id}/void"), ['reason' => 'wrong'])->assertOk();
        $this->assertSame(10_000_00, $balance());
        $this->assertSame([0, 0], [$this->money()['recorded'], $this->money()['paid']]);
    }

    public function test_machine_hours_become_one_hire_bill(): void
    {
        $m = $this->as($this->owner)->postJson('/api/machines', ['name' => 'JCB', 'hired' => true, 'party_id' => $this->sub, 'unit' => 'hour', 'rate' => 1_200_00, 'project_id' => $this->pid, 'return_on' => today()->toDateString()])->assertCreated()->json('id');
        $sup = $this->user('supervisor', here: true);
        $log = ['machine_id' => $m, 'date' => today()->toDateString(), 'quantity' => 6.5, 'diesel' => 40];
        $this->as($sup)->postJson($this->url('machine-logs'), $log)->assertCreated();
        $this->postJson($this->url('machine-logs'), ['quantity' => 25] + $log)->assertUnprocessable();
        $wrong = $this->postJson($this->url('machine-logs'), ['quantity' => 2] + $log)->json('id');
        $this->postJson($this->url("machine-logs/{$wrong}/void"))->assertOk();
        $page = $this->getJson($this->url('machines'))->assertOk()->json();
        $this->assertArrayNotHasKey('rate', $page['machines'][0]);
        $this->assertArrayNotHasKey('amount', $page['logs'][0]);
        $this->postJson($this->url("machines/{$m}/bill"))->assertForbidden();

        $this->as($this->owner)->postJson($this->url("machines/{$m}/bill"))->assertCreated();
        $this->assertSame(7_800_00, $this->money()['recorded']);
        $this->postJson($this->url("machines/{$m}/bill"))->assertUnprocessable();
        $this->assertContains('JCB should go back', array_column($this->getJson('/api/dashboard')->json('attention'), 'title'));
        // Voiding the bill frees the hours.
        $t = $this->getJson($this->url('money'))->json('transactions.0.id');
        $this->postJson($this->url("transactions/{$t}/void"), ['reason' => 'x'])->assertOk();
        $this->assertSame(6.5, (float) $this->getJson($this->url('machines'))->json('machines.0.unbilled'));
    }

    public function test_a_failed_check_becomes_an_issue_and_keeps_its_questions(): void
    {
        $list = $this->as($this->owner)->postJson('/api/checklists', ['name' => 'Slab', 'kind' => 'safety', 'items' => ['Props firm', 'Steel right']])->assertCreated()->json('id');
        $sup = $this->user('supervisor', here: true);
        $this->as($sup)->postJson('/api/checklists', ['name' => 'x', 'kind' => 'safety', 'items' => ['a']])->assertForbidden();
        $answers = json_encode([['q' => 'Props firm', 'a' => 'no', 'note' => 'Two loose'], ['q' => 'Steel right', 'a' => 'yes']]);
        $this->postJson($this->url('checks'), ['checklist_id' => $list, 'answers' => $answers, 'date' => today()->toDateString(), 'location' => 'Floor 2'])->assertCreated()->assertJsonPath('passed', false);
        $this->postJson($this->url('checks'), ['checklist_id' => $list, 'answers' => json_encode([['q' => 'Props firm', 'a' => 'maybe']]), 'date' => today()->toDateString()])->assertUnprocessable();
        $this->getJson($this->url('issues'))->assertJsonCount(1)->assertJsonPath('0.title', 'Not passed: Props firm')->assertJsonPath('0.location', 'Floor 2')->assertJsonPath('0.severity', 'high');
        $this->as($this->owner)->patchJson("/api/checklists/{$list}", ['items' => ['New question']])->assertOk();
        $this->getJson($this->url('checks'))->assertJsonPath('0.answers.0.q', 'Props firm');
        $foreign = Checklist::withoutGlobalScopes()->create(['business_id' => Business::create(['name' => 'B'])->id, 'name' => 'F', 'kind' => 'safety', 'items' => ['x']]);
        \DB::table('checklists')->where('id', $foreign->id)->update(['business_id' => Business::where('name', 'B')->value('id')]);
        $this->postJson($this->url('checks'), ['checklist_id' => $foreign->id, 'answers' => $answers, 'date' => today()->toDateString()])->assertNotFound();
    }

    public function test_snags_have_a_person_and_a_date(): void
    {
        $eng = $this->user('engineer', here: true);
        $client = $this->user('client', here: true);
        $snag = ['title' => 'Paint patch', 'kind' => 'snag', 'severity' => 'low', 'location' => 'Hall', 'assignee_id' => $eng->id, 'due_date' => today()->subDay()->toDateString()];
        $this->as($this->owner)->postJson($this->url('issues'), ['assignee_id' => $client->id] + $snag)->assertUnprocessable();
        $id = $this->postJson($this->url('issues'), $snag)->assertCreated()->assertJsonPath('assignee.name', 'Engineer')->json('id');
        $this->assertContains('1 snag is late', array_column($this->as($eng)->getJson('/api/dashboard')->json('attention'), 'title'));
        $this->patchJson($this->url("issues/{$id}"), ['due_date' => today()->addDay()->toDateString()])->assertOk()->assertJsonPath('status', 'open');
        $this->assertNotContains('1 snag is late', array_column($this->getJson('/api/dashboard')->json('attention'), 'title'));
    }

    public function test_check_in_distance_and_order(): void
    {
        $sup = $this->user('supervisor', here: true);
        $this->as($this->owner)->putJson($this->url('place'), ['lat' => 18.5204, 'lng' => 73.8567])->assertOk();
        $this->as($sup)->postJson($this->url('check-ins'), ['way' => 'out', 'at' => now()->toIso8601String()])->assertUnprocessable();
        $this->postJson($this->url('check-ins'), ['way' => 'in', 'at' => now()->addDay()->toIso8601String()])->assertUnprocessable();
        $this->postJson($this->url('check-ins'), ['way' => 'in', 'at' => now()->toIso8601String(), 'lat' => 18.5214, 'lng' => 73.8567])->assertCreated();
        $this->postJson($this->url('check-ins'), ['way' => 'in', 'at' => now()->toIso8601String()])->assertUnprocessable();
        $this->postJson($this->url('check-ins'), ['way' => 'out', 'at' => now()->toIso8601String()])->assertCreated();
        $this->getJson($this->url('check-ins'))->assertForbidden();
        $row = $this->as($this->owner)->getJson($this->url('check-ins'))->assertOk()->json('rows.0');
        $this->assertEqualsWithDelta(111, $row['in_distance'], 2);
        $this->assertNull($row['out_distance']);
    }

    public function test_supplier_rates_and_choices_and_leads(): void
    {
        $mat = Material::create(['name' => 'Cement', 'unit' => 'bag']);
        $r = $this->as($this->owner)->postJson($this->url('material-requests'), ['material_id' => $mat->id, 'quantity' => 100])->json('id');
        $two = Party::create(['name' => 'Two', 'type' => 'supplier'])->id;
        foreach ([[$this->sub, 390_00], [$two, 370_00], [$this->sub, 365_00]] as [$p, $rate]) {
            $this->postJson($this->url("material-requests/{$r}/quotes"), ['party_id' => $p, 'rate' => $rate])->assertCreated();
        }
        $this->assertSame([365_00, 370_00], array_column($this->getJson($this->url('materials'))->json('requests.0.quotes'), 'rate'));
        $sup = $this->user('supervisor', here: true);
        $this->assertArrayNotHasKey('quotes', $this->as($sup)->getJson($this->url('materials'))->json('requests.0'));

        $client = $this->user('client', here: true);
        $d = $this->as($this->owner)->postJson($this->url('client/decisions'), ['title' => 'Kitchen top', 'options' => [['name' => 'Granite', 'cost_impact' => 0], ['name' => 'Quartz', 'cost_impact' => 25_000_00]]])->assertCreated()->json('id');
        $say = "/api/portal/projects/{$this->pid}/decisions/{$d}";
        $this->as($client)->postJson($say, ['approve' => true])->assertUnprocessable();
        $this->postJson($say, ['approve' => true, 'chosen' => 'Gold'])->assertUnprocessable();
        $this->postJson($say, ['approve' => true, 'chosen' => 'Quartz'])->assertOk()->assertJsonPath('cost_impact', 25_000_00)->assertJsonPath('chosen', 'Quartz');

        $lead = $this->as($this->owner)->postJson('/api/leads', ['name' => 'Kale', 'next_on' => today()->toDateString()])->assertCreated()->json('id');
        $this->getJson('/api/dashboard')->assertJsonPath('leads_due', 1);
        $this->patchJson("/api/leads/{$lead}", ['status' => 'won'])->assertOk();
        $this->getJson('/api/dashboard')->assertJsonPath('leads_due', 0);
        $this->as($sup)->getJson('/api/leads')->assertForbidden();
    }

    public function test_another_company_reaches_none_of_it(): void
    {
        $c = $this->workOrder();
        $machine = Machine::create(['name' => 'JCB', 'unit' => 'hour'])->id;
        $lead = $this->postJson('/api/leads', ['name' => 'Kale'])->json('id');
        $cash = $this->postJson('/api/cash', ['user_id' => $this->owner->id, 'kind' => 'give', 'amount' => 5, 'date' => today()->toDateString()])->assertCreated();
        $spy = $this->user('owner', Business::create(['name' => 'B', 'features' => array_keys(Features::all())]));
        $this->as($spy);
        foreach (['contracts', "contracts/{$c['id']}", 'machines', 'checks', 'check-ins'] as $path) {
            $this->getJson($this->url($path))->assertNotFound();
        }
        foreach (['machines', 'leads'] as $path) {
            $this->getJson("/api/{$path}")->assertOk()->assertExactJson([]);
        }
        $this->getJson('/api/cash')->assertJsonCount(0, 'moves')->assertJsonCount(1, 'people');
        $this->patchJson("/api/leads/{$lead}", ['name' => 'x'])->assertNotFound();
        $this->patchJson("/api/machines/{$machine}", ['name' => 'x'])->assertNotFound();
        $this->postJson('/api/cash', ['user_id' => $this->owner->id, 'kind' => 'give', 'amount' => 5, 'date' => today()->toDateString()])->assertUnprocessable();
        $this->postJson('/api/machines', ['name' => 'M', 'hired' => true, 'unit' => 'day', 'party_id' => $this->sub])->assertUnprocessable();
        $this->assertStringNotContainsString('Tile team', $this->get('/api/export')->assertOk()->streamedContent());
    }
}
