<?php

namespace Tests\Feature;

use App\Models\Attendance;
use App\Models\Business;
use App\Models\Notice;
use App\Models\Project;
use App\Models\PushSubscription;
use App\Models\User;
use App\Models\Worker;
use App\Services\Notify;
use GuzzleHttp\Client as Http;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;
use Minishlink\WebPush\WebPush;
use Tests\TestCase;

/** Who is told what. A lock screen is read by anyone, so mistakes here are leaks. */
class NotifyTest extends TestCase
{
    use RefreshDatabase;

    private Business $biz;

    private array $sent = [];

    private array $answers = [];

    protected function setUp(): void
    {
        parent::setUp();
        $keys = VAPID::createVapidKeys();
        config(['siteview.push.public' => $keys['publicKey'], 'siteview.push.private' => $keys['privateKey'], 'siteview.push.subject' => 'https://siteview.test']);
        $stack = HandlerStack::create(fn ($r, $o) => Create::promiseFor(array_shift($this->answers) ?? new Response(201)));
        $stack->push(Middleware::history($this->sent));
        $this->app->bind(WebPush::class, fn () => new WebPush(['VAPID' => ['subject' => config('siteview.push.subject')] + $keys], [], new Http(['handler' => $stack])));
        Carbon::setTestNow(Carbon::parse('2026-12-29 12:30')); // a Tuesday, in the day, between reminders
        $this->biz = Business::create(['name' => 'A']);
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

        return $this->flushHeaders()->withToken($u->createToken('app')->plainTextToken);
    }

    /** As when the scheduler runs: no request and nobody signed in. */
    private function nobody(): void
    {
        $this->app->instance('request', Request::create('/'));
        $this->app['auth']->forgetGuards();
        $this->assertNull(auth()->id());
    }

    /** Signs in on a phone and switches notifications on there. */
    private function phone(User $u, string $name = ''): array
    {
        $body = ['endpoint' => 'https://fcm.googleapis.com/fcm/send/'.($name ?: Str::random(12)), 'p256dh' => VAPID::createVapidKeys()['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')];
        $this->as($u)->postJson('/api/push', $body)->assertOk();

        return $body;
    }

    private function project(string $name = 'Home', ?Business $biz = null): Project
    {
        return Project::create(['business_id' => ($biz ?? $this->biz)->id, 'name' => $name, 'start_date' => '2026-11-01', 'due_date' => '2027-11-01', 'status' => 'active']);
    }

    private function bill(User $by, Project $p): int
    {
        return $this->as($by)->postJson("/api/projects/{$p->id}/transactions", ['type' => 'expense', 'category' => 'Fuel', 'amount' => 987_654_00, 'date' => today()->toDateString()])->assertCreated()->json('id');
    }

    private function told(User $u): array
    {
        return Notice::withoutGlobalScopes()->where('user_id', $u->id)->orderBy('id')->get()->map(fn ($n) => Notify::say($n->title, 'en'))->all();
    }

    public function test_a_bill_tells_only_the_approvers_of_that_company_and_project_and_never_the_amount(): void
    {
        $p = $this->project();
        $owner = $this->user('owner');
        $sup = $this->user('supervisor', [$p->id]);
        $approver = $this->user('manager', [], null, ['permission_overrides' => ['finance.approve' => true]]); // may approve, but not on this project
        $other = $this->user('owner', [], Business::create(['name' => 'B']));
        foreach ([$owner, $sup, $approver, $other] as $u) {
            $this->phone($u);
        }

        $id = $this->bill($sup, $p);
        $this->assertSame(['A bill needs your approval'], $this->told($owner));
        $this->assertSame([], [...$this->told($sup), ...$this->told($approver), ...$this->told($other)]);
        $this->assertCount(1, $this->sent);
        $this->assertStringNotContainsString('987', Notice::withoutGlobalScopes()->first()->toJson());
        $this->assertSame('aes128gcm', $this->sent[0]['request']->getHeaderLine('Content-Encoding'));
        $this->assertStringStartsWith('vapid ', $this->sent[0]['request']->getHeaderLine('Authorization'));
        $this->assertStringNotContainsString('approval', (string) $this->sent[0]['request']->getBody());

        $this->as($owner)->postJson("/api/projects/{$p->id}/transactions/{$id}/decide", ['approve' => false])->assertOk();
        $this->assertSame(['Your bill was not approved'], $this->told($sup));
        $this->assertCount(1, $this->told($owner));

        // The owner's own bill needs nobody.
        $this->bill($owner, $p);
        $this->assertCount(1, $this->told($owner));
    }

    public function test_a_failed_save_and_a_repeated_one_tell_nobody_extra(): void
    {
        $p = $this->project();
        $owner = $this->user('owner');
        $sup = $this->user('supervisor', [$p->id]);
        $this->phone($owner);
        $this->as($sup)->postJson("/api/projects/{$p->id}/transactions", ['type' => 'expense', 'category' => 'Fuel', 'amount' => 0, 'date' => '2026-12-29'])->assertUnprocessable();
        $this->assertSame([], $this->told($owner));

        $send = fn () => $this->as($sup)->withHeader('Idempotency-Key', '7d5f0f6e-3b0a-4c56-9b1e-2f0b7d1c9a11')->postJson("/api/projects/{$p->id}/transactions", ['type' => 'expense', 'category' => 'Fuel', 'amount' => 500, 'date' => '2026-12-29'])->assertCreated();
        $send();
        $send();
        $this->assertCount(1, $this->told($owner));
        $this->assertCount(1, $this->sent);
    }

    public function test_signing_out_stops_notifications_however_it_happens(): void
    {
        $p = $this->project();
        $owner = $this->user('owner');
        $sup = $this->user('supervisor', [$p->id]);
        $this->phone($owner);
        $this->postJson('/api/logout')->assertOk(); // the same sign-in
        $this->assertSame(0, PushSubscription::count());

        $this->phone($owner);
        $owner->tokens()->delete(); // password reset or access removed
        $this->bill($sup, $p);
        $this->assertCount(0, $this->sent);
        $this->assertSame(0, PushSubscription::count());
    }

    public function test_a_shared_phone_belongs_to_the_last_person_who_switched_it_on(): void
    {
        $p = $this->project();
        $a = $this->user('owner');
        $b = $this->user('supervisor', [$p->id]);
        $this->phone($a, 'same');
        $this->phone($b, 'same');
        $this->assertSame([$b->id], PushSubscription::pluck('user_id')->all());
        $this->bill($b, $p);
        $this->assertCount(0, $this->sent);
        // Nobody can switch off somebody else's phone.
        $this->as($a)->deleteJson('/api/push', ['endpoint' => 'https://fcm.googleapis.com/fcm/send/same'])->assertOk();
        $this->assertSame(1, PushSubscription::count());
    }

    public function test_the_server_only_sends_to_real_push_services(): void
    {
        $u = $this->user('owner');
        $good = $this->phone($u);
        foreach (['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.test/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://evil.test/#.push.apple.com'] as $bad) {
            $this->as($u)->postJson('/api/push', ['endpoint' => $bad] + $good)->assertUnprocessable();
        }
        $this->as($u)->postJson('/api/push', ['auth' => 'short'] + $good)->assertUnprocessable();
        $this->as($u)->postJson('/api/push', ['endpoint' => 'https://web.push.apple.com/abc'] + $good)->assertOk();
    }

    public function test_choices_quiet_hours_and_failures(): void
    {
        $p = $this->project();
        $owner = $this->user('owner', [], null, ['language' => 'mr']);
        $sup = $this->user('supervisor', [$p->id]);
        $this->phone($owner);

        $this->as($owner)->patchJson('/api/push', ['kind' => 'approvals', 'on' => false])->assertOk()->assertJsonPath('kinds.approvals', false)->assertJsonPath('kinds.issues', true);
        $this->bill($sup, $p);
        $this->assertSame([], $this->told($owner));
        $this->as($owner)->patchJson('/api/push', ['kind' => 'approvals', 'on' => true])->assertOk();

        // At night a bill waits. A serious issue does not.
        Carbon::setTestNow('2026-12-29 22:00');
        $this->bill($sup, $p);
        $this->assertCount(0, $this->sent);
        $this->as($sup)->postJson("/api/projects/{$p->id}/issues", ['title' => 'Slab cracked', 'kind' => 'safety', 'severity' => 'high'])->assertCreated();
        $this->assertCount(1, $this->sent);
        $this->assertSame('high', $this->sent[0]['request']->getHeaderLine('Urgency'));

        // In the morning the push service is down once, then works, and says it only once.
        Carbon::setTestNow('2026-12-30 07:10');
        $this->answers = [new Response(503)];
        $this->nobody();
        $this->artisan('notify:run');
        $this->artisan('notify:run');
        $this->artisan('notify:run');
        $this->assertCount(3, $this->sent);

        // A phone that is gone is forgotten.
        $this->answers = [new Response(410)];
        $this->bill($sup, $p);
        $this->assertSame(0, PushSubscription::count());
    }

    public function test_reminders_stay_in_the_company_and_come_once(): void
    {
        $p = $this->project('Mine');
        $quiet = $this->project('Nobody works here');
        $b = Business::create(['name' => 'B']);
        $theirs = $this->project('Theirs', $b);
        $owner = $this->user('owner');
        $sup = $this->user('supervisor', [$p->id, $quiet->id]);
        $away = $this->user('supervisor');
        foreach ([[$p, $this->biz], [$theirs, $b]] as [$site, $biz]) {
            $w = Worker::create(['business_id' => $biz->id, 'name' => 'W', 'skill' => 'Mason', 'daily_wage' => 100]);
            Attendance::create(['business_id' => $biz->id, 'project_id' => $site->id, 'worker_id' => $w->id, 'date' => '2026-12-28', 'status' => 'present', 'wage' => 100, 'earned' => 100]);
        }
        foreach ([$owner, $sup, $away] as $u) {
            $this->phone($u);
        }
        $this->bill($this->user('supervisor', [$theirs->id], $b), $theirs);
        $this->bill($sup, $p);
        Notice::withoutGlobalScopes()->delete();
        $run = function (string $at) {
            Carbon::setTestNow($at);
            $this->nobody();
            $this->artisan('notify:run');
        };

        $run('2026-12-29 09:05');
        $run('2026-12-29 09:10');
        $this->assertSame(['1 thing is waiting for your approval'], $this->told($owner));
        $run('2026-12-29 10:35');
        $run('2026-12-29 10:40');
        $this->assertSame(['Attendance is not marked yet'], $this->told($sup));
        $this->assertSame(['t' => '{0}', 'v' => ['Mine']], Notice::where('user_id', $sup->id)->first()->body);
        $this->assertSame([], $this->told($away));
        $run('2026-12-29 18:35');
        $this->assertSame(['Attendance is not marked yet', "Today's report is not sent yet"], $this->told($sup));
        $this->assertCount(1, $this->told($owner));

        // Nobody worked last Sunday, so this Sunday is quiet.
        $run('2027-01-03 10:35');
        $this->assertCount(2, $this->told($sup));
    }

    public function test_a_client_hears_about_their_own_home_only(): void
    {
        $p = $this->project();
        $q = $this->project('Other home');
        $owner = $this->user('owner');
        $client = $this->user('client', [$p->id]);
        $neighbour = $this->user('client', [$q->id]);
        foreach ([$owner, $client, $neighbour] as $u) {
            $this->phone($u);
        }
        $this->as($client)->getJson('/api/push')->assertOk()->assertExactJson(['key' => config('siteview.push.public'), 'kinds' => ['client' => true]]);
        $this->as($owner)->postJson("/api/projects/{$p->id}/client/messages", ['body' => 'Hello'])->assertCreated();
        $this->as($client)->postJson("/api/portal/projects/{$p->id}/messages", ['body' => 'Hi'])->assertCreated();
        $this->assertSame(['New message from your builder'], $this->told($client));
        $this->assertSame(['New message from your client'], $this->told($owner));
        $this->assertSame([], $this->told($neighbour));
    }

    public function test_every_notification_is_translated(): void
    {
        $source = '';
        foreach ([...glob(app_path('Http/Controllers/*.php')), app_path('Console/Commands/NotifyRun.php')] as $file) {
            $source .= file_get_contents($file);
        }
        preg_match_all('/Notify::hint\((.*)$/m', $source, $calls);
        $words = [];
        foreach ($calls[1] as $c) {
            preg_match_all('/\'([^\'$]{12,})\'|"([^"$]{12,})"/', $c, $m);
            $words = [...$words, ...array_filter([...$m[1], ...$m[2]], fn ($w) => preg_match('/^[A-Z{]/', $w) && preg_match('/[a-z]{3}/', $w) && ! str_starts_with($w, '/'))];
        }
        $this->assertGreaterThan(20, count(array_unique($words)));
        foreach (['mr', 'hi'] as $lang) {
            $have = json_decode(file_get_contents(lang_path("$lang.json")), true);
            $this->assertSame([], array_values(array_diff(array_unique($words), array_keys($have))), $lang);
        }
    }
}
