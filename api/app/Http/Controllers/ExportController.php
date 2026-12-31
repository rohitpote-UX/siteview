<?php

namespace App\Http\Controllers;

use App\Models\Attendance;
use App\Models\Material;
use App\Models\Project;
use App\Services\Audit;
use App\Services\Stock;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use ZipArchive;

class ExportController extends Controller
{
    /** Spreadsheets run cells that start with = + - @ as formulas. Quote text that does. */
    private static function csv(iterable $rows): string
    {
        $out = fopen('php://temp', 'r+');
        fwrite($out, "\xEF\xBB\xBF"); // lets Excel read Marathi and Hindi
        $first = true;
        foreach ($rows as $row) {
            if ($first) {
                fputcsv($out, array_keys($row), escape: '');
                $first = false;
            }
            fputcsv($out, array_map(fn ($v) => is_string($v) && ! is_numeric($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'".$v : $v, $row), escape: '');
        }
        rewind($out);

        return stream_get_contents($out);
    }

    private static function rupees(?int $paise): string
    {
        return number_format(($paise ?? 0) / 100, 2, '.', '');
    }

    public function sheet(Request $request, Project $project, string $sheet)
    {
        $user = $request->user();
        $need = ['money' => 'finance.view', 'attendance' => 'labour.wages', 'materials' => 'stock.manage', 'tasks' => 'task.update'][$sheet] ?? abort(404);
        abort_unless($user->allowed($need) || ($sheet === 'materials' && $user->allowed('finance.view')), 403, 'Your role does not allow this.');

        $rows = match ($sheet) {
            'money' => $project->transactions()->with(['party', 'payments'])->when(! $user->allowed('income.view'), fn ($q) => $q->where('type', 'expense'))->orderBy('date')->get()
                ->map(fn ($t) => FinanceController::present($t))->map(fn ($t) => ['Voucher' => $t['voucher_no'], 'Date' => $t['date'], 'Type' => $t['type'], 'Category' => $t['category'], 'Party' => $t['party']['name'] ?? '',
                    'Description' => $t['description'] ?? '', 'Amount' => self::rupees($t['amount']), 'Paid' => self::rupees($t['paid']), 'Due' => self::rupees($t['due']), 'Status' => $t['status'], 'Void reason' => $t['void_reason'] ?? '']),
            'attendance' => Attendance::with('worker')->where('project_id', $project->id)->orderBy('date')->get()
                ->map(fn ($a) => ['Date' => $a->date->toDateString(), 'Worker' => $a->worker->name, 'Skill' => $a->worker->skill, 'Status' => $a->status, 'Overtime hours' => $a->overtime_hours, 'Earned' => self::rupees($a->earned)]),
            'materials' => (function () use ($project) {
                $m = Material::all()->keyBy('id');

                return Stock::balances(collect([$project->id]))->map(fn ($b) => ['Material' => $m[$b['material_id']]->name, 'Unit' => $m[$b['material_id']]->unit, 'Received' => $b['received'], 'Used' => $b['used'], 'Damaged' => $b['damaged'], 'In stock' => $b['balance']]);
            })(),
            'tasks' => $project->tasks()->with(['assignee', 'stage'])->get()->map(fn ($t) => ['Task' => $t->title, 'Stage' => $t->stage?->name ?? '', 'Assigned to' => $t->assignee?->name ?? '', 'Status' => $t->status, 'Due' => $t->due_date?->toDateString() ?? '', 'Progress' => $t->progress]),
        };

        return response(self::csv($rows), 200, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** The data promise: everything the company ever entered, files included, in open formats. */
    public function everything(Request $request)
    {
        set_time_limit(300);
        $biz = $request->user()->business_id;
        $projects = DB::table('projects')->where('business_id', $biz)->pluck('id');
        $path = tempnam(sys_get_temp_dir(), 'sv');
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);

        $byBusiness = ['projects', 'tasks', 'daily_reports', 'photos', 'issues', 'parties', 'transactions', 'payments', 'materials', 'material_requests',
            'stock_moves', 'workers', 'attendance', 'headcounts', 'worker_payments', 'documents', 'decisions', 'audit_logs',
            'contracts', 'contract_items', 'ra_bills', 'ra_bill_items', 'machines', 'machine_logs', 'checklists', 'inspections', 'leads', 'supplier_quotes', 'cash_moves', 'check_ins'];
        foreach ($byBusiness as $table) {
            $rows = DB::table($table)->where('business_id', $biz)->orderBy('id')->get();
            $zip->addFromString("data/{$table}.csv", self::csv($rows->map(fn ($r) => (array) $r)));
        }
        foreach (['stages', 'client_updates', 'messages'] as $table) {
            $zip->addFromString("data/{$table}.csv", self::csv(DB::table($table)->whereIn('project_id', $projects)->orderBy('id')->get()->map(fn ($r) => (array) $r)));
        }
        $zip->addFromString('data/task_comments.csv', self::csv(DB::table('task_comments')->whereIn('task_id', DB::table('tasks')->where('business_id', $biz)->select('id'))->get()->map(fn ($r) => (array) $r)));
        $zip->addFromString('data/team.csv', self::csv(DB::table('users')->where('business_id', $biz)->get(['id', 'name', 'email', 'phone', 'role', 'is_active', 'created_at'])->map(fn ($r) => (array) $r)));
        $zip->addFromString('READ ME.txt', 'Site View export, '.now()->format('j M Y, g:i a')."\r\n\r\ndata/ has one CSV per record type. Open them in Excel.\r\nAmount columns are in paise: divide by 100 for rupees.\r\nfiles/ has every photo, bill and document. The path columns say which file belongs to which record.\r\n");

        $disk = Storage::disk('local');
        foreach ($disk->allFiles("b{$biz}") as $file) {
            $zip->addFile($disk->path($file), "files/{$file}");
        }
        $zip->close();
        Audit::log('data.exported', 'Full company export');

        return response()->download($path, 'siteview-export-'.today()->toDateString().'.zip')->deleteFileAfterSend();
    }
}
