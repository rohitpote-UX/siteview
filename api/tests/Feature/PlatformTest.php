<?php

namespace Tests\Feature;

use App\Models\Business;
use App\Models\PlatformAdmin;
use App\Models\User;
use App\Services\Features;
use App\Services\Platform;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The Super Admin panel, and what its switches really do. Real tokens are used, because the guards are what is tested. */
class PlatformTest extends TestCase
{
    use RefreshDatabase;

    private Business $biz;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->biz = Business::create(['name' => 'A']);
        $this->owner = $this->user('owner');
    }

    private function user(string $role, array $extra = []): User
    {
        return User::create($extra + ['business_id' => $this->biz->id, 'name' => ucfirst($role), 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => $role, 'is_active' => true]);
    }

    private function admin(string $role = 'full'): PlatformAdmin
    {
        return PlatformAdmin::create(['name' => 'Admin '.$role, 'email' => Str::random(8).'@us.test', 'password' => 'long password 1', 'role' => $role, 'is_active' => true]);
    }

    private function by(User|PlatformAdmin $who): static
    {
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');

        return $this->withToken($who->createToken('t')->plainTextToken);
    }

    private function set(array $data, ?PlatformAdmin $by = null)
    {
        return $this->by($by ?? $this->admin())->patchJson("/api/admin/companies/{$this->biz->id}", $data);
    }

    private function newProject(): array
    {
        return ['name' => 'P', 'start_date' => today()->toDateString(), 'due_date' => today()->addDays(90)->toDateString()];
    }

    public function test_company_logins_and_admin_logins_never_mix(): void
    {
        $admin = $this->admin();
        foreach (['me', 'companies', 'companies/'.$this->biz->id, 'catalogue', 'logs', 'staff'] as $path) {
            $this->by($this->owner)->getJson("/api/admin/{$path}")->assertUnauthorized();
            $this->by($admin)->getJson("/api/admin/{$path}")->assertOk();
        }
        foreach (['me', 'dashboard', 'projects', 'team', 'export', 'portal/projects'] as $path) {
            $this->by($admin)->getJson("/api/{$path}")->assertUnauthorized();
        }
        $this->app['auth']->forgetGuards();
        $this->withToken('nonsense')->getJson('/api/admin/companies')->assertUnauthorized();
        // Each sign-in page knows only its own people.
        $this->postJson('/api/login', ['email' => $admin->email, 'password' => 'long password 1'])->assertUnprocessable();
        $this->postJson('/api/admin/login', ['email' => $this->owner->email, 'password' => 'password1'])->assertUnprocessable();
        $this->postJson('/api/admin/login', ['email' => $admin->email, 'password' => 'long password 1'])->assertOk()->assertJsonMissingPath('admin.password');
        // Switched off means now, not when the token runs out.
        $token = $admin->createToken('t')->plainTextToken;
        $admin->update(['is_active' => false]);
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/admin/companies')->assertUnauthorized();
    }

    public function test_the_panel_never_shows_a_companys_own_business(): void
    {
        $pid = $this->by($this->owner)->postJson('/api/projects', ['name' => 'Secret bungalow', 'client_name' => 'Hidden client'] + $this->newProject())->json('id');
        $this->by($this->owner)->postJson("/api/projects/{$pid}/transactions", ['type' => 'expense', 'category' => 'Materials', 'description' => 'Private steel', 'amount' => 7654321, 'date' => today()->toDateString()])->assertCreated();
        $all = $this->by($this->admin())->getJson('/api/admin/companies')->assertOk()->assertJsonPath('0.projects', 1)->getContent()
            .$this->by($this->admin())->getJson("/api/admin/companies/{$this->biz->id}")->assertOk()->getContent().$this->by($this->admin())->getJson('/api/admin/logs')->getContent();
        foreach (['Secret bungalow', 'Hidden client', 'Private steel', '7654321'] as $private) {
            $this->assertStringNotContainsString($private, $all);
        }
    }

    public function test_a_new_client_is_set_up_and_can_sign_in(): void
    {
        $data = ['name' => 'Nikam Interiors', 'kind' => 'interior', 'features' => Features::pack('interior'), 'stages' => config('features.kinds.interior.stages'), 'owner' => ['name' => 'N', 'email' => 'N@Nikam.test', 'language' => 'mr']];
        $new = $this->by($this->admin('setup'))->postJson('/api/admin/companies', $data)->assertCreated()->json();
        $this->app['auth']->forgetGuards();
        $me = $this->flushHeaders()->postJson('/api/login', ['email' => 'n@nikam.test', 'password' => $new['password']])->assertOk()
            ->assertJsonPath('user.role', 'owner')->assertJsonPath('user.language', 'mr')->assertJsonPath('user.business.state', 'active')->json();
        $this->assertContains('selections', $me['user']['features']);
        $this->assertNotContains('machines', $me['user']['features']);
        $owner = User::where('email', 'n@nikam.test')->first();
        $pid = $this->by($owner)->postJson('/api/projects', $this->newProject())->assertCreated()->json('id');
        $this->assertSame('Site measurement', $this->by($owner)->getJson("/api/projects/{$pid}")->json('stages.0.name'));
        $this->by($owner)->getJson('/api/machines')->assertForbidden();
        $this->by($owner)->getJson('/api/leads')->assertOk();
        // The same email cannot open a second company.
        $this->by($this->admin())->postJson('/api/admin/companies', $data)->assertUnprocessable();
    }

    public function test_switching_a_feature_off_refuses_it_and_keeps_the_data(): void
    {
        $pid = $this->by($this->owner)->postJson('/api/projects', $this->newProject())->json('id');
        $bill = ['type' => 'expense', 'category' => 'Materials', 'amount' => 5000, 'date' => today()->toDateString()];
        $this->by($this->owner)->postJson("/api/projects/{$pid}/transactions", $bill)->assertCreated();
        $this->by($this->owner)->postJson("/api/projects/{$pid}/issues", ['title' => 'Crack', 'kind' => 'quality', 'severity' => 'high'])->assertCreated();

        // One company's switches do not touch another's.
        $other = Business::create(['name' => 'B']);
        $this->set(['features' => ['tasks', 'reports']])->assertOk();
        $this->assertTrue($other->fresh()->has('money'));

        foreach (["projects/{$pid}/money", 'finance', "projects/{$pid}/issues", "projects/{$pid}/materials", "projects/{$pid}/labour", "projects/{$pid}/documents", "projects/{$pid}/client", "projects/{$pid}/contracts", 'approvals', 'machines', 'leads', 'cash', 'checklists', 'check-ins', 'bill-reading', "projects/{$pid}/export/money"] as $path) {
            $this->by($this->owner)->getJson("/api/{$path}")->assertForbidden();
        }
        $this->by($this->owner)->postJson("/api/projects/{$pid}/transactions", $bill)->assertForbidden();
        $this->by($this->owner)->getJson("/api/projects/{$pid}/tasks")->assertOk();
        $this->assertSame([], $this->by($this->owner)->getJson('/api/dashboard')->assertOk()->assertJsonPath('money', null)->json('attention'));
        $this->by($this->owner)->getJson('/api/assistant')->assertOk()->assertJsonPath('items', []);
        $this->assertSame(1, DB::table('transactions')->count());
        // Their own copy of everything is never behind a switch.
        $this->by($this->owner)->get('/api/export')->assertOk();

        // A manager can still be added while money is off, and gets the money part when it comes back.
        $id = $this->by($this->owner)->postJson('/api/team', ['name' => 'M', 'email' => 'm@x.test', 'role' => 'manager'])->assertCreated()->json('id');
        $this->assertFalse(User::find($id)->allowed('finance.view'));
        $this->set(['features' => Features::core()])->assertOk();
        $this->assertTrue(User::find($id)->allowed('finance.view'));
        $this->by($this->owner)->getJson("/api/projects/{$pid}/money")->assertOk()->assertJsonCount(1, 'transactions');
        // The owner can see in their own history that we changed it.
        $this->assertNotNull(collect($this->by($this->owner)->getJson('/api/audit')->json())->firstWhere('action', 'support.features_off'));
    }

    public function test_features_follow_what_they_need(): void
    {
        $this->assertSame(['money', 'subcontracts'], Features::withNeeds(['subcontracts', 'nonsense']));
        $this->assertSame([], Features::working(['subcontracts', 'bill_reading', 'snags']));
        $this->assertSame(Features::core(), Features::working(null));
        foreach (array_keys(config('features.kinds')) as $kind) {
            $this->assertSame(Features::pack($kind), Features::working(Features::pack($kind)), $kind);
        }
    }

    public function test_read_only_and_closed_companies(): void
    {
        $pid = $this->by($this->owner)->postJson('/api/projects', $this->newProject())->json('id');
        $this->set(['ends_on' => today()->toDateString()])->assertJsonPath('state', 'active');
        $this->set(['ends_on' => today()->subDay()->toDateString()])->assertJsonPath('state', 'read_only');
        $this->by($this->owner)->postJson('/api/projects', $this->newProject())->assertForbidden();
        $this->by($this->owner)->getJson("/api/projects/{$pid}")->assertOk();
        $this->by($this->owner)->get('/api/export')->assertOk();
        $this->by($this->owner)->patchJson('/api/me', ['language' => 'hi'])->assertOk();

        $this->set(['status' => 'closed'], $this->admin('setup'))->assertForbidden();
        $this->set(['status' => 'closed', 'ends_on' => null])->assertJsonPath('state', 'closed');
        $this->by($this->owner)->getJson('/api/me')->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->postJson('/api/login', ['email' => $this->owner->email, 'password' => 'password1'])->assertUnprocessable();
        $this->set(['status' => 'active'])->assertJsonPath('state', 'active');
        $this->by($this->owner)->getJson("/api/projects/{$pid}")->assertOk();
    }

    public function test_limits(): void
    {
        $this->set(['max_users' => 2, 'max_projects' => 1])->assertOk();
        $mate = fn ($role) => ['name' => 'M', 'email' => Str::random(6).'@x.test', 'role' => $role];
        $id = $this->by($this->owner)->postJson('/api/team', $mate('engineer'))->assertCreated()->json('id');
        $this->by($this->owner)->postJson('/api/team', $mate('engineer'))->assertUnprocessable();
        $client = $this->by($this->owner)->postJson('/api/team', $mate('client'))->assertCreated()->json('id');
        $this->by($this->owner)->patchJson("/api/team/{$client}", ['role' => 'engineer'])->assertUnprocessable();
        $this->by($this->owner)->patchJson("/api/team/{$id}", ['name' => 'Renamed'])->assertOk();
        $this->by($this->owner)->patchJson("/api/team/{$id}", ['is_active' => false])->assertOk();
        $this->by($this->owner)->postJson('/api/team', $mate('engineer'))->assertCreated();
        $this->by($this->owner)->patchJson("/api/team/{$id}", ['is_active' => true])->assertUnprocessable();

        $pid = $this->by($this->owner)->postJson('/api/projects', $this->newProject())->assertCreated()->json('id');
        $this->by($this->owner)->postJson('/api/projects', $this->newProject())->assertUnprocessable();
        $this->by($this->owner)->patchJson("/api/projects/{$pid}", ['status' => 'completed'])->assertOk();
        $this->by($this->owner)->postJson('/api/projects', $this->newProject())->assertCreated();
        $this->by($this->owner)->patchJson("/api/projects/{$pid}", ['status' => 'active'])->assertUnprocessable();
    }

    public function test_owner_password_needs_a_full_admin_and_a_reason_and_is_visible_to_the_owner(): void
    {
        $url = "/api/admin/companies/{$this->biz->id}/owners/{$this->owner->id}/password";
        $this->by($this->admin('setup'))->postJson($url, ['reason' => 'Forgot it'])->assertForbidden();
        $this->by($this->admin())->postJson($url)->assertUnprocessable();
        $engineer = $this->user('engineer');
        $this->by($this->admin())->postJson("/api/admin/companies/{$this->biz->id}/owners/{$engineer->id}/password", ['reason' => 'Forgot it'])->assertNotFound();
        $password = $this->by($this->admin())->postJson($url, ['reason' => 'Forgot it'])->assertOk()->json('password');
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->postJson('/api/login', ['email' => $this->owner->email, 'password' => $password])->assertOk();
        $this->assertNotNull(collect($this->by($this->owner->fresh())->getJson('/api/audit')->json())->firstWhere('action', 'support.owner_password'));
        $this->assertStringNotContainsString($password, json_encode([DB::table('platform_logs')->get(), DB::table('audit_logs')->get()]));
    }

    public function test_only_full_admins_manage_our_team_and_signup(): void
    {
        foreach ([['postJson', 'staff'], ['getJson', 'staff'], ['getJson', 'logs'], ['putJson', 'settings']] as [$do, $path]) {
            $this->by($this->admin('setup'))->{$do}("/api/admin/{$path}")->assertForbidden();
        }
        $me = $this->admin();
        $this->by($me)->patchJson("/api/admin/staff/{$me->id}", ['is_active' => false])->assertUnprocessable();
        $new = $this->by($me)->postJson('/api/admin/staff', ['name' => 'S', 'email' => 's@us.test', 'role' => 'setup'])->assertCreated()->json();
        $this->by($me)->patchJson("/api/admin/staff/{$new['id']}", ['is_active' => false])->assertOk();

        $form = ['business' => 'C', 'name' => 'C', 'email' => 'c@c.test', 'password' => 'password1'];
        $this->by($me)->putJson('/api/admin/settings', ['signup' => false])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->getJson('/api/signup')->assertJsonPath('open', false);
        $this->postJson('/api/register', $form)->assertForbidden();
        Platform::set('signup', 'open');
        $this->postJson('/api/register', $form)->assertCreated()->assertJsonPath('user.features', Features::core());
    }
}
