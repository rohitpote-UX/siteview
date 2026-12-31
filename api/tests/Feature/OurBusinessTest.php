<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\PlatformAdmin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Our own revenue: it must add up, and nobody but a full admin may see it. */
class OurBusinessTest extends TestCase
{
    use RefreshDatabase;

    private PlatformAdmin $full;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-05-20 11:00:00');
        $this->full = $this->admin('full');
    }

    private function admin(string $role): PlatformAdmin
    {
        return PlatformAdmin::create(['name' => $role, 'email' => Str::random(8).'@us.test', 'password' => 'long password 1', 'role' => $role, 'is_active' => true]);
    }

    private function by(User|PlatformAdmin $who): static
    {
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');

        return $this->withToken($who->createToken('t')->plainTextToken);
    }

    private function company(array $extra = []): Business
    {
        $b = Business::create($extra + ['name' => 'Client '.Str::random(4)]);
        User::create(['business_id' => $b->id, 'name' => 'Owner', 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => 'owner', 'is_active' => true]);

        return $b;
    }

    private function pay(Business $b, array $extra = [])
    {
        return $this->by($this->full)->postJson("/api/admin/companies/{$b->id}/payments", $extra + ['ref' => (string) Str::uuid(), 'purpose' => 'plan', 'amount' => 1180000, 'gst' => 180000, 'paid_on' => '2026-05-20', 'method' => 'upi']);
    }

    private function summary(): array
    {
        return $this->by($this->full)->getJson('/api/admin/business')->assertOk()->json();
    }

    public function test_only_a_full_admin_sees_our_money_and_no_client_ever_does(): void
    {
        $b = $this->company();
        $this->by($this->full)->putJson("/api/admin/companies/{$b->id}/price", ['price' => 4242400, 'price_every' => 'year', 'is_test' => false])->assertOk();
        $id = $this->pay($b, ['amount' => 5353500, 'gst' => 0, 'covers_until' => '2027-05-19'])->assertCreated()->json('payments.0.id');
        $calls = [['getJson', 'business'], ['getJson', 'payments'], ['getJson', "companies/{$b->id}/money"], ['putJson', "companies/{$b->id}/price"], ['postJson', "companies/{$b->id}/payments"], ['postJson', "payments/{$id}/cancel"]];
        $owner = User::where('business_id', $b->id)->first();
        $setup = $this->admin('setup');
        foreach ($calls as [$do, $path]) {
            $this->by($setup)->{$do}("/api/admin/{$path}")->assertForbidden();
            $this->by($owner)->{$do}("/api/admin/{$path}")->assertUnauthorized();
        }
        $seen = '';
        foreach (["companies/{$b->id}", 'companies'] as $path) {
            $seen .= $this->by($setup)->getJson("/api/admin/{$path}")->assertOk()->content();
        }
        foreach (['me', 'dashboard', 'audit', 'team'] as $path) {
            $seen .= $this->by($owner)->getJson("/api/{$path}")->assertOk()->content();
        }
        $seen .= $b->fresh()->toJson();
        foreach (['42424', '53535', 'price', 'is_test":false,"price'] as $secret) {
            $this->assertStringNotContainsString($secret === 'price' ? '"price"' : $secret, $seen);
        }
        $this->assertStringNotContainsString('53535', json_encode([DB::table('platform_logs')->get(), DB::table('audit_logs')->get()]));
    }

    public function test_revenue_is_without_gst_and_by_the_right_month_and_year(): void
    {
        $b = $this->company(['created_at' => '2026-02-10']);
        $this->pay($b, ['paid_on' => '2026-05-01'])->assertCreated();                          // 10,000 this month
        $this->pay($b, ['paid_on' => '2026-04-20', 'amount' => 500000, 'gst' => 0]);             // 5,000 last month, same days
        $this->pay($b, ['paid_on' => '2026-04-21', 'amount' => 300000, 'gst' => 0]);             // 3,000 last month, later
        $this->pay($b, ['paid_on' => '2026-03-31', 'amount' => 200000, 'gst' => 0]);             // last financial year
        $this->pay($b, ['paid_on' => '2025-05-31', 'amount' => 100000, 'gst' => 0]);             // too old for the chart
        $r = $this->summary();
        $this->assertSame(['month' => 1000000, 'last_month_same_days' => 500000, 'last_month' => 800000, 'year' => 1800000, 'year_from' => '2026-04-01', 'year_gst' => 180000, 'all' => 2100000], $r['revenue']);
        $this->assertCount(12, $r['months']);
        $this->assertSame('2025-06', $r['months'][0]['month']);
        $this->assertSame(['month' => '2026-05', 'revenue' => 1000000, 'new' => 0], $r['months'][11]);
        $this->assertSame(['month' => '2026-02', 'revenue' => 0, 'new' => 1], $r['months'][8]);
        $this->assertSame(1800000, $r['top'][0]['amount']);
        $this->travelTo('2027-01-31 09:00:00'); // months must not skip February when today is the 31st
        $this->assertSame(['2026-02', '2026-03'], array_slice(array_column($this->summary()['months'], 'month'), 0, 2));
        $this->assertSame('2026-04-01', $this->summary()['revenue']['year_from']);
    }

    public function test_clients_are_counted_by_what_they_really_are(): void
    {
        $this->company(['price' => 1200000, 'price_every' => 'year', 'ends_on' => '2027-01-01', 'created_at' => '2026-01-01']); // 1,000 a month
        $this->company(['price' => 300000, 'price_every' => 'quarter', 'ends_on' => '2026-06-10']);                              // 1,000, renews soon
        $this->company(['price' => 50000, 'price_every' => 'month']);                                                            // 500, no end date
        $this->company(['price' => 0]);                                                                                          // free
        $this->company();                                                                                                        // no price yet
        $late = $this->company(['price' => 900000, 'ends_on' => '2026-05-19']);                                                  // time is up
        $this->company(['price' => 900000, 'status' => 'closed']);
        $this->company(['price' => 900000, 'is_test' => true]);
        $r = $this->summary();
        $this->assertSame(['total' => 7, 'active' => 5, 'paying' => 3, 'read_only' => 1, 'closed' => 1, 'new_month' => 6, 'new_year' => 6, 'test' => 1], $r['clients']);
        $this->assertSame(250000, $r['monthly']);
        $this->assertSame([$late->id], array_column($r['overdue'], 'id'));
        $this->assertSame([1, 1, 1], [count($r['renewals']), count($r['no_end']), count($r['no_price'])]);
        $this->assertSame(1, count($r['quiet'])); // only the old one: the others joined today
    }

    public function test_a_payment_extends_the_plan_once_and_can_only_be_cancelled(): void
    {
        $b = $this->company(['ends_on' => '2026-05-01']);
        $ref = (string) Str::uuid();
        $this->pay($b, ['ref' => $ref, 'covers_until' => '2026-06-19'])->assertCreated()->assertJsonPath('ends_on', '2026-06-19');
        $this->assertSame('active', $b->fresh()->state());
        $id = $this->pay($b, ['ref' => $ref, 'covers_until' => '2026-06-19'])->assertCreated()->assertJsonCount(1, 'payments')->json('payments.0.id');
        $this->pay($this->company(), ['ref' => $ref])->assertUnprocessable();
        $this->pay($b, ['covers_until' => '2026-06-01'])->assertCreated()->assertJsonPath('ends_on', '2026-06-19'); // never shortens
        $this->assertSame(2000000, $this->summary()['revenue']['month']);

        $this->by($this->full)->postJson("/api/admin/payments/{$id}/cancel")->assertUnprocessable();
        $this->by($this->full)->postJson("/api/admin/payments/{$id}/cancel", ['reason' => 'Cheque bounced'])->assertOk()->assertJsonPath('ends_on', '2026-06-19')->assertJsonCount(2, 'payments');
        $this->by($this->full)->postJson("/api/admin/payments/{$id}/cancel", ['reason' => 'Cheque bounced'])->assertUnprocessable();
        $this->assertSame(1000000, $this->summary()['revenue']['month']);
        $this->assertNotNull(DB::table('audit_logs')->where('business_id', $b->id)->where('action', 'support.company.updated')->first());
    }

    public function test_what_is_refused(): void
    {
        $b = $this->company();
        foreach ([['paid_on' => '2026-05-21'], ['gst' => 1180000], ['amount' => 0, 'gst' => 0], ['method' => 'gold'], ['purpose' => 'setup', 'covers_until' => '2026-07-01'], ['ref' => 'x']] as $bad) {
            $this->pay($b, $bad)->assertUnprocessable();
        }
        $this->pay($b)->assertCreated();
        $test = ['price' => null, 'price_every' => 'month', 'is_test' => true];
        $this->by($this->full)->putJson("/api/admin/companies/{$b->id}/price", $test)->assertUnprocessable();
        $other = $this->company();
        $this->by($this->full)->putJson("/api/admin/companies/{$other->id}/price", $test)->assertOk()->assertJsonPath('is_test', true);
        $this->pay($other)->assertUnprocessable();
        // The ordinary save, open to set-up colleagues, cannot reach the price.
        $this->by($this->admin('setup'))->patchJson("/api/admin/companies/{$b->id}", ['price' => 1, 'is_test' => true, 'city' => 'Pune'])->assertOk();
        $this->assertSame([null, false, 'Pune'], [$b->fresh()->price, $b->fresh()->is_test, $b->fresh()->city]);
    }
}
