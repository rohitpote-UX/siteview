<?php

namespace Tests\Feature;

use App\Models\BillRead;
use App\Models\Business;
use App\Models\Party;
use App\Models\Project;
use App\Models\Transaction;
use App\Models\User;
use App\Services\BillReader;
use GuzzleHttp\Client as Http;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Testing\File;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The AI service is faked here. No photo leaves the computer when the tests run. */
class BillReadingTest extends TestCase
{
    use RefreshDatabase;

    private Business $biz;

    private Project $p;

    private User $owner;

    private User $sup;

    private array $asked = [];

    private MockHandler $service;

    protected function setUp(): void
    {
        parent::setUp();
        config(['siteview.bill_reading.key' => 'test-only', 'siteview.bill_reading.monthly_limit' => 3]);
        $this->service = new MockHandler;
        $stack = HandlerStack::create($this->service);
        $stack->push(Middleware::history($this->asked));
        $this->app->bind(BillReader::class, fn () => new BillReader(new Http(['handler' => $stack, 'http_errors' => false])));
        $this->biz = Business::create(['name' => 'A']);
        $this->p = Project::create(['business_id' => $this->biz->id, 'name' => 'Secret Tower', 'start_date' => today()->subMonth(), 'due_date' => today()->addYear(), 'status' => 'active']);
        $this->owner = $this->user('owner');
        $this->sup = $this->user('supervisor', [$this->p->id]);
    }

    private function user(string $role, array $projects = [], ?Business $biz = null): User
    {
        $u = User::create(['business_id' => ($biz ?? $this->biz)->id, 'name' => ucfirst($role), 'email' => Str::random(8).'@x.test', 'password' => 'password1', 'role' => $role, 'is_active' => true]);
        $u->projects()->sync($projects);

        return $u;
    }

    private function as(User $u): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($u, 'sanctum');
    }

    private function agree(): void
    {
        $this->as($this->owner)->putJson('/api/bill-reading', ['on' => true])->assertOk()->assertJsonPath('on', true);
        $this->sup->unsetRelation('business');
    }

    private function says(array $bill = [], string $stop = 'end_turn'): void
    {
        $bill += ['is_bill' => true, 'supplier' => 'M/s Shree Ganesh Traders Pvt. Ltd.', 'gstin' => null, 'bill_no' => 'SG/118', 'date' => today()->subDays(2)->toDateString(), 'due_date' => null, 'total' => 125000.50, 'category' => 'Materials', 'items' => 'Cement 50 bags', 'unsure' => ['total']];
        $this->service->append(new Response(200, ['Content-Type' => 'application/json'], json_encode(['id' => 'msg_1', 'type' => 'message', 'role' => 'assistant', 'model' => 'claude-opus-5-6', 'stop_reason' => $stop, 'stop_sequence' => null,
            'content' => $stop === 'refusal' ? [] : [['type' => 'thinking', 'thinking' => '', 'signature' => 'x'], ['type' => 'text', 'text' => json_encode($bill)]], 'usage' => ['input_tokens' => 5200, 'output_tokens' => 400]])));
    }

    /** Just enough of a JPEG to be recognised as one. Making a real one needs the GD extension. */
    private function photo(): File
    {
        return UploadedFile::fake()->createWithContent('bill.jpg', "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xFF\xD9");
    }

    private function read(?User $u = null, ?UploadedFile $file = null, ?int $project = null)
    {
        return $this->as($u ?? $this->sup)->post('/api/projects/'.($project ?? $this->p->id).'/bills/read', ['bill' => $file ?? $this->photo()], ['Accept' => 'application/json']);
    }

    public function test_nothing_is_sent_until_the_owner_agrees_and_only_the_owner_can(): void
    {
        $this->read()->assertUnprocessable();
        foreach ([$this->sup, $this->user('admin'), $this->user('accountant')] as $u) {
            $this->as($u)->putJson('/api/bill-reading', ['on' => true])->assertForbidden();
        }
        $this->as($this->user('owner', [], Business::create(['name' => 'B'])))->putJson('/api/bill-reading', ['on' => true])->assertOk();
        $this->read()->assertUnprocessable(); // another company's yes is not ours
        $this->assertCount(0, $this->asked);

        $this->agree();
        $this->assertDatabaseHas('audit_logs', ['business_id' => $this->biz->id, 'action' => 'bill_reading.on', 'user_id' => $this->owner->id]);
        $this->says();
        $this->read()->assertOk();
        $this->as($this->owner)->putJson('/api/bill-reading', ['on' => false])->assertOk();
        $this->sup->unsetRelation('business');
        $this->read()->assertUnprocessable();
        $this->assertCount(1, $this->asked);
    }

    public function test_it_fills_the_form_but_saves_no_bill_and_sends_nothing_but_the_photo(): void
    {
        $party = Party::create(['business_id' => $this->biz->id, 'name' => 'Shree Ganesh Traders', 'type' => 'supplier']);
        Party::create(['business_id' => Business::create(['name' => 'B'])->id, 'name' => 'Shree Ganesh Traders', 'type' => 'supplier']);
        $this->agree();
        $this->says();
        $this->read()->assertOk()->assertJson(['amount' => 12500050, 'party_id' => $party->id, 'bill_no' => 'SG/118', 'category' => 'Materials', 'unsure' => ['total']]);
        $this->assertSame(0, Transaction::count());

        $sent = json_decode((string) $this->asked[0]['request']->getBody(), true);
        $this->assertSame(['claude-opus-5-6', 'default', 'medium', 'image/jpeg'], [$sent['model'], $sent['fallbacks'], $sent['output_config']['effort'], $sent['messages'][0]['content'][0]['source']['media_type']]);
        $this->assertFalse($sent['output_config']['format']['schema']['additionalProperties']);
        $this->assertStringContainsString('server-side-fallback-2026-07-01', $this->asked[0]['request']->getHeaderLine('anthropic-beta'));
        unset($sent['messages'][0]['content'][0]);
        foreach (['Ganesh', 'Secret Tower', 'Supervisor', $this->sup->email] as $private) {
            $this->assertStringNotContainsString($private, json_encode($sent));
        }
        $this->assertDatabaseHas('bill_reads', ['business_id' => $this->biz->id, 'status' => 'ok', 'input_tokens' => 5200, 'output_tokens' => 400]);
    }

    public function test_only_people_who_may_add_bills_here(): void
    {
        $this->agree();
        $this->read($this->user('storekeeper', [$this->p->id]))->assertForbidden();
        $this->read($this->user('client', [$this->p->id]))->assertForbidden();
        $this->read($this->user('supervisor'))->assertNotFound();
        $this->read($this->user('owner', [], Business::create(['name' => 'B'])))->assertNotFound();
        $this->read(null, UploadedFile::fake()->create('bill.exe', 10))->assertUnprocessable();
        $this->read(null, $this->photo()->size(8000))->assertUnprocessable();
        $this->assertCount(0, $this->asked);
    }

    public function test_the_monthly_limit_holds_and_failures_do_not_use_it_up(): void
    {
        $this->agree();
        $this->service->append(new Response(400, ['Content-Type' => 'application/json'], '{"type":"error","error":{"type":"invalid_request_error","message":"no credit"}}'));
        $this->read()->assertUnprocessable()->assertJsonPath('message', 'The bill could not be read just now. Please fill it in by hand.');
        $this->says([], 'refusal');
        $this->read()->assertUnprocessable();
        $this->says(['is_bill' => false]);
        $this->read()->assertUnprocessable();
        $this->says();
        $this->read()->assertOk();
        $this->read()->assertUnprocessable()->assertJsonPath('message', "This month's bill readings are used up. Please fill in the bill by hand.");
        $this->assertCount(4, $this->asked);
        $this->assertSame(['failed', 'unreadable', 'not_a_bill', 'ok'], BillRead::orderBy('id')->pluck('status')->all());
        $this->as($this->owner)->getJson('/api/bill-reading')->assertJson(['used' => 3, 'limit' => 3]);
        $this->travel(32)->days();
        $this->says();
        $this->read()->assertOk();
    }

    public function test_a_long_pdf_is_refused_before_it_costs_anything(): void
    {
        $this->agree();
        $pdf = fn () => UploadedFile::fake()->createWithContent('bill.pdf', "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF");
        $count = fn (int $n) => $this->service->append(new Response(200, ['Content-Type' => 'application/json'], json_encode(['input_tokens' => $n, 'context_management' => null])));
        $count(400000);
        $this->read(null, $pdf())->assertUnprocessable()->assertJsonPath('message', 'This PDF is too long to read. Send only the pages with the bill.');
        $this->assertStringEndsWith('/count_tokens', $this->asked[0]['request']->getUri()->getPath());
        $count(4000);
        $this->says();
        $this->read(null, $pdf())->assertOk();
        $this->assertSame('document', json_decode((string) $this->asked[2]['request']->getBody(), true)['messages'][0]['content'][0]['type']);
    }

    public function test_impossible_values_are_dropped(): void
    {
        $c = BillReader::clean(['supplier' => "  A\u{0000}\n B ", 'gstin' => '27ABCDE1234F1Z5', 'bill_no' => str_repeat('9', 90), 'date' => '2026-02-31', 'due_date' => '1999-01-01', 'total' => -5, 'category' => 'Bribes', 'items' => ['x'], 'unsure' => ['total', 'hack', 7]]);
        $this->assertSame(['A B', '27ABCDE1234F1Z5', 40, null, null, null, null, null, ['total']], [$c['supplier'], $c['gstin'], strlen($c['bill_no']), $c['date'], $c['due_date'], $c['amount'], $c['category'], $c['items'], $c['unsure']]);
        $this->assertNull(BillReader::clean(['date' => today()->addDays(3)->toDateString(), 'total' => '500', 'gstin' => 'NOPE'])['date']);
        $this->assertSame(array_fill(0, 3, null), array_values(array_intersect_key(BillReader::clean(['total' => 1e30]), array_flip(['supplier', 'amount', 'items']))));
    }

    public function test_a_supplier_is_matched_only_when_one_clearly_fits(): void
    {
        $this->as($this->owner)->getJson('/api/me');
        $make = fn (string $n, array $x = []) => Party::create($x + ['name' => $n, 'type' => 'supplier']);
        $a = $make('Om Sai Steel', ['gstin' => '27ABCDE1234F1Z5']);
        $b = $make('Patil Hardware');
        $make('गणेश ट्रेडर्स');
        $this->assertSame($a->id, BillReader::party('Quite Different', '27ABCDE1234F1Z5')?->id);
        $this->assertSame($b->id, BillReader::party('PATIL HARDWARE & CO.', null)?->id);
        $this->assertNotNull(BillReader::party('गणेश ट्रेडर्स', null));
        $this->assertNull(BillReader::party('Patel Cement', null));
        $make('Patil Hardware');
        $this->assertNull(BillReader::party('Patil Hardware', null));
    }
}
