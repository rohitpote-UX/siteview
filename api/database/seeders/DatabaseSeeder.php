<?php

namespace Database\Seeders;

use App\Models\Attendance;
use App\Models\AuditLog;
use App\Models\Business;
use App\Models\ClientUpdate;
use App\Models\DailyReport;
use App\Models\Decision;
use App\Models\Document;
use App\Models\Headcount;
use App\Models\Issue;
use App\Models\Material;
use App\Models\MaterialRequest;
use App\Models\Message;
use App\Models\Party;
use App\Models\Payment;
use App\Models\Photo;
use App\Models\Project;
use App\Models\Stage;
use App\Models\StockMove;
use App\Models\Task;
use App\Models\TaskComment;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Worker;
use App\Models\WorkerPayment;
use App\Services\Voucher;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** A made-up contractor in Karad with four sites, so every screen has something real to show. Demo use only. */
class DatabaseSeeder extends Seeder
{
    private int $biz;

    private array $u = [];

    public function run(): void
    {
        abort_if(app()->isProduction(), 1, 'Demo data is not for production.');
        mt_srand(7);

        $this->biz = Business::create(['name' => 'Sahyadri Constructions', 'city' => 'Karad', 'is_test' => true])->id;
        foreach ([
            'owner' => ['Aditya Kadam', 'owner'], 'manager' => ['Neha Jadhav', 'manager'], 'engineer' => ['Imran Shaikh', 'engineer'],
            'supervisor' => ['Suresh Mane', 'supervisor'], 'accounts' => ['Pooja Kulkarni', 'accountant'], 'purchase' => ['Vikram Shinde', 'purchase'],
            'store' => ['Ganesh Patil', 'storekeeper'], 'client' => ['Meera Deshpande', 'client'],
        ] as $key => [$name, $role]) {
            $this->u[$key] = User::create(['business_id' => $this->biz, 'name' => $name, 'email' => "{$key}@siteview.test", 'phone' => '98220 0000'.count($this->u),
                'password' => 'siteview-demo', 'role' => $role, 'is_active' => true]);
        }

        $materials = [];
        foreach ([['Cement OPC 53', 'Cement', 'bags', 60, 38500], ['Steel TMT 12mm', 'Steel', 'kg', 500, 6200], ['River sand', 'Aggregate', 'brass', 2, 720000], ['20mm aggregate', 'Aggregate', 'brass', 2, 340000],
            ['Red bricks', 'Masonry', 'pcs', 2000, 900], ['Floor tiles 2x2', 'Finishing', 'boxes', 20, 98000], ['PVC conduit 25mm', 'Electrical', 'pcs', 40, 8500], ['Exterior paint', 'Paint', 'litres', 0, 32000]] as [$n, $c, $unit, $min, $rate]) {
            $materials[$n] = Material::create(['business_id' => $this->biz, 'name' => $n, 'category' => $c, 'unit' => $unit, 'min_stock' => $min, 'last_rate' => $rate]);
        }

        $party = [];
        foreach ([['Koyna Cement Agency', 'supplier', 0], ['Shree Steel Traders', 'supplier', 4500000], ['Krishna Sand Suppliers', 'supplier', 0], ['Balaji Electricals', 'contractor', 0], ['Patil RCC Works', 'contractor', 0],
            ['Om Plumbing', 'contractor', 0], ['Karad Tiles House', 'supplier', 0], ['Meera Deshpande', 'client', 0], ['Rane Family', 'client', 0], ['Satara Retail LLP', 'client', 0], ['Joshi Clinic', 'client', 0]] as [$n, $t, $o]) {
            $party[$n] = Party::create(['business_id' => $this->biz, 'name' => $n, 'type' => $t, 'opening_balance' => $o]);
        }

        $workers = [];
        foreach ([['Ramesh Pawar', 'Mason', 850], ['Dilip Kamble', 'Mason', 850], ['Santosh More', 'Bar bender', 900], ['Ajay Chavan', 'Helper', 550], ['Sunita Kale', 'Helper', 550], ['Raju Yadav', 'Carpenter', 950],
            ['Mahesh Gaikwad', 'Helper', 550], ['Anil Salunkhe', 'Mason', 850], ['Lata Bhosale', 'Helper', 550], ['Prakash Naik', 'Electrician', 1000]] as [$n, $s, $w]) {
            $workers[] = Worker::create(['business_id' => $this->biz, 'name' => $n, 'skill' => $s, 'daily_wage' => $w * 100]);
        }

        // name, client, place, category, floors, days ago, days left, contract, budget (rupees), stage completion
        $sites = [
            ['Deshpande Residence', 'Meera Deshpande', 'Vidyanagar, Karad', 'residential', 3, 210, 120, 9800000, 7900000, [100, 100, 100, 100, 100, 70, 45, 40, 10, 0, 0, 0]],
            ['Krishna Heights', 'Rane Family', 'Malkapur, Karad', 'residential', 6, 260, 190, 34000000, 13500000, [100, 100, 100, 100, 55, 10, 0, 0, 0, 0, 0, 0]],
            ['Satara Market Hall', 'Satara Retail LLP', 'Powai Naka, Satara', 'commercial', 2, 60, 300, 21000000, 16800000, [100, 100, 45, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
            ['Joshi Clinic Renovation', 'Joshi Clinic', 'Shivaji Nagar, Kolhapur', 'renovation', 1, 150, 12, 3600000, 2700000, [100, 100, 100, 100, 100, 100, 100, 100, 100, 85, 50, 10]],
        ];

        foreach ($sites as $i => [$name, $client, $place, $category, $floors, $ago, $left, $contract, $budget, $done]) {
            $p = Project::create(['business_id' => $this->biz, 'name' => $name, 'client_name' => $client, 'location' => $place, 'category' => $category, 'status' => 'active', 'floors' => $floors,
                'start_date' => today()->subDays($ago), 'due_date' => today()->addDays($left), 'contract_amount' => $contract * 100, 'budget' => $budget * 100, 'manager_id' => $this->u['manager']->id]);
            $p->members()->sync([$this->u['owner']->id, $this->u['manager']->id, $this->u['engineer']->id, $this->u['store']->id]);
            if ($i < 2) {
                $p->members()->attach($this->u['supervisor']->id);
            }
            if ($i === 0) {
                $p->members()->attach($this->u['client']->id);
            }

            $sum = 100;
            $before = 0;
            foreach (config('siteview.stages') as $k => [$stage, $weight]) {
                $from = (int) floor(($ago + $left) * $before / $sum);
                $before += $weight;
                Stage::create(['project_id' => $p->id, 'name' => $stage, 'position' => $k, 'weight' => $weight, 'progress' => $done[$k],
                    'planned_start' => today()->subDays($ago)->addDays($from), 'planned_end' => today()->subDays($ago)->addDays((int) floor(($ago + $left) * $before / $sum) - 1)]);
            }
            $p->load('stages');
            $this->money($p, $i, $party, $client, $budget, $contract, $ago);
            $this->labour($p, $i, $workers);
            $this->materials($p, $i, $materials, $party);
            $this->site($p, $i);
        }

        AuditLog::create(['business_id' => $this->biz, 'user_id' => $this->u['owner']->id, 'action' => 'demo.created', 'subject' => 'Demo company created']);
    }

    private function bill(Project $p, string $type, ?Party $party, string $category, string $text, int $rupees, int $daysAgo, ?int $paidRupees, string $approval = 'approved', ?int $dueInDays = null): void
    {
        $t = Transaction::create(['business_id' => $this->biz, 'project_id' => $p->id, 'party_id' => $party?->id, 'type' => $type, 'voucher_no' => Voucher::next($this->biz, $type === 'income' ? 'INV' : 'EXP'),
            'category' => $category, 'description' => $text, 'amount' => $rupees * 100, 'date' => today()->subDays($daysAgo), 'due_date' => $dueInDays === null ? null : today()->addDays($dueInDays), 'approval' => $approval,
            'created_by' => $this->u[$approval === 'pending' ? 'supervisor' : 'accounts']->id, 'approved_by' => $approval === 'approved' ? $this->u['owner']->id : null]);
        if ($paidRupees) {
            Payment::create(['business_id' => $this->biz, 'transaction_id' => $t->id, 'voucher_no' => Voucher::next($this->biz, $type === 'income' ? 'REC' : 'PAY'), 'amount' => $paidRupees * 100,
                'method' => ['bank', 'upi', 'cheque'][$t->id % 3], 'date' => today()->subDays(max(0, $daysAgo - 3)), 'created_by' => $this->u['accounts']->id]);
        }
    }

    private function money(Project $p, int $i, array $party, string $client, int $budget, int $contract, int $ago): void
    {
        // Site 2 is deliberately over budget, so the dashboard has a real exception to raise.
        $spend = [0.60, 1.02, 0.17, 0.86][$i] * $budget;
        foreach ([['Koyna Cement Agency', 'Materials', 'Cement, running account', .15], ['Shree Steel Traders', 'Materials', 'TMT steel', .27], ['Krishna Sand Suppliers', 'Materials', 'Sand and aggregate', .10],
            ['Patil RCC Works', 'Contractor', 'RCC labour contract', .24], ['Balaji Electricals', 'Contractor', 'Conduit and wiring', .06], ['Om Plumbing', 'Contractor', 'Plumbing work', .05],
            [null, 'Machinery', 'JCB and mixer hire', .06], [null, 'Transport', 'Material transport', .04], [null, 'Permits', 'Municipal fees', .03]] as $k => [$who, $cat, $text, $share]) {
            foreach ([.55, .45] as $half => $part) {
                $amount = (int) round($spend * $share * $part, -2);
                $days = max(4, (int) ($ago * (.75 - .6 * $half) - $k * 5));
                $paid = $half === 0 ? $amount : ($k % 3 === 0 ? (int) round($amount * .5, -2) : ($k % 3 === 1 ? 0 : $amount));
                $this->bill($p, 'expense', $who ? $party[$who] : null, $cat, $text, $amount, $days, $paid);
            }
        }

        $billed = [[.15, .20, .20, .10], [.15, .20, .10], [.15], [.30, .30, .25]][$i];
        foreach ($billed as $k => $share) {
            $last = $k === count($billed) - 1;
            $amount = (int) round($contract * $share, -3);
            $this->bill($p, 'income', $party[$client], 'Milestone', ['Booking advance', 'Foundation complete', 'Structure complete', 'Brickwork complete'][$k], $amount,
                max(6, (int) ($ago * (.95 - .28 * $k))), $last && $i !== 2 ? (int) round($amount * .4, -3) : $amount, 'approved', $last ? [9, -6, 20, 5][$i] : null);
        }

        if ($i < 2) {
            $this->bill($p, 'expense', null, 'Site expense', 'Tarpaulin sheets and rope', 3850, 1, null, 'pending');
            $this->bill($p, 'expense', $party['Balaji Electricals'], 'Contractor', 'First floor conduit, stage 2', 64000, 0, null, 'pending');
        }
    }

    private function labour(Project $p, int $i, array $workers): void
    {
        $crew = [array_slice($workers, 0, 5), array_slice($workers, 5, 3), array_slice($workers, 8, 1), array_slice($workers, 9, 1)][$i];
        foreach (range(20, 1) as $d) {
            $date = today()->subDays($d);
            if ($date->isSunday()) {
                continue;
            }
            foreach ($crew as $w) {
                $roll = mt_rand(1, 20);
                $status = $roll === 1 ? 'absent' : ($roll < 4 ? 'half' : 'present');
                $ot = $status === 'present' && $roll > 17 ? 2 : 0;
                Attendance::create(['business_id' => $this->biz, 'project_id' => $p->id, 'worker_id' => $w->id, 'marked_by' => $this->u['supervisor']->id, 'date' => $date, 'status' => $status, 'overtime_hours' => $ot,
                    'earned' => (int) round($w->daily_wage * (['present' => 1, 'half' => .5, 'absent' => 0][$status] + $ot / 8))]);
            }
            Headcount::create(['business_id' => $this->biz, 'project_id' => $p->id, 'date' => $date, 'skill' => 'Helper', 'count' => [6, 14, 9, 3][$i] + mt_rand(0, 3)]);
            Headcount::create(['business_id' => $this->biz, 'project_id' => $p->id, 'date' => $date, 'skill' => 'Mason', 'count' => [3, 7, 4, 1][$i] + mt_rand(0, 2)]);
        }
        foreach ($crew as $k => $w) {
            WorkerPayment::create(['business_id' => $this->biz, 'project_id' => $p->id, 'worker_id' => $w->id, 'voucher_no' => Voucher::next($this->biz, 'WGE'), 'kind' => $k % 2 ? 'advance' : 'wage',
                'amount' => $w->daily_wage * ($k % 2 ? 3 : 10), 'method' => 'cash', 'date' => today()->subDays(6), 'created_by' => $this->u['accounts']->id]);
        }
    }

    private function materials(Project $p, int $i, array $m, array $party): void
    {
        $stock = [['Cement OPC 53', 420, 378, 4], ['Steel TMT 12mm', 6800, 5900, 0], ['River sand', 14, 11, 0], ['Red bricks', 26000, 19500, 400], ['PVC conduit 25mm', 180, 96, 0]];
        foreach ($stock as [$name, $in, $out, $bad]) {
            $f = [1, 2.6, .7, .3][$i];
            foreach ([['receipt', $in, 40], ['issue', -$out, 12], ['damage', -$bad, 9]] as [$type, $qty, $days]) {
                if ($qty) {
                    StockMove::create(['business_id' => $this->biz, 'project_id' => $p->id, 'material_id' => $m[$name]->id, 'user_id' => $this->u['store']->id, 'type' => $type, 'quantity' => round($qty * $f), 'date' => today()->subDays($days),
                        'note' => $type === 'damage' ? 'Broken in unloading' : null]);
                }
            }
        }
        $ask = fn ($name, $qty, $status, $extra = []) => MaterialRequest::create($extra + ['business_id' => $this->biz, 'project_id' => $p->id, 'material_id' => $m[$name]->id, 'quantity' => $qty, 'status' => $status,
            'requested_by' => $this->u['supervisor']->id, 'needed_by' => today()->addDays(2)]);
        if ($i === 0) {
            $ask('Cement OPC 53', 120, 'requested', ['note' => 'For plastering, ground floor', 'needed_by' => today()->addDay()]);
            $ask('Floor tiles 2x2', 85, 'ordered', ['party_id' => $party['Karad Tiles House']->id, 'rate' => 98000, 'po_no' => Voucher::next($this->biz, 'PO'), 'expected_on' => today()->addDays(4), 'approved_by' => $this->u['owner']->id]);
        }
        if ($i === 1) {
            $ask('Steel TMT 12mm', 2400, 'ordered', ['party_id' => $party['Shree Steel Traders']->id, 'rate' => 6200, 'po_no' => Voucher::next($this->biz, 'PO'), 'expected_on' => today()->subDays(2), 'approved_by' => $this->u['owner']->id]);
            $ask('River sand', 4, 'approved', ['approved_by' => $this->u['purchase']->id]);
        }
    }

    private function site(Project $p, int $i): void
    {
        $s = $p->stages->pluck('id', 'name');
        $task = fn ($title, $stage, $who, $status, $due, $extra = []) => Task::create($extra + ['business_id' => $this->biz, 'project_id' => $p->id, 'stage_id' => $s[$stage], 'title' => $title, 'assignee_id' => $this->u[$who]->id,
            'created_by' => $this->u['manager']->id, 'status' => $status, 'due_date' => today()->addDays($due), 'progress' => ['todo' => 0, 'in_progress' => 55, 'waiting_material' => 30, 'blocked' => 20, 'done' => 100, 'verified' => 100][$status]]);
        $sets = [
            fn () => [$a = $task('First floor brickwork, east side', 'Brickwork', 'supervisor', 'in_progress', 1, ['location' => 'First floor', 'priority' => 'high']),
                $task('Conduit in bedroom walls', 'Electrical', 'supervisor', 'in_progress', 0, ['location' => 'First floor']),
                $task('Ground floor plaster, first coat', 'Plastering', 'supervisor', 'waiting_material', -2, ['location' => 'Ground floor', 'priority' => 'high']),
                $task('Check bathroom pipe slopes', 'Plumbing', 'engineer', 'todo', 2, ['location' => 'Ground floor']),
                $task('Plaster first floor walls', 'Plastering', 'supervisor', 'todo', 9, ['depends_on_id' => $a->id]),
                $task('Terrace slab curing', 'Structure', 'supervisor', 'done', -3), $task('Column alignment check', 'Structure', 'engineer', 'verified', -12, ['verified_by' => $this->u['manager']->id])],
            fn () => [$task('Fourth floor slab shuttering', 'Structure', 'supervisor', 'in_progress', -3, ['location' => 'Fourth floor', 'priority' => 'high']), $task('Bar bending for fifth floor columns', 'Structure', 'engineer', 'waiting_material', 1),
                $task('Safety net on north face', 'Structure', 'supervisor', 'todo', 0, ['priority' => 'high']), $task('Third floor deshuttering', 'Structure', 'supervisor', 'done', -4)],
            fn () => [$task('Footing concrete, grid C and D', 'Foundation', 'engineer', 'in_progress', 3), $task('Soil report to consultant', 'Foundation', 'engineer', 'todo', 5)],
            fn () => [$task('Vitrified flooring in waiting area', 'Flooring', 'engineer', 'in_progress', 2), $task('Second coat paint, consulting rooms', 'Painting', 'engineer', 'todo', -1), $task('Snag list with Dr Joshi', 'Finishing and handover', 'manager', 'todo', 8)],
        ];
        $tasks = $sets[$i]();
        TaskComment::create(['task_id' => $tasks[0]->id, 'user_id' => $this->u['engineer']->id, 'body' => 'Keep the lintel level at 7 feet. I will check tomorrow morning.']);

        $work = [['First floor brickwork reached lintel level on the east side.', 'Electrical conduit work in bedrooms.', 'Cement will finish tomorrow.', 'Complete east wall, start plaster preparation.'],
            ['Shuttering for the fourth floor slab, 60% complete.', 'Bar bending for beams.', 'Steel delivery has not arrived.', 'Finish shuttering on the north side.'],
            ['Footing concrete completed for grid B.', 'Reinforcement for grid C.', null, 'Pour grid C.'], ['Flooring in consulting room 2 completed.', 'Skirting and grouting.', null, 'Start the waiting area.']][$i];
        foreach (range(9, 1) as $d) {
            // The market hall has gone quiet, so its missing report shows up on the dashboard.
            if (today()->subDays($d)->isSunday() || ($i === 2 && $d < 4)) {
                continue;
            }
            DailyReport::create(['business_id' => $this->biz, 'project_id' => $p->id, 'user_id' => $this->u[$i < 2 ? 'supervisor' : 'engineer']->id, 'date' => today()->subDays($d), 'weather' => ['clear', 'clear', 'cloudy', 'hot'][$d % 4],
                'work_done' => $work[0], 'work_ongoing' => $work[1], 'blockers' => $d === 1 ? $work[2] : null, 'next_plan' => $work[3]]);
        }

        foreach (glob(database_path("demo/site{$i}-*.webp")) as $k => $file) {
            $path = "b{$this->biz}/p{$p->id}/photos/".basename($file);
            Storage::disk('local')->put($path, file_get_contents($file));
            Photo::create(['business_id' => $this->biz, 'project_id' => $p->id, 'user_id' => $this->u['supervisor']->id, 'path' => $path, 'caption' => ['Front elevation', 'After deshuttering', 'This week'][$k] ?? 'Site view',
                'taken_on' => today()->subDays([45, 18, 1][$k] ?? 1), 'shared' => $i === 0]);
        }

        if ($i === 1) {
            Issue::create(['business_id' => $this->biz, 'project_id' => $p->id, 'user_id' => $this->u['engineer']->id, 'kind' => 'safety', 'severity' => 'high', 'title' => 'No safety net on the north face', 'description' => 'Work above the third floor should stop here until the net is up.', 'status' => 'open']);
        }
        if ($i !== 0) {
            return;
        }

        Issue::create(['business_id' => $this->biz, 'project_id' => $p->id, 'user_id' => $this->u['supervisor']->id, 'kind' => 'quality', 'severity' => 'medium', 'title' => 'Damp patch near staircase', 'status' => 'open']);
        $series = (string) Str::uuid();
        foreach ([1, 2] as $rev) {
            $path = "b{$this->biz}/p{$p->id}/documents/floor-plan-r{$rev}.webp";
            Storage::disk('local')->put($path, file_get_contents(database_path('demo/plan.webp')));
            Document::create(['business_id' => $this->biz, 'project_id' => $p->id, 'series' => $series, 'revision' => $rev, 'title' => 'First floor plan', 'category' => 'architectural', 'path' => $path, 'original_name' => "first-floor-plan-R{$rev}.webp",
                'status' => 'approved', 'shared' => $rev === 2, 'user_id' => $this->u['engineer']->id, 'approved_by' => $this->u['manager']->id]);
        }

        $p->update(['published_progress' => max(0, $p->progress() - 2), 'published_at' => now()->subDays(3),
            'published_stages' => $p->stages->map(fn ($x) => ['name' => $x->name, 'progress' => $x->progress, 'weight' => $x->weight, 'planned_start' => $x->planned_start->toDateString(), 'planned_end' => $x->planned_end->toDateString()])->all()]);
        foreach ([['The structure is complete. Brickwork starts on Monday.', 58, 32], ['First floor walls are coming up. Wiring pipes are going in at the same time.', $p->published_progress, 3]] as [$body, $pc, $d]) {
            $x = new ClientUpdate(['project_id' => $p->id, 'user_id' => $this->u['manager']->id, 'progress' => $pc, 'body' => $body]);
            $x->created_at = now()->subDays($d);
            $x->save();
        }
        Decision::create(['business_id' => $this->biz, 'project_id' => $p->id, 'kind' => 'decision', 'title' => 'Choose the kitchen counter stone', 'details' => 'Black granite is in the contract. Quartz costs more and stains less.', 'cost_impact' => 3800000, 'due_date' => today()->addDays(5), 'created_by' => $this->u['manager']->id]);
        Decision::create(['business_id' => $this->biz, 'project_id' => $p->id, 'kind' => 'change', 'title' => 'Add a window in the study', 'details' => 'On the garden side, if it is still possible.', 'created_by' => $this->u['client']->id]);
        Message::create(['project_id' => $p->id, 'user_id' => $this->u['client']->id, 'body' => 'Can we visit on Sunday morning?']);
        Message::create(['project_id' => $p->id, 'user_id' => $this->u['manager']->id, 'body' => 'Yes, 10 am works. Please wear closed shoes.']);
    }
}
