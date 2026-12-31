<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\PlatformAdmin;
use App\Models\PlatformPlan;
use App\Models\Project;
use App\Models\PushSubscription;
use App\Models\User;
use App\Services\Features;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Plans, getting started, our diary and the warning before a plan ends. */
class KeepingClientsTest extends TestCase
{
    use RefreshDatabase;

    private function admin(string $role = 'full'): PlatformAdmin
    {
        return PlatformAdmin::create(['name' => $role, 'email' => Str::random(8).'@us.test', 'password' => 'long password 1', 'role' => $role, 'is_active' => true]);
    }

    private function by(User|PlatformAdmin $who): static
    {
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');

        return $this->withToken($who->createToken('t')->plainTextToken);
    }

    private function user(Business $b, string $role = 'owner'): User
    {
        return User::create(['business_id' => $b->id, 'name' => $role, 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => $role, 'is_active' => true]);
    }

    private function plan(array $extra = []): array
    {
        return $extra + ['name' => 'Pro', 'price' => 7777700, 'price_every' => 'year', 'features' => ['tasks', 'snags'], 'max_users' => 10, 'max_projects' => 3, 'bill_limit' => 50];
    }

    public function test_a_plan_sets_features_limits_and_price_and_later_changes_to_it_change_nobody(): void
    {
        $b = Business::create(['name' => 'A', 'ends_on' => '2030-01-01']);
        $owner = $this->user($b);
        $full = $this->admin();
        $id = $this->by($full)->postJson('/api/admin/plans', $this->plan())->assertCreated()->json('0.id');
        $this->assertSame(['tasks', 'issues', 'snags'], PlatformPlan::find($id)->features); // snags need issues
        $this->by($full)->postJson('/api/admin/plans', $this->plan())->assertUnprocessable(); // same name
        $this->by($full)->putJson("/api/admin/companies/{$b->id}/plan", ['plan_id' => $id])->assertOk()->assertJsonPath('plan.name', 'Pro')->assertJsonPath('max_users', 10)->assertJsonPath('ends_on', '2030-01-01');
        $this->assertSame([7777700, 'year', 50], [$b->fresh()->price, $b->fresh()->price_every, $b->fresh()->bill_limit]);
        $this->assertNotNull(collect($this->by($owner)->getJson('/api/audit')->json())->firstWhere('action', 'support.features_off'));

        $this->by($full)->patchJson("/api/admin/plans/{$id}", ['price' => 1, 'features' => ['tasks'], 'price_every' => 'month'])->assertOk()->assertJsonPath('0.clients', 1);
        $this->assertSame([7777700, 'year', ['tasks', 'issues', 'snags']], [$b->fresh()->price, $b->fresh()->price_every, $b->fresh()->features]);
        $this->by($full)->patchJson("/api/admin/plans/{$id}", ['is_active' => false])->assertOk();
        $this->by($full)->putJson("/api/admin/companies/{$b->id}/plan", ['plan_id' => $id])->assertUnprocessable();
    }

    public function test_setup_colleagues_choose_a_plan_but_never_see_its_price(): void
    {
        $plan = PlatformPlan::create($this->plan());
        $setup = $this->admin('setup');
        $b = Business::create(['name' => 'A']);
        foreach ([['getJson', 'plans'], ['postJson', 'plans'], ['patchJson', "plans/{$plan->id}"], ['putJson', "companies/{$b->id}/plan"]] as [$do, $path]) {
            $this->by($setup)->{$do}("/api/admin/{$path}")->assertForbidden();
        }
        $seen = $this->by($setup)->getJson('/api/admin/catalogue')->assertOk()->assertJsonPath('plans.0.name', 'Pro')->content();
        $id = $this->by($setup)->postJson('/api/admin/companies', ['name' => 'New', 'features' => ['tasks', 'money'], 'plan_id' => $plan->id, 'max_users' => 12, 'owner' => ['name' => 'O', 'email' => 'o@o.test']])->assertCreated()->json('id');
        $new = Business::find($id);
        $this->assertSame([7777700, 'year', 12, 50, ['tasks', 'money']], [$new->price, $new->price_every, $new->max_users, $new->bill_limit, $new->features]);
        $seen .= $this->by($setup)->getJson("/api/admin/companies/{$id}")->assertOk()->assertJsonPath('plan.name', 'Pro')->content().$this->by($setup)->getJson('/api/admin/companies')->content();
        $seen .= $this->by($this->user($new))->getJson('/api/me')->assertOk()->content();
        $this->assertStringNotContainsString('77777', $seen);
    }

    public function test_getting_started_follows_what_was_really_done(): void
    {
        $b = Business::create(['name' => 'A', 'features' => ['tasks', 'reports', 'money']]);
        Business::create(['name' => 'B'])->id;
        $owner = $this->user($b);
        $full = $this->admin();
        $start = fn () => $this->by($full)->getJson("/api/admin/companies/{$b->id}")->assertOk()->json('start');
        $this->assertSame([0, 5, 'The owner signed in'], [$start()['done'], $start()['total'], $start()['next']]); // no attendance or client step: those features are off
        $owner->createToken('phone');
        $this->assertSame([1, 'First project'], [$start()['done'], $start()['next']]);
        Project::create(['business_id' => $b->id, 'name' => 'Secret house', 'start_date' => today(), 'due_date' => today()->addMonth()]);
        $this->user($b, 'supervisor');
        $this->assertSame([3, 'First daily report'], [$start()['done'], $start()['next']]);
        $this->assertStringNotContainsString('Secret', json_encode($start()));
        $rows = collect($this->by($full)->getJson('/api/admin/companies')->json())->keyBy('name');
        $this->assertSame([3, 0], [$rows['A']['start']['done'], $rows['B']['start']['done']]);

        $this->assertSame([], $this->by($full)->getJson('/api/admin/business')->json('stuck')); // joined today
        $this->travel(4)->days();
        $this->assertSame([$b->id], collect($this->by($full)->getJson('/api/admin/business')->json('stuck'))->where('name', 'A')->pluck('id')->all());
        $this->travel(70)->days();
        $this->assertSame([], $this->by($full)->getJson('/api/admin/business')->json('stuck'));
    }

    public function test_the_diary_is_for_our_team_and_sets_the_next_call(): void
    {
        $b = Business::create(['name' => 'A']);
        $owner = $this->user($b);
        $setup = $this->admin('setup');
        $url = "/api/admin/companies/{$b->id}/diary";
        $this->by($owner)->getJson($url)->assertUnauthorized();
        $note = ['ref' => (string) Str::uuid(), 'kind' => 'call', 'body' => 'Wants a discount', 'next_on' => today()->addDays(2)->toDateString()];
        $this->by($setup)->postJson($url, ['next_on' => today()->subDay()->toDateString()] + $note)->assertUnprocessable();
        $this->by($setup)->postJson($url, $note)->assertCreated();
        $this->by($setup)->postJson($url, $note)->assertCreated()->assertJsonCount(1, 'notes')->assertJsonPath('notes.0.admin', 'setup');
        $full = $this->admin();
        $this->assertSame([], $this->by($full)->getJson('/api/admin/business')->json('calls'));
        $this->travel(2)->days();
        $this->assertSame([$b->id], array_column($this->by($full)->getJson('/api/admin/business')->json('calls'), 'id'));
        $this->by($setup)->postJson($url, ['ref' => (string) Str::uuid(), 'kind' => 'call', 'body' => 'Agreed'])->assertCreated()->assertJsonPath('next_call_on', null)->assertJsonCount(2, 'notes');
        $this->assertSame([], $this->by($full)->getJson('/api/admin/business')->json('calls'));

        $theirs = $this->by($owner)->getJson('/api/me')->content().$this->by($owner)->getJson('/api/audit')->content().$b->fresh()->toJson();
        $this->assertStringNotContainsString('discount', $theirs);
        $this->assertStringNotContainsString('next_call_on', $theirs);
    }

    public function test_only_the_owner_gets_our_number_and_the_warning_comes_three_times(): void
    {
        $this->travelTo('2026-06-01 09:30:00');
        config(['siteview.push.private' => 'x']);
        $b = Business::create(['name' => 'A', 'ends_on' => '2026-06-21']);
        $owner = $this->user($b);
        $manager = $this->user($b, 'manager');
        foreach ([$owner, $manager] as $u) {
            PushSubscription::create(['user_id' => $u->id, 'token_id' => $u->createToken('p')->accessToken->id, 'endpoint' => 'https://fcm.googleapis.com/'.$u->id, 'endpoint_hash' => hash('sha256', (string) $u->id), 'p256dh' => 'x', 'auth' => 'x']);
        }
        $this->by($this->admin('setup'))->putJson('/api/admin/settings', ['support_phone' => '1'])->assertForbidden();
        $this->by($this->admin())->putJson('/api/admin/settings', ['support_phone' => 'call me'])->assertUnprocessable();
        $this->by($this->admin())->putJson('/api/admin/settings', ['support_phone' => '98220 12345'])->assertOk()->assertJsonPath('signup', true);
        $this->by($owner)->getJson('/api/me')->assertJsonPath('business.support_phone', '98220 12345');
        $this->assertArrayNotHasKey('support_phone', $this->by($manager)->getJson('/api/me')->json('business'));

        $told = fn () => DB::table('notices')->where('key', 'like', 'plan:%')->orderBy('id')->get()->map(fn ($n) => [$n->user_id, json_decode($n->title, true)['v'][0] ?? null, Str::before(Str::after($n->key, ':'), ':')])->all();
        foreach (range(0, 25) as $day) { // the server was off on the 14th, seven days before the end
            if ($day !== 13) {
                $this->travelTo("2026-06-01 09:30:00 +$day days");
                $this->artisan('notify:run');
                $this->artisan('notify:run');
            }
        }
        $this->assertSame([[$owner->id, 15, '15'], [$owner->id, 6, '7'], [$owner->id, null, '1']], $told());
        $b->update(['ends_on' => '2026-07-21']);
        $this->travelTo('2026-07-06 09:30:00');
        $this->artisan('notify:run');
        $this->assertCount(4, $told()); // renewed, so the next end warns again
    }
}
