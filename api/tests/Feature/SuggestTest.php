<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\Material;
use App\Models\User;
use App\Models\Worker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Suggestions may only ever repeat what this person is already allowed to see. */
class SuggestTest extends TestCase
{
    use RefreshDatabase;

    private Business $biz;

    private User $owner;

    private int $pid;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->biz = Business::create(['name' => 'A']);
        $this->owner = $this->user('owner');
        $this->pid = $this->project($this->owner, 'One');
    }

    private function user(string $role, array $projects = [], ?Business $biz = null, array $extra = []): User
    {
        $u = User::create($extra + ['business_id' => ($biz ?? $this->biz)->id, 'name' => ucfirst($role), 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => $role, 'is_active' => true]);
        $u->projects()->sync($projects);

        return $u;
    }

    private function as(User $u): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($u, 'sanctum');
    }

    private function project(User $by, string $name): int
    {
        return $this->as($by)->postJson('/api/projects', ['name' => $name, 'start_date' => today()->subDays(50)->toDateString(), 'due_date' => today()->addDays(50)->toDateString(), 'budget' => 10_000_00, 'contract_amount' => 20_000_00])->assertCreated()->json('id');
    }

    private function bill(User $by, int $amount, array $extra = [])
    {
        return $this->as($by)->postJson("/api/projects/{$this->pid}/transactions", $extra + ['type' => 'expense', 'category' => 'Fuel', 'amount' => $amount, 'date' => today()->toDateString()])->assertCreated();
    }

    public function test_suggestions_stay_inside_the_company_and_the_project(): void
    {
        $spy = $this->user('owner', [], Business::create(['name' => 'B']));
        $outsider = $this->user('supervisor');
        $client = $this->user('client', [$this->pid]);
        $this->as($spy)->getJson("/api/projects/{$this->pid}/suggest")->assertNotFound();
        $this->as($outsider)->getJson("/api/projects/{$this->pid}/suggest")->assertNotFound();
        $this->as($client)->getJson("/api/projects/{$this->pid}/suggest")->assertForbidden();
        $this->as($client)->getJson('/api/assistant')->assertForbidden();
        $this->as($spy)->getJson('/api/assistant')->assertOk()->assertJsonPath('items', []);
    }

    public function test_each_role_gets_only_its_own_kind_of_help(): void
    {
        $keys = fn (User $u) => collect($this->as($u)->getJson("/api/projects/{$this->pid}/suggest")->assertOk()->json())->keys()->sort()->values()->all();
        $this->assertSame(['attendance', 'bills', 'day', 'materials', 'report'], collect($this->markOnce())->pipe(fn () => $keys($this->user('supervisor', [$this->pid]))));
        $this->assertSame(['day', 'materials'], $keys($this->user('storekeeper', [$this->pid])));
        $this->assertSame(['bills', 'day'], $keys($this->user('accountant')));
    }

    private function markOnce(): array
    {
        $w = Worker::create(['business_id' => $this->biz->id, 'name' => 'Ramesh', 'skill' => 'Mason', 'daily_wage' => 900_00]);
        $gone = Worker::create(['business_id' => $this->biz->id, 'name' => 'Left', 'skill' => 'Mason', 'daily_wage' => 900_00]);
        $this->as($this->owner)->postJson("/api/projects/{$this->pid}/attendance", ['date' => today()->subDay()->toDateString(),
            'entries' => [['worker_id' => $w->id, 'status' => 'present'], ['worker_id' => $gone->id, 'status' => 'present']], 'headcounts' => [['skill' => 'Helper', 'count' => 6]]])->assertSuccessful();
        $gone->update(['is_active' => false]);

        return [$w->id];
    }

    public function test_a_supervisor_never_learns_bills_they_did_not_enter(): void
    {
        $sup = $this->user('supervisor', [$this->pid]);
        $this->bill($this->owner, 777_00);
        $this->bill($this->owner, 777_00);
        $res = $this->as($sup)->getJson("/api/projects/{$this->pid}/suggest")->assertOk();
        $this->assertSame([], $res->json('bills.regular'));
        $this->assertSame([], $res->json('bills.recent'));
        $this->assertStringNotContainsString('777', $res->getContent());

        $this->bill($sup, 500_00);
        $this->bill($sup, 550_00);
        $this->as($sup)->getJson("/api/projects/{$this->pid}/suggest")->assertJsonCount(1, 'bills.regular')->assertJsonPath('bills.regular.0.amount', 550_00);
    }

    public function test_yesterday_becomes_todays_draft(): void
    {
        [$worker] = $this->markOnce();
        $sup = $this->user('supervisor', [$this->pid]);
        $this->as($sup)->postJson("/api/projects/{$this->pid}/reports", ['date' => today()->subDay()->toDateString(), 'work_done' => 'East wall', 'next_plan' => "Start plaster.\nClean the slab"])->assertSuccessful();

        $s = $this->as($sup)->getJson("/api/projects/{$this->pid}/suggest")->assertOk();
        $s->assertJsonPath('attendance.workers', [$worker])->assertJsonPath('attendance.headcounts.0.count', 6)->assertJsonPath('attendance.marked_today', false);
        // A plan is offered as a plan. It is never listed as finished work.
        $s->assertJsonPath('report.done', [])->assertJsonPath('report.planned.0.v.0', 'Start plaster.')->assertJsonPath('report.planned.1.v.0', 'Clean the slab');

        $items = collect($this->as($sup)->getJson('/api/assistant')->assertOk()->json('items'));
        $this->assertSame(['attendance', 'report'], $items->pluck('do')->all());
        $this->assertSame([7], $items[0]['title']['v']);

        // Once Ramesh is marked at another site today, he is not offered here.
        $two = $this->project($this->owner, 'Two');
        $this->as($this->owner)->postJson("/api/projects/$two/attendance", ['date' => today()->toDateString(), 'entries' => [['worker_id' => $worker, 'status' => 'present']]])->assertSuccessful();
        $this->as($sup)->getJson("/api/projects/{$this->pid}/suggest")->assertJsonPath('attendance.workers', []);

        $this->as($sup)->postJson("/api/projects/{$this->pid}/reports", ['date' => today()->toDateString(), 'work_done' => 'Plaster'])->assertSuccessful();
        $this->assertSame(['attendance'], collect($this->as($sup)->getJson('/api/assistant')->json('items'))->pluck('do')->all());
        // The owner is not on site, so is not asked for either.
        $this->assertNotContains('attendance', collect($this->as($this->owner)->getJson('/api/assistant')->json('items'))->pluck('do'));
    }

    public function test_low_stock_is_offered_until_it_is_asked_for(): void
    {
        $m = Material::create(['business_id' => $this->biz->id, 'name' => 'Cement', 'unit' => 'bags', 'min_stock' => 10]);
        $url = "/api/projects/{$this->pid}";
        $ask = fn () => $this->as($this->owner)->postJson("$url/material-requests", ['material_id' => $m->id, 'quantity' => 40])->assertCreated()->json('id');
        $id = $ask();
        $this->as($this->owner)->getJson("$url/suggest")->assertJsonPath('materials.now', []);
        $this->as($this->owner)->postJson("$url/material-requests/$id/decide", ['approve' => false])->assertSuccessful();
        $this->as($this->owner)->postJson("$url/stock-moves", ['material_id' => $m->id, 'type' => 'adjust', 'quantity' => 4, 'note' => 'Count', 'date' => today()->toDateString()])->assertSuccessful();
        $this->as($this->owner)->getJson("$url/suggest")->assertJsonPath('materials.now.0.why.v', [4, 'bags', 10]);
        $ask();
        $this->as($this->owner)->getJson("$url/suggest")->assertJsonPath('materials.now', [])->assertJsonPath("materials.usual.{$m->id}", 40);
    }

    public function test_approver_is_warned_about_a_repeated_bill_and_the_budget(): void
    {
        $sup = $this->user('supervisor', [$this->pid]);
        $this->bill($sup, 6_000_00);
        $this->bill($sup, 6_000_00);
        $this->bill($sup, 11_000_00);
        $checks = collect($this->as($this->owner)->getJson('/api/approvals')->assertOk()->json('bills'))->map(fn ($b) => collect($b['checks'])->pluck('t')->all());
        $this->assertContains('Same amount as {0} on {1}. Is this entered twice?', $checks[0]);
        $this->assertNotContains('This site will be {0} over budget', $checks[0]);
        $this->assertContains('This site will be {0} over budget', $checks[2]);
        // Someone who may approve but not see finances gets no figures.
        $clerk = $this->user('supervisor', [$this->pid], null, ['permission_overrides' => ['finance.approve' => true]]);
        $this->as($clerk)->getJson('/api/approvals')->assertOk()->assertJsonPath('bills.2.checks', []);
    }

    public function test_client_draft_carries_finished_work_only(): void
    {
        $sup = $this->user('supervisor', [$this->pid]);
        $this->as($sup)->postJson("/api/projects/{$this->pid}/reports", ['date' => today()->toDateString(), 'work_done' => 'First slab poured', 'blockers' => 'Supplier unpaid'])->assertSuccessful();
        $res = $this->as($this->owner)->getJson("/api/projects/{$this->pid}/suggest");
        $res->assertJsonPath('update', ['First slab poured']);
        $this->as($sup)->getJson("/api/projects/{$this->pid}/suggest")->assertJsonMissingPath('update');
    }

    public function test_task_ideas_come_from_the_open_stage(): void
    {
        $s = $this->as($this->owner)->getJson("/api/projects/{$this->pid}/suggest")->assertOk();
        $this->assertSame('Site preparation', $s->json('tasks.ideas.0.stage'));
        $this->assertGreaterThan(3, count($s->json('tasks.ideas')));
    }
}
