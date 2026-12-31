<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\Material;
use App\Models\Party;
use App\Models\Project;
use App\Models\User;
use App\Models\Worker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class SiteViewTest extends TestCase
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
        $this->pid = $this->project('One');
    }

    private function user(string $role, ?Business $biz = null, array $extra = [], array $projects = []): User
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

    private function project(string $name, ?User $by = null): int
    {
        return $this->as($by ?? $this->owner)->postJson('/api/projects', ['name' => $name, 'start_date' => today()->subDays(50)->toDateString(), 'due_date' => today()->addDays(50)->toDateString(), 'budget' => 10_000_00, 'contract_amount' => 20_000_00])
            ->assertCreated()->json('id');
    }

    private function bill(array $extra = [], ?User $by = null)
    {
        return $this->as($by ?? $this->owner)->postJson("/api/projects/{$this->pid}/transactions", $extra + ['type' => 'expense', 'category' => 'Materials', 'amount' => 1000_00, 'date' => today()->toDateString()]);
    }

    public function test_another_company_sees_nothing(): void
    {
        $other = Business::create(['name' => 'B']);
        $spy = $this->user('owner', $other);
        $party = $this->as($this->owner)->postJson('/api/parties', ['name' => 'Secret supplier', 'type' => 'supplier'])->json('id');
        $worker = Worker::create(['business_id' => $this->biz->id, 'name' => 'W', 'skill' => 'Mason', 'daily_wage' => 100_00]);

        $this->as($spy)->getJson('/api/projects')->assertOk()->assertExactJson([]);
        foreach (['', '/tasks', '/money', '/reports', '/photos', '/materials', '/labour', '/documents', '/issues', '/client', '/export/money'] as $path) {
            $this->as($spy)->getJson("/api/projects/{$this->pid}{$path}")->assertNotFound();
        }
        $this->as($spy)->getJson("/api/parties/{$party}")->assertNotFound();
        $this->as($spy)->patchJson("/api/team/{$this->owner->id}", ['name' => 'x'])->assertNotFound();

        // Nor can it attach our records to its own project.
        $theirs = $this->project('Theirs', $spy);
        $this->as($spy)->postJson("/api/projects/{$theirs}/transactions", ['type' => 'expense', 'category' => 'x', 'amount' => 1, 'date' => today()->toDateString(), 'party_id' => $party])->assertUnprocessable();
        $this->as($spy)->postJson("/api/projects/{$theirs}/attendance", ['date' => today()->toDateString(), 'entries' => [['worker_id' => $worker->id, 'status' => 'present']]])->assertUnprocessable();
        $this->as($spy)->postJson('/api/team', ['name' => 'x', 'email' => 'q@x.test', 'role' => 'client', 'project_ids' => [$this->pid]])->assertUnprocessable();
    }

    public function test_staff_only_open_assigned_projects(): void
    {
        $sup = $this->user('supervisor', projects: [$this->pid]);
        $second = $this->project('Two');
        $this->as($sup)->getJson("/api/projects/{$this->pid}")->assertOk()->assertJsonMissingPath('contract_amount')->assertJsonMissingPath('budget')->assertJsonPath('money', null);
        $this->as($sup)->getJson("/api/projects/{$second}")->assertNotFound();
        $this->as($sup)->getJson('/api/finance')->assertForbidden();
        $this->as($sup)->getJson('/api/export')->assertForbidden();
        $this->as($sup)->postJson('/api/projects', [])->assertForbidden();
    }

    public function test_every_money_screen_shows_the_same_numbers(): void
    {
        $party = $this->as($this->owner)->postJson('/api/parties', ['name' => 'Cement Co', 'type' => 'supplier'])->json('id');
        $paid = $this->bill(['party_id' => $party, 'amount' => 3000_00, 'paid_amount' => 1000_00, 'method' => 'upi'])->assertCreated()->assertJsonPath('status', 'part_paid')->assertJsonPath('voucher_no', 'EXP-0001');
        $this->bill(['party_id' => $party, 'amount' => 500_00], $this->user('supervisor', projects: [$this->pid]))->assertCreated()->assertJsonPath('status', 'pending');

        $money = fn () => $this->as($this->owner)->getJson("/api/projects/{$this->pid}/money")->json('totals');
        $this->assertSame([3000_00, 500_00, 1000_00, 2000_00], [$money()['recorded'], $money()['pending'], $money()['paid'], $money()['payable']]);
        $this->assertSame(2000_00, $this->as($this->owner)->getJson("/api/parties/{$party}")->json('balance'));
        $this->assertSame(2000_00, $this->as($this->owner)->getJson('/api/finance')->json('totals.payable'));
        $this->assertSame(2000_00, $this->as($this->owner)->getJson('/api/dashboard')->json('money.payable'));

        // Overpaying is refused, paying the rest settles it everywhere.
        $url = "/api/projects/{$this->pid}/transactions/{$paid->json('id')}";
        $this->as($this->owner)->postJson("{$url}/payments", ['amount' => 2000_01, 'method' => 'cash', 'date' => today()->toDateString()])->assertUnprocessable();
        $this->as($this->owner)->postJson("{$url}/payments", ['amount' => 2000_00, 'method' => 'cash', 'date' => today()->toDateString()])->assertOk()->assertJsonPath('status', 'paid');
        $this->assertSame(0, $money()['payable']);
        $this->assertSame(0, $this->as($this->owner)->getJson("/api/parties/{$party}")->json('balance'));

        // Voiding needs the payments undone first, and keeps the row.
        $this->as($this->owner)->postJson("{$url}/void", ['reason' => 'typo'])->assertUnprocessable();
        $rows = $this->as($this->owner)->getJson("/api/projects/{$this->pid}/money")->json('transactions');
        foreach (collect($rows)->firstWhere('voucher_no', 'EXP-0001')['payments'] as $p) {
            $this->as($this->owner)->postJson("/api/projects/{$this->pid}/payments/{$p['id']}/void", ['reason' => 'typo'])->assertOk();
        }
        $this->as($this->owner)->postJson("{$url}/void", ['reason' => 'typo'])->assertOk()->assertJsonPath('status', 'void');
        $this->assertSame([0, 0, 0], [$money()['recorded'], $money()['paid'], $money()['payable']]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'expense.voided', 'subject' => 'EXP-0001']);
    }

    public function test_bills_need_an_approver_and_are_decided_once(): void
    {
        $sup = $this->user('supervisor', projects: [$this->pid]);
        $id = $this->bill([], $sup)->json('id');
        $url = "/api/projects/{$this->pid}/transactions/{$id}";
        $this->as($sup)->postJson("{$url}/decide", ['approve' => true])->assertForbidden();
        $this->as($this->user('accountant'))->postJson("{$url}/payments", ['amount' => 1, 'method' => 'cash', 'date' => today()->toDateString()])->assertUnprocessable();
        $this->as($this->owner)->postJson("{$url}/decide", ['approve' => true])->assertOk()->assertJsonPath('status', 'unpaid');
        $this->as($this->owner)->postJson("{$url}/decide", ['approve' => false])->assertConflict();
        $this->bill(['paid_amount' => 1, 'method' => 'cash'], $sup)->assertUnprocessable();
        $this->bill(['type' => 'income'], $sup)->assertForbidden();
    }

    public function test_client_income_can_be_hidden_from_an_admin(): void
    {
        $this->bill(['type' => 'income', 'category' => 'Milestone', 'amount' => 7000_00]);
        $admin = $this->user('admin', extra: ['permission_overrides' => ['income.view' => false]]);
        $r = $this->as($admin)->getJson("/api/projects/{$this->pid}/money")->assertOk();
        $this->assertCount(0, $r->json('transactions'));
        $this->assertArrayNotHasKey('billed', $r->json('totals'));
        $this->assertArrayNotHasKey('in', $this->as($admin)->getJson('/api/finance')->json('months.0'));
        $this->assertStringNotContainsString('7000', $this->as($admin)->get("/api/projects/{$this->pid}/export/money")->getContent());
        $this->as($admin)->getJson("/api/projects/{$this->pid}")->assertJsonMissingPath('contract_amount');
    }

    public function test_receiving_material_updates_stock_order_and_bill_together(): void
    {
        $m = Material::create(['business_id' => $this->biz->id, 'name' => 'Cement', 'unit' => 'bags']);
        $party = Party::create(['business_id' => $this->biz->id, 'name' => 'S', 'type' => 'supplier']);
        $store = $this->user('storekeeper', projects: [$this->pid]);
        $base = "/api/projects/{$this->pid}";
        $id = $this->as($store)->postJson("{$base}/material-requests", ['material_id' => $m->id, 'quantity' => 100])->assertCreated()->json('id');
        $this->as($store)->postJson("{$base}/material-requests/{$id}/decide", ['approve' => true])->assertForbidden();
        $order = ['party_id' => $party->id, 'rate' => 400_00, 'expected_on' => today()->toDateString()];
        $this->as($this->owner)->postJson("{$base}/material-requests/{$id}/order", $order)->assertUnprocessable();
        $this->as($this->owner)->postJson("{$base}/material-requests/{$id}/decide", ['approve' => true])->assertOk();
        $this->as($this->owner)->postJson("{$base}/material-requests/{$id}/order", $order)->assertOk()->assertJsonPath('po_no', 'PO-0001');
        $this->assertSame(40000_00, $this->as($this->owner)->getJson("{$base}/money")->json('totals.committed'));

        $this->as($store)->postJson("{$base}/material-requests/{$id}/receive", ['quantity' => 60, 'date' => today()->toDateString()])->assertOk()->assertJsonPath('on_hand', 60)->assertJsonPath('request.status', 'ordered')->assertJsonMissingPath('request.rate');
        $t = $this->as($this->owner)->getJson("{$base}/money")->json('totals');
        // Goods have come but the bill is not approved: still 40,000 set aside, so the money left does not jump up.
        $this->assertSame([40000_00, 24000_00, 0], [$t['committed'], $t['pending'], $t['recorded']]);
        $left = $t['remaining'];
        $bill = collect($this->as($this->owner)->getJson("{$base}/money")->json('transactions'))->firstWhere('approval', 'pending')['id'];
        $this->as($this->owner)->postJson("{$base}/transactions/{$bill}/decide", ['approve' => true])->assertOk();
        $t = $this->as($this->owner)->getJson("{$base}/money")->json('totals');
        $this->assertSame([16000_00, 0, 24000_00, $left], [$t['committed'], $t['pending'], $t['recorded'], $t['remaining']]);
        $this->as($store)->postJson("{$base}/material-requests/{$id}/receive", ['quantity' => 41, 'date' => today()->toDateString()])->assertUnprocessable();
        $this->as($store)->postJson("{$base}/material-requests/{$id}/receive", ['quantity' => 40, 'date' => today()->toDateString()])->assertJsonPath('request.status', 'received');

        $move = fn ($d) => $this->as($store)->postJson("{$base}/stock-moves", $d + ['material_id' => $m->id, 'date' => today()->toDateString()]);
        $move(['type' => 'issue', 'quantity' => 101])->assertUnprocessable();
        $move(['type' => 'issue', 'quantity' => 30])->assertJsonPath('on_hand', 70);
        $move(['type' => 'adjust', 'quantity' => 65, 'note' => 'Counted'])->assertJsonPath('on_hand', 65);
        $two = $this->project('Two');
        $move(['type' => 'transfer', 'quantity' => 5, 'to_project_id' => $two])->assertNotFound(); // not assigned to it
        $store->projects()->attach($two);
        $move(['type' => 'transfer', 'quantity' => 5, 'to_project_id' => $two])->assertJsonPath('on_hand', 60);
        $this->assertEquals(5, $this->as($this->owner)->getJson("/api/projects/{$two}/materials")->json('balances.0.balance'));
    }

    public function test_a_worker_cannot_be_paid_for_more_than_one_day(): void
    {
        $w = Worker::create(['business_id' => $this->biz->id, 'name' => 'Ramesh', 'skill' => 'Mason', 'daily_wage' => 800_00]);
        $two = $this->project('Two');
        $mark = fn ($pid, $status, $ot = 0) => $this->as($this->owner)->postJson("/api/projects/{$pid}/attendance", ['date' => today()->toDateString(), 'entries' => [['worker_id' => $w->id, 'status' => $status, 'overtime_hours' => $ot]]]);
        $mark($this->pid, 'present', 2)->assertCreated();
        $this->assertSame(1000_00, $this->as($this->owner)->getJson("/api/projects/{$this->pid}/labour")->json('cost'));
        $mark($two, 'half')->assertUnprocessable();
        $mark($this->pid, 'half')->assertCreated();
        $mark($two, 'half')->assertCreated();
        $this->assertSame(800_00, $this->as($this->owner)->getJson('/api/finance')->json('totals.labour'));
        $this->assertDatabaseHas('audit_logs', ['action' => 'attendance.corrected']);

        // A later raise does not rewrite wages already earned.
        $this->as($this->owner)->patchJson("/api/workers/{$w->id}", ['daily_wage' => 2000_00])->assertOk();
        $mark($two, 'half')->assertCreated();
        $this->assertSame(800_00, $this->as($this->owner)->getJson('/api/workers')->json('0.earned'));
    }

    public function test_sending_the_same_entry_twice_saves_it_once(): void
    {
        $key = (string) Str::uuid();
        $send = fn () => $this->as($this->owner)->withHeader('Idempotency-Key', $key)->postJson("/api/projects/{$this->pid}/transactions", ['type' => 'expense', 'category' => 'Fuel', 'amount' => 100_00, 'date' => today()->toDateString()]);
        $first = $send()->assertCreated();
        $second = $send()->assertCreated()->assertHeader('Idempotent-Replay', 'true');
        $this->assertSame($first->json('id'), $second->json('id'));
        $this->assertDatabaseCount('transactions', 1);
        // The same key for a different action is refused.
        $this->as($this->owner)->withHeader('Idempotency-Key', $key)->postJson('/api/parties', ['name' => 'x', 'type' => 'other'])->assertUnprocessable();
        // A failed try does not burn the key.
        $k2 = (string) Str::uuid();
        $this->as($this->owner)->withHeader('Idempotency-Key', $k2)->postJson('/api/parties', ['name' => '', 'type' => 'other'])->assertUnprocessable();
        $this->as($this->owner)->withHeader('Idempotency-Key', $k2)->postJson('/api/parties', ['name' => 'ok', 'type' => 'other'])->assertCreated();
    }

    public function test_client_sees_only_what_was_published(): void
    {
        $client = $this->user('client', projects: [$this->pid]);
        $base = "/api/projects/{$this->pid}";
        foreach (['/api/dashboard', '/api/projects', $base, "{$base}/money", "{$base}/client", '/api/team', '/api/materials'] as $url) {
            $this->as($client)->getJson($url)->assertForbidden();
        }
        $stage = $this->as($this->owner)->getJson($base)->json('stages.0.id');
        $this->as($this->owner)->patchJson("{$base}/stages/{$stage}", ['progress' => 100])->assertOk();
        $photo = $this->as($this->owner)->post("{$base}/photos", ['photo' => UploadedFile::fake()->createWithContent('a.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')), 'taken_on' => today()->toDateString()], ['Accept' => 'application/json'])->assertCreated()->json('id');
        $this->bill(['amount' => 999_00]);

        $see = fn () => $this->as($client)->getJson("/api/portal/projects/{$this->pid}")->assertOk();
        $see()->assertJsonPath('published_progress', 0)->assertJsonPath('photos', [])->assertJsonPath('payments.bills', [])->assertJsonMissingPath('budget')->assertJsonMissingPath('contract_amount');
        $this->as($this->owner)->postJson("{$base}/client/publish", ['body' => 'Hello', 'photo_ids' => [$photo]])->assertCreated();
        $see()->assertJsonPath('published_progress', 3)->assertJsonCount(1, 'photos')->assertJsonPath('updates.0.body', 'Hello');

        $d = $this->as($this->owner)->postJson("{$base}/client/decisions", ['title' => 'Tiles?', 'cost_impact' => 100])->json('id');
        $this->as($client)->postJson("/api/portal/projects/{$this->pid}/decisions/{$d}", ['approve' => true])->assertOk()->assertJsonPath('status', 'approved');
        $this->as($client)->postJson("/api/portal/projects/{$this->pid}/decisions/{$d}", ['approve' => false])->assertConflict();
        $this->as($this->user('client'))->getJson("/api/portal/projects/{$this->pid}")->assertNotFound();
    }

    public function test_files_need_a_signed_link(): void
    {
        $id = $this->bill(['bill' => UploadedFile::fake()->create('bill.pdf', 20, 'application/pdf')])->assertCreated();
        $this->app['auth']->forgetGuards();
        $this->get($id->json('bill_url'))->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->get("/api/files/bill/{$id->json('id')}")->assertForbidden();
        $this->get(str_replace('files/bill', 'files/document', $id->json('bill_url')))->assertForbidden();
    }

    public function test_tasks_respect_order_and_verification(): void
    {
        $sup = $this->user('supervisor', projects: [$this->pid]);
        $url = "/api/projects/{$this->pid}/tasks";
        $a = $this->as($this->owner)->postJson($url, ['title' => 'A', 'assignee_id' => $sup->id])->assertCreated()->json('id');
        $b = $this->as($this->owner)->postJson($url, ['title' => 'B', 'assignee_id' => $sup->id, 'depends_on_id' => $a])->json('id');
        $other = $this->as($this->owner)->postJson($url, ['title' => 'C'])->json('id');
        $this->as($sup)->patchJson("{$url}/{$b}", ['status' => 'in_progress'])->assertUnprocessable();
        $this->as($sup)->patchJson("{$url}/{$other}", ['status' => 'done'])->assertForbidden();
        $this->as($sup)->patchJson("{$url}/{$a}", ['status' => 'done'])->assertOk()->assertJsonPath('progress', 100);
        $this->as($sup)->patchJson("{$url}/{$a}", ['status' => 'verified'])->assertForbidden();
        $this->as($this->owner)->patchJson("{$url}/{$a}", ['status' => 'verified'])->assertOk()->assertJsonPath('verified_by', $this->owner->id);
        $this->as($sup)->patchJson("{$url}/{$b}", ['status' => 'in_progress'])->assertOk();
    }

    public function test_nobody_can_grant_more_than_they_have(): void
    {
        $admin = $this->user('admin', extra: ['permission_overrides' => ['income.view' => false]]);
        $new = fn ($d) => $this->as($admin)->postJson('/api/team', $d + ['name' => 'N', 'email' => Str::random(6).'@x.test']);
        $new(['role' => 'accountant'])->assertForbidden();
        $new(['role' => 'accountant', 'permission_overrides' => ['income.view' => false]])->assertCreated();
        $new(['role' => 'owner'])->assertUnprocessable();
        $new(['role' => 'supervisor', 'permission_overrides' => ['export.all' => true]])->assertUnprocessable();
        $this->as($admin)->patchJson("/api/team/{$this->owner->id}", ['is_active' => false])->assertNotFound();
        $this->as($admin)->patchJson("/api/team/{$admin->id}", ['permission_overrides' => []])->assertForbidden();
    }

    public function test_a_forgotten_password_can_be_reset_by_the_owner_only_downwards(): void
    {
        $sup = $this->user('supervisor', projects: [$this->pid]);
        $admin = $this->user('admin', extra: ['permission_overrides' => ['income.view' => false]]);
        $accounts = $this->user('accountant');
        $sup->createToken('phone');
        $this->as($sup)->postJson("/api/team/{$accounts->id}/password")->assertForbidden();
        $this->as($admin)->postJson("/api/team/{$accounts->id}/password")->assertForbidden(); // accounts can see more than this admin
        $this->as($admin)->postJson("/api/team/{$this->owner->id}/password")->assertNotFound();
        $new = $this->as($this->owner)->postJson("/api/team/{$sup->id}/password")->assertOk()->json('password');
        $this->assertSame(0, $sup->tokens()->count());
        $this->postJson('/api/login', ['email' => $sup->email, 'password' => $new])->assertOk();
    }

    public function test_reports_are_one_per_day_and_photos_can_be_restored(): void
    {
        $sup = $this->user('supervisor', projects: [$this->pid]);
        $url = "/api/projects/{$this->pid}";
        $this->as($sup)->postJson("{$url}/reports", ['date' => today()->toDateString(), 'work_done' => 'one'])->assertCreated();
        $this->as($sup)->postJson("{$url}/reports", ['date' => today()->toDateString(), 'work_done' => 'two'])->assertCreated();
        $this->as($sup)->getJson("{$url}/reports")->assertJsonCount(1)->assertJsonPath('0.work_done', 'two');
        $this->as($sup)->getJson('/api/dashboard')->assertOk()->assertJsonPath('reported_today', [$this->pid]);

        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
        $photo = $this->as($sup)->post("{$url}/photos", ['photo' => UploadedFile::fake()->createWithContent('a.png', $png), 'taken_on' => today()->toDateString()], ['Accept' => 'application/json'])->assertCreated()->json('id');
        $this->as($sup)->deleteJson("{$url}/photos/{$photo}")->assertOk();
        $this->as($sup)->getJson("{$url}/photos")->assertJsonCount(0);
        $this->as($sup)->getJson("{$url}/photos?deleted=1")->assertJsonCount(1);
        $this->as($sup)->postJson("{$url}/photos/{$photo}/restore")->assertOk();
        $this->as($sup)->getJson("{$url}/photos")->assertJsonCount(1);
    }

    public function test_sign_in_and_full_export(): void
    {
        $this->app['auth']->forgetGuards();
        $r = $this->postJson('/api/register', ['business' => 'New Co', 'name' => 'Z', 'email' => 'z@x.test', 'password' => 'longenough'])->assertCreated();
        $this->postJson('/api/login', ['email' => 'z@x.test', 'password' => 'wrong-one'])->assertUnprocessable();
        $this->postJson('/api/login', ['email' => 'Z@x.test', 'password' => 'longenough'])->assertOk();
        $this->getJson('/api/me')->assertUnauthorized();
        $this->withToken($r->json('token'))->getJson('/api/me')->assertOk()->assertJsonPath('role', 'owner');

        $this->bill();
        $file = $this->as($this->owner)->get('/api/export')->assertOk()->baseResponse->getFile()->getPathname();
        $zip = new \ZipArchive;
        $zip->open($file);
        $this->assertStringContainsString('EXP-0001', $zip->getFromName('data/transactions.csv'));
        $this->assertStringNotContainsString('New Co', $zip->getFromName('data/team.csv'));
        $this->assertStringNotContainsString('password', $zip->getFromName('data/team.csv'));
    }
}
