<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Conventions used by every table below:
 *  - Money is an integer number of paise. Never a float.
 *  - Every tenant-owned row carries business_id (see BelongsToBusiness).
 *  - Money rows are voided, never deleted.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('businesses', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('city')->nullable();
            $t->string('gstin', 15)->nullable();
            $t->timestamps();
        });

        Schema::create('users', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('email')->unique();
            $t->string('phone', 20)->nullable();
            $t->string('password');
            $t->string('role', 20);
            $t->json('permission_overrides')->nullable();
            $t->string('language', 5)->default('en');
            $t->boolean('is_active')->default(true);
            $t->rememberToken();
            $t->timestamps();
        });

        Schema::create('password_reset_tokens', function (Blueprint $t) {
            $t->string('email')->primary();
            $t->string('token');
            $t->timestamp('created_at')->nullable();
        });

        Schema::create('sessions', function (Blueprint $t) {
            $t->string('id')->primary();
            $t->foreignId('user_id')->nullable()->index();
            $t->string('ip_address', 45)->nullable();
            $t->text('user_agent')->nullable();
            $t->longText('payload');
            $t->integer('last_activity')->index();
        });

        Schema::create('counters', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('prefix', 8);
            $t->unsignedInteger('value')->default(0);
            $t->unique(['business_id', 'prefix']);
        });

        // One row per offline-capable request. Replaying a key returns the first answer.
        Schema::create('sync_receipts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->uuid('key');
            $t->string('fingerprint', 64);
            $t->unsignedSmallInteger('status')->nullable();
            $t->longText('response')->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'key']);
        });

        Schema::create('projects', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('client_name')->nullable();
            $t->string('location')->nullable();
            $t->string('category', 30)->default('residential');
            $t->string('status', 20)->default('active'); // planning, active, on_hold, completed
            $t->unsignedTinyInteger('floors')->default(3);
            $t->date('start_date');
            $t->date('due_date');
            $t->unsignedBigInteger('contract_amount')->default(0);
            $t->unsignedBigInteger('budget')->default(0);
            $t->foreignId('manager_id')->nullable()->constrained('users')->nullOnDelete();
            $t->unsignedTinyInteger('published_progress')->default(0);
            $t->json('published_stages')->nullable();
            $t->timestamp('published_at')->nullable();
            $t->timestamps();
        });

        Schema::create('project_user', function (Blueprint $t) {
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->primary(['project_id', 'user_id']);
        });

        Schema::create('stages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->unsignedSmallInteger('position');
            $t->unsignedSmallInteger('weight')->default(1);
            $t->unsignedTinyInteger('progress')->default(0);
            $t->date('planned_start');
            $t->date('planned_end');
            $t->timestamps();
        });

        Schema::create('tasks', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('stage_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('depends_on_id')->nullable()->constrained('tasks')->nullOnDelete();
            $t->string('title');
            $t->text('description')->nullable();
            $t->string('location')->nullable();
            $t->foreignId('assignee_id')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('priority', 10)->default('normal');
            $t->string('status', 20)->default('todo');
            $t->unsignedTinyInteger('progress')->default(0);
            $t->date('due_date')->nullable();
            $t->timestamp('completed_at')->nullable();
            $t->timestamps();
            $t->index(['project_id', 'status', 'due_date']);
        });

        Schema::create('task_comments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('task_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->text('body');
            $t->timestamps();
        });

        Schema::create('daily_reports', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->date('date');
            $t->string('weather', 20)->nullable();
            $t->text('work_done');
            $t->text('work_ongoing')->nullable();
            $t->text('blockers')->nullable();
            $t->text('next_plan')->nullable();
            $t->boolean('safety_incident')->default(false);
            $t->timestamps();
            $t->unique(['project_id', 'user_id', 'date']);
        });

        Schema::create('photos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('stage_id')->nullable()->constrained()->nullOnDelete();
            $t->string('path');
            $t->string('caption')->nullable();
            $t->date('taken_on');
            $t->boolean('shared')->default(false);
            $t->softDeletes();
            $t->timestamps();
            $t->index(['project_id', 'taken_on']);
        });

        Schema::create('issues', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('kind', 20)->default('other'); // quality, safety, delay, design, other
            $t->string('severity', 10)->default('medium');
            $t->string('title');
            $t->text('description')->nullable();
            $t->string('photo_path')->nullable();
            $t->string('status', 10)->default('open'); // open, fixed, closed
            $t->text('resolution')->nullable();
            $t->timestamps();
        });

        Schema::create('parties', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('type', 20); // supplier, contractor, client, other
            $t->string('phone', 20)->nullable();
            $t->string('gstin', 15)->nullable();
            // Positive: we owe them. Negative: they owe us.
            $t->bigInteger('opening_balance')->default(0);
            $t->timestamps();
        });

        // Bills. type=expense is a cost to us, type=income is billed to the client.
        Schema::create('transactions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('party_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('type', 10);
            $t->string('voucher_no', 20);
            $t->string('category', 40);
            $t->string('description')->nullable();
            $t->unsignedBigInteger('amount');
            $t->date('date');
            $t->date('due_date')->nullable();
            $t->string('approval', 10)->default('pending'); // pending, approved, rejected
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('bill_path')->nullable();
            $t->foreignId('material_request_id')->nullable()->index();
            $t->timestamp('voided_at')->nullable();
            $t->string('void_reason')->nullable();
            $t->timestamps();
            $t->unique(['business_id', 'voucher_no']);
            $t->index(['project_id', 'type', 'approval']);
        });

        Schema::create('payments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('transaction_id')->constrained()->cascadeOnDelete();
            $t->string('voucher_no', 20);
            $t->unsignedBigInteger('amount');
            $t->string('method', 15);
            $t->string('reference')->nullable();
            $t->date('date');
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('voided_at')->nullable();
            $t->string('void_reason')->nullable();
            $t->timestamps();
            $t->unique(['business_id', 'voucher_no']);
        });

        Schema::create('materials', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('category', 40)->nullable();
            $t->string('unit', 20);
            $t->decimal('min_stock', 12, 2)->default(0);
            $t->unsignedBigInteger('last_rate')->default(0);
            $t->timestamps();
        });

        Schema::create('material_requests', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->decimal('quantity', 12, 2);
            $t->decimal('received', 12, 2)->default(0);
            $t->date('needed_by')->nullable();
            $t->string('note')->nullable();
            $t->string('status', 10)->default('requested'); // requested, approved, rejected, ordered, received
            $t->foreignId('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('party_id')->nullable()->constrained()->nullOnDelete();
            $t->unsignedBigInteger('rate')->nullable();
            $t->string('po_no', 20)->nullable();
            $t->date('expected_on')->nullable();
            $t->timestamps();
        });

        Schema::create('stock_moves', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->foreignId('material_request_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('type', 12); // receipt, issue, return, damage, transfer, adjust
            $t->decimal('quantity', 12, 2); // signed: + into this site's store, - out of it
            $t->string('note')->nullable();
            $t->date('date');
            $t->timestamps();
            $t->index(['project_id', 'material_id']);
        });

        Schema::create('workers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('phone', 20)->nullable();
            $t->string('skill', 40);
            $t->unsignedBigInteger('daily_wage');
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });

        Schema::create('attendance', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('worker_id')->constrained()->restrictOnDelete();
            $t->foreignId('marked_by')->nullable()->constrained('users')->nullOnDelete();
            $t->date('date');
            $t->string('status', 10); // present, half, absent
            $t->decimal('overtime_hours', 4, 1)->default(0);
            // Wage earned that day, fixed at marking time so later rate changes never rewrite history.
            $t->unsignedBigInteger('earned')->default(0);
            $t->timestamps();
            $t->unique(['project_id', 'worker_id', 'date']);
            $t->index(['worker_id', 'date']);
        });

        // "5 masons, 8 helpers" when nobody has names. Not costed: the contractor's bill is the cost.
        Schema::create('headcounts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->date('date');
            $t->string('skill', 40);
            $t->unsignedSmallInteger('count');
            $t->timestamps();
            $t->unique(['project_id', 'date', 'skill']);
        });

        Schema::create('worker_payments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('worker_id')->constrained()->restrictOnDelete();
            $t->string('voucher_no', 20);
            $t->string('kind', 10); // wage, advance
            $t->unsignedBigInteger('amount');
            $t->string('method', 15);
            $t->date('date');
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('voided_at')->nullable();
            $t->string('void_reason')->nullable();
            $t->timestamps();
            $t->unique(['business_id', 'voucher_no']);
        });

        Schema::create('documents', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->uuid('series'); // every revision of one drawing shares a series
            $t->unsignedSmallInteger('revision')->default(1);
            $t->string('title');
            $t->string('category', 30);
            $t->string('path');
            $t->string('original_name');
            $t->string('status', 10)->default('draft'); // draft, approved
            $t->boolean('shared')->default(false);
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['series', 'revision']);
        });

        Schema::create('client_updates', function (Blueprint $t) {
            $t->id();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->unsignedTinyInteger('progress');
            $t->text('body');
            $t->timestamps();
        });

        Schema::create('decisions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->string('kind', 10); // decision (we ask), change (client asks)
            $t->string('title');
            $t->text('details')->nullable();
            $t->bigInteger('cost_impact')->default(0);
            $t->date('due_date')->nullable();
            $t->string('status', 10)->default('pending'); // pending, approved, declined
            $t->text('response')->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('responded_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('responded_at')->nullable();
            $t->timestamps();
        });

        Schema::create('messages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->text('body');
            $t->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('project_id')->nullable()->index();
            $t->string('action', 60);
            $t->string('subject', 120);
            $t->json('details')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['audit_logs', 'messages', 'decisions', 'client_updates', 'documents', 'worker_payments', 'headcounts',
            'attendance', 'workers', 'stock_moves', 'material_requests', 'materials', 'payments', 'transactions', 'parties',
            'issues', 'photos', 'daily_reports', 'task_comments', 'tasks', 'stages', 'project_user', 'projects',
            'sync_receipts', 'counters', 'sessions', 'password_reset_tokens', 'users', 'businesses'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
