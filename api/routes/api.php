<?php

use App\Http\Controllers\Admin\AdminAuthController;
use App\Http\Controllers\Admin\CompanyController;
use App\Http\Controllers\Admin\DiaryController;
use App\Http\Controllers\Admin\OurBusinessController;
use App\Http\Controllers\Admin\PlanController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BillReadingController;
use App\Http\Controllers\CashController;
use App\Http\Controllers\CheckInController;
use App\Http\Controllers\ChecklistController;
use App\Http\Controllers\ContractController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\ExportController;
use App\Http\Controllers\FileController;
use App\Http\Controllers\FinanceController;
use App\Http\Controllers\LabourController;
use App\Http\Controllers\LeadController;
use App\Http\Controllers\MachineController;
use App\Http\Controllers\MaterialController;
use App\Http\Controllers\PortalController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\PushController;
use App\Http\Controllers\SiteController;
use App\Http\Controllers\TaskController;
use App\Http\Controllers\TeamController;
use Illuminate\Support\Facades\Route;

Route::middleware('throttle:10,1')->group(function () {
    Route::post('register', [AuthController::class, 'register']);
    Route::post('login', [AuthController::class, 'login']);
});
Route::get('signup', [AuthController::class, 'signup'])->middleware('throttle:60,1');

// ---- Super Admin: our own team. Separate logins, separate tokens. A company login is refused here, and ours is refused below. ----
Route::prefix('admin')->group(function () {
    Route::post('login', [AdminAuthController::class, 'login'])->middleware('throttle:5,1');
    Route::middleware(['auth:platform', 'platform'])->group(function () {
        Route::get('me', [AdminAuthController::class, 'me']);
        Route::post('logout', [AdminAuthController::class, 'logout']);
        Route::post('password', [AdminAuthController::class, 'password'])->middleware('throttle:5,1');
        Route::get('catalogue', [CompanyController::class, 'catalogue']);
        Route::get('companies', [CompanyController::class, 'index']);
        Route::post('companies', [CompanyController::class, 'store']);
        Route::get('companies/{id}', [CompanyController::class, 'show']);
        Route::patch('companies/{id}', [CompanyController::class, 'update']);
        Route::get('companies/{id}/diary', [DiaryController::class, 'index']);
        Route::post('companies/{id}/diary', [DiaryController::class, 'store']);
        Route::middleware('full.admin')->group(function () {
            Route::get('plans', [PlanController::class, 'index']);
            Route::post('plans', [PlanController::class, 'store']);
            Route::patch('plans/{id}', [PlanController::class, 'update']);
            Route::put('companies/{company}/plan', [PlanController::class, 'use']);
            Route::post('companies/{id}/owners/{user}/password', [CompanyController::class, 'ownerPassword']);
            Route::get('logs', fn (CompanyController $c) => $c->logs());
            Route::put('settings', [CompanyController::class, 'settings']);
            Route::get('business', [OurBusinessController::class, 'summary']);
            Route::get('payments', [OurBusinessController::class, 'payments']);
            Route::post('payments/{payment}/cancel', [OurBusinessController::class, 'cancel']);
            Route::get('companies/{id}/money', [OurBusinessController::class, 'company']);
            Route::put('companies/{id}/price', [OurBusinessController::class, 'price']);
            Route::post('companies/{id}/payments', [OurBusinessController::class, 'pay']);
            Route::get('staff', [AdminAuthController::class, 'index']);
            Route::post('staff', [AdminAuthController::class, 'store']);
            Route::patch('staff/{id}', [AdminAuthController::class, 'update']);
        });
    });
});

Route::get('files/{type}/{id}', FileController::class)->middleware('signed:relative')->name('file');

Route::middleware(['auth:sanctum', 'company', 'idempotent'])->group(function () {
    Route::get('me', [AuthController::class, 'me']);
    Route::patch('me', [AuthController::class, 'update']);
    Route::post('logout', [AuthController::class, 'logout']);

    // Notifications on this phone, for staff and clients alike.
    Route::get('push', [PushController::class, 'show']);
    Route::post('push', [PushController::class, 'store'])->middleware('feature:notifications');
    Route::patch('push', [PushController::class, 'choose']);
    Route::delete('push', [PushController::class, 'destroy']);
    Route::post('push/test', [PushController::class, 'test'])->middleware('throttle:5,1');

    // What a homeowner can reach. Everything here is limited to published information.
    Route::prefix('portal')->middleware('feature:portal')->group(function () {
        Route::get('projects', [PortalController::class, 'index']);
        Route::get('projects/{id}', [PortalController::class, 'show']);
        Route::post('projects/{id}/decisions', [PortalController::class, 'requestChange']);
        Route::post('projects/{id}/decisions/{decision}', [PortalController::class, 'respond']);
        Route::post('projects/{id}/quotes/{quote}', [PortalController::class, 'answerQuote'])->middleware('feature:quotes');
        Route::post('projects/{id}/messages', [PortalController::class, 'message']);
    });

    Route::middleware('staff')->group(function () {
        Route::get('dashboard', DashboardController::class);
        Route::get('assistant', [ProjectController::class, 'assistant']);
        Route::get('projects', [ProjectController::class, 'index']);
        Route::post('projects', [ProjectController::class, 'store'])->middleware('can.do:project.manage');

        Route::get('approvals', [FinanceController::class, 'approvals'])->middleware('can.do:finance.approve,material.approve');
        Route::get('finance', [FinanceController::class, 'overview'])->middleware('can.do:finance.view');

        Route::get('parties', [FinanceController::class, 'parties'])->middleware('can.do:finance.view,expense.submit,material.approve,project.manage');
        Route::post('parties', [FinanceController::class, 'storeParty'])->middleware('can.do:finance.record,material.approve,project.manage');
        Route::get('parties/{id}', [FinanceController::class, 'party'])->middleware('can.do:finance.view');

        Route::get('materials', [MaterialController::class, 'catalogue'])->middleware('feature:materials');
        Route::post('materials', [MaterialController::class, 'storeMaterial'])->middleware('can.do:stock.manage,material.approve');
        Route::get('stock', [MaterialController::class, 'stock'])->middleware('can.do:stock.manage,material.approve,finance.view');

        Route::get('workers', [LabourController::class, 'workers'])->middleware('can.do:labour.mark,labour.wages');
        Route::post('workers', [LabourController::class, 'storeWorker'])->middleware('can.do:labour.mark,labour.wages');
        Route::patch('workers/{id}', [LabourController::class, 'updateWorker'])->middleware('can.do:labour.wages');

        Route::middleware('feature:machines')->group(function () {
            Route::get('machines', [MachineController::class, 'index']);
            Route::post('machines', [MachineController::class, 'store'])->middleware('can.do:project.manage,finance.record');
            Route::patch('machines/{id}', [MachineController::class, 'update'])->middleware('can.do:project.manage,finance.record');
        });
        Route::middleware('feature:checklists')->group(function () {
            Route::get('checklists', [ChecklistController::class, 'index']);
            Route::post('checklists', [ChecklistController::class, 'store'])->middleware('can.do:project.manage');
            Route::patch('checklists/{id}', [ChecklistController::class, 'update'])->middleware('can.do:project.manage');
        });
        Route::middleware(['feature:leads', 'can.do:project.manage'])->group(function () {
            Route::get('leads', [LeadController::class, 'index']);
            Route::post('leads', [LeadController::class, 'store']);
            Route::patch('leads/{id}', [LeadController::class, 'update']);
        });
        Route::middleware('feature:petty_cash')->group(function () {
            Route::get('cash', [CashController::class, 'index'])->middleware('can.do:expense.submit,finance.view');
            Route::post('cash', [CashController::class, 'store'])->middleware('can.do:finance.record');
            Route::post('cash/{id}/void', [CashController::class, 'void'])->middleware('can.do:finance.record');
        });
        Route::get('check-ins', [CheckInController::class, 'mine'])->middleware('feature:check_in');

        Route::get('team', [TeamController::class, 'index']);
        Route::middleware('can.do:team.manage')->group(function () {
            Route::post('team', [TeamController::class, 'store']);
            Route::patch('team/{id}', [TeamController::class, 'update']);
            Route::post('team/{id}/password', [TeamController::class, 'resetPassword']);
        });
        Route::get('audit', [TeamController::class, 'audit'])->middleware('can.do:audit.view');
        Route::get('export', [ExportController::class, 'everything'])->middleware('can.do:export.all');

        Route::middleware('feature:bill_reading')->group(function () {
            Route::get('bill-reading', [BillReadingController::class, 'show']);
            Route::put('bill-reading', [BillReadingController::class, 'agree']);
        });

        Route::prefix('projects/{project}')->middleware('project')->group(function () {
            Route::get('/', [ProjectController::class, 'show']);
            Route::get('suggest', [ProjectController::class, 'suggest']);
            Route::patch('/', [ProjectController::class, 'update'])->middleware('can.do:project.manage');
            Route::patch('stages/{id}', [ProjectController::class, 'updateStage'])->middleware('can.do:project.manage,task.verify');
            Route::get('export/{sheet}', [ExportController::class, 'sheet']);

            Route::get('tasks', [TaskController::class, 'index'])->middleware('feature:tasks');
            Route::post('tasks', [TaskController::class, 'store'])->middleware(['feature:tasks', 'can.do:task.manage']);
            Route::patch('tasks/{id}', [TaskController::class, 'update'])->middleware(['feature:tasks', 'can.do:task.update,task.manage']);
            Route::post('tasks/{id}/comments', [TaskController::class, 'comment'])->middleware('feature:tasks');

            Route::get('reports', [SiteController::class, 'reports'])->middleware('feature:reports');
            Route::post('reports', [SiteController::class, 'storeReport'])->middleware(['feature:reports', 'can.do:report.submit']);
            Route::get('photos', [SiteController::class, 'photos'])->middleware('feature:reports');
            Route::post('photos', [SiteController::class, 'storePhoto'])->middleware(['feature:reports', 'can.do:report.submit']);
            Route::patch('photos/{id}', [SiteController::class, 'updatePhoto'])->middleware(['feature:reports', 'can.do:portal.manage']);
            Route::delete('photos/{id}', [SiteController::class, 'deletePhoto'])->middleware(['feature:reports', 'can.do:report.submit']);
            Route::post('photos/{id}/restore', [SiteController::class, 'restorePhoto'])->middleware(['feature:reports', 'can.do:report.submit']);
            Route::get('issues', [SiteController::class, 'issues'])->middleware('feature:issues');
            Route::post('issues', [SiteController::class, 'storeIssue'])->middleware(['feature:issues', 'can.do:issue.report']);
            Route::patch('issues/{id}', [SiteController::class, 'updateIssue'])->middleware(['feature:issues', 'can.do:task.manage,task.update']);

            Route::get('money', [FinanceController::class, 'project'])->middleware('can.do:finance.view,expense.submit');
            Route::post('transactions', [FinanceController::class, 'store'])->middleware('can.do:expense.submit');
            // Not idempotent: that keeps the database busy until the reply, and reading a photo can take a while.
            Route::post('bills/read', [BillReadingController::class, 'read'])->middleware(['can.do:expense.submit', 'throttle:10,1'])->withoutMiddleware('idempotent');
            Route::post('transactions/{id}/decide', [FinanceController::class, 'decide'])->middleware('can.do:finance.approve');
            Route::post('transactions/{id}/payments', [FinanceController::class, 'pay'])->middleware('can.do:finance.record');
            Route::post('transactions/{id}/void', [FinanceController::class, 'void'])->middleware('can.do:finance.record');
            Route::post('payments/{id}/void', [FinanceController::class, 'voidPayment'])->middleware('can.do:finance.record');

            Route::get('materials', [MaterialController::class, 'project'])->middleware('feature:materials');
            Route::post('material-requests', [MaterialController::class, 'request'])->middleware('can.do:material.request');
            Route::post('material-requests/{id}/decide', [MaterialController::class, 'decide'])->middleware('can.do:material.approve');
            Route::post('material-requests/{id}/quotes', [MaterialController::class, 'quote'])->middleware(['feature:supplier_quotes', 'can.do:material.approve']);
            Route::post('material-requests/{id}/order', [MaterialController::class, 'order'])->middleware('can.do:material.approve');
            Route::post('material-requests/{id}/receive', [MaterialController::class, 'receive'])->middleware('can.do:stock.manage');
            Route::post('stock-moves', [MaterialController::class, 'move'])->middleware('can.do:stock.manage');

            Route::get('labour', [LabourController::class, 'project'])->middleware('can.do:labour.mark,labour.wages');
            Route::post('attendance', [LabourController::class, 'mark'])->middleware('can.do:labour.mark');
            Route::post('worker-payments', [LabourController::class, 'pay'])->middleware(['feature:labour', 'can.do:finance.record']);

            Route::get('documents', [DocumentController::class, 'index'])->middleware('feature:documents');
            Route::post('documents', [DocumentController::class, 'store'])->middleware(['feature:documents', 'can.do:docs.manage']);
            Route::patch('documents/{id}', [DocumentController::class, 'update'])->middleware(['feature:documents', 'can.do:docs.manage']);

            Route::prefix('contracts')->middleware('feature:quotes,subcontracts')->group(function () {
                Route::get('/', [ContractController::class, 'index']);
                Route::post('/', [ContractController::class, 'store']);
                Route::get('{id}', [ContractController::class, 'show']);
                Route::put('{id}', [ContractController::class, 'update']);
                Route::post('{id}/status', [ContractController::class, 'status']);
                Route::post('{id}/extra', [ContractController::class, 'extra']);
                Route::post('{id}/bills', [ContractController::class, 'bill']);
                Route::post('{id}/bills/{bill}/void', [ContractController::class, 'voidBill']);
            });
            Route::middleware('feature:machines')->group(function () {
                Route::get('machines', [MachineController::class, 'project']);
                Route::post('machine-logs', [MachineController::class, 'log'])->middleware('can.do:report.submit,labour.mark,stock.manage,project.manage');
                Route::post('machine-logs/{id}/void', [MachineController::class, 'voidLog'])->middleware('can.do:report.submit,labour.mark,stock.manage,project.manage');
                Route::post('machines/{id}/bill', [MachineController::class, 'bill'])->middleware('can.do:finance.record');
            });
            Route::get('checks', [ChecklistController::class, 'project'])->middleware('feature:checklists');
            Route::post('checks', [ChecklistController::class, 'check'])->middleware(['feature:checklists', 'can.do:issue.report,report.submit,task.verify,project.manage']);
            Route::middleware('feature:check_in')->group(function () {
                Route::get('check-ins', [CheckInController::class, 'project'])->middleware('can.do:project.manage');
                Route::post('check-ins', [CheckInController::class, 'store']);
                Route::put('place', [CheckInController::class, 'place'])->middleware('can.do:project.manage');
            });

            Route::middleware('can.do:portal.manage')->group(function () {
                Route::get('client', [PortalController::class, 'manage']);
                Route::post('client/publish', [PortalController::class, 'publish']);
                Route::post('client/decisions', [PortalController::class, 'ask']);
                Route::post('client/decisions/{decision}', [PortalController::class, 'answerChange']);
                Route::post('client/messages', [PortalController::class, 'reply']);
            });
        });
    });
});
