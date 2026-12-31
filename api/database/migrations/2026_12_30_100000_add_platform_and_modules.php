<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Super Admin panel, features per company, and ten optional modules.
 *
 * Only adds. New columns on existing tables carry no foreign key: SQLite would rebuild the whole table for one.
 */
return new class extends Migration
{
    private const NEW = ['check_ins', 'cash_moves', 'supplier_quotes', 'leads', 'inspections', 'checklists', 'machine_logs', 'machines',
        'ra_bill_items', 'ra_bills', 'contract_items', 'contracts', 'platform_logs', 'platform_settings', 'platform_admins'];

    public function up(): void
    {
        // ---- The people who run Site View. Deliberately not in `users`: a client login can never become one. ----
        Schema::create('platform_admins', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('email')->unique();
            $t->string('password');
            $t->string('role', 10)->default('setup'); // full, setup
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('platform_settings', function (Blueprint $t) {
            $t->string('key', 40)->primary();
            $t->text('value')->nullable();
        });
        Schema::create('platform_logs', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('admin_id')->nullable();
            $t->unsignedBigInteger('business_id')->nullable()->index();
            $t->string('action', 60);
            $t->string('subject', 160);
            $t->json('details')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });

        Schema::table('businesses', function (Blueprint $t) {
            $t->string('kind', 20)->nullable();
            $t->json('features')->nullable(); // null: the core features
            $t->json('stages')->nullable(); // null: the standard stages
            $t->string('status', 10)->default('active'); // active, read_only, closed
            $t->date('ends_on')->nullable(); // read-only after this day
            $t->unsignedInteger('max_users')->nullable();
            $t->unsignedInteger('max_projects')->nullable();
            $t->unsignedInteger('bill_limit')->nullable();
            $t->text('admin_note')->nullable(); // for us, never shown to the company
        });

        // ---- Quotations to a client and work orders to a subcontractor are the same paper: items, quantities, rates. ----
        Schema::create('contracts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->string('kind', 10); // client, sub
            $t->foreignId('party_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('number', 20);
            $t->string('title', 160);
            $t->text('terms')->nullable();
            $t->decimal('gst_rate', 5, 2)->default(0);
            $t->decimal('retention_rate', 5, 2)->default(0);
            $t->decimal('tds_rate', 5, 2)->default(0);
            $t->date('valid_until')->nullable();
            $t->date('retention_until')->nullable();
            $t->string('status', 10)->default('draft'); // draft, sent, accepted, declined, cancelled, closed
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('answered_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('answered_at')->nullable();
            $t->timestamps();
            $t->unique(['business_id', 'number']);
        });
        Schema::create('contract_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contract_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('position');
            $t->string('section', 80)->nullable();
            $t->string('description', 500);
            $t->string('unit', 20);
            $t->decimal('quantity', 14, 3);
            $t->unsignedBigInteger('rate');
        });
        Schema::create('ra_bills', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contract_id')->constrained()->restrictOnDelete();
            $t->unsignedSmallInteger('number');
            $t->date('date');
            $t->date('due_date')->nullable();
            $t->string('note', 200)->nullable();
            $t->string('status', 10)->default('pending'); // pending, approved, rejected, void
            // Fixed when the bill is made. gross + gst = net + retention + tds.
            $t->unsignedBigInteger('gross');
            $t->unsignedBigInteger('gst');
            $t->unsignedBigInteger('retention');
            $t->unsignedBigInteger('tds');
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('void_reason', 200)->nullable();
            $t->timestamps();
            $t->unique(['contract_id', 'number']);
        });
        Schema::create('ra_bill_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('ra_bill_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contract_item_id')->constrained()->restrictOnDelete();
            $t->decimal('quantity', 14, 3); // measured since the last bill
        });

        // ---- Machines, own or hired ----
        Schema::create('machines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name', 80);
            $t->boolean('hired')->default(true);
            $t->foreignId('party_id')->nullable()->constrained()->nullOnDelete();
            $t->string('unit', 10)->default('hour'); // hour, day
            $t->unsignedBigInteger('rate')->default(0);
            $t->foreignId('project_id')->nullable()->constrained()->nullOnDelete(); // where it is now
            $t->date('return_on')->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('machine_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('machine_id')->constrained()->restrictOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->date('date');
            $t->decimal('quantity', 6, 2);
            $t->decimal('diesel', 8, 2)->default(0); // litres
            $t->unsignedBigInteger('amount'); // at that day's rate
            $t->string('note', 200)->nullable();
            $t->unsignedBigInteger('transaction_id')->nullable()->index(); // the hire bill it went into
            $t->timestamp('voided_at')->nullable();
            $t->timestamps();
            $t->index(['project_id', 'date']);
        });

        // ---- Quality and safety ----
        Schema::create('checklists', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name', 80);
            $t->string('kind', 10); // quality, safety
            $t->json('items');
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('inspections', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('checklist_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            // A copy of the questions as they were, so editing the checklist never rewrites an old check.
            $t->string('name', 80);
            $t->string('kind', 10);
            $t->json('answers');
            $t->boolean('passed');
            $t->string('location', 120)->nullable();
            $t->string('photo_path')->nullable();
            $t->date('date');
            $t->timestamps();
            $t->index(['project_id', 'date']);
        });

        Schema::create('leads', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->string('name', 120);
            $t->string('phone', 20)->nullable();
            $t->string('location', 160)->nullable();
            $t->string('source', 20)->default('other');
            $t->string('wants', 500)->nullable();
            $t->unsignedBigInteger('value')->nullable();
            $t->string('status', 10)->default('new'); // new, visited, quoted, won, lost
            $t->date('next_on')->nullable();
            $t->text('notes')->nullable();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
            $t->index(['business_id', 'status', 'next_on']);
        });

        Schema::create('supplier_quotes', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('material_request_id')->constrained()->cascadeOnDelete();
            $t->foreignId('party_id')->constrained()->restrictOnDelete();
            $t->unsignedBigInteger('rate'); // per unit, delivered
            $t->date('delivery_on')->nullable();
            $t->string('note', 200)->nullable();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
            $t->unique(['material_request_id', 'party_id']);
        });

        Schema::create('cash_moves', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->restrictOnDelete(); // who holds the cash
            $t->string('voucher_no', 20);
            $t->string('kind', 10); // give, return
            $t->unsignedBigInteger('amount');
            $t->date('date');
            $t->string('note', 200)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('voided_at')->nullable();
            $t->string('void_reason', 200)->nullable();
            $t->timestamps();
            $t->unique(['business_id', 'voucher_no']);
        });

        Schema::create('check_ins', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->date('date');
            $t->timestamp('in_at')->nullable();
            $t->timestamp('out_at')->nullable();
            $t->decimal('in_lat', 9, 6)->nullable();
            $t->decimal('in_lng', 9, 6)->nullable();
            $t->unsignedInteger('in_distance')->nullable(); // metres from the site point
            $t->decimal('out_lat', 9, 6)->nullable();
            $t->decimal('out_lng', 9, 6)->nullable();
            $t->unsignedInteger('out_distance')->nullable();
            $t->timestamps();
            $t->unique(['project_id', 'user_id', 'date']);
        });

        Schema::table('projects', function (Blueprint $t) {
            $t->decimal('lat', 9, 6)->nullable();
            $t->decimal('lng', 9, 6)->nullable();
        });
        Schema::table('transactions', function (Blueprint $t) {
            $t->unsignedBigInteger('ra_bill_id')->nullable()->index();
            $t->unsignedBigInteger('cash_by')->nullable()->index(); // paid from this person's site cash
        });
        Schema::table('issues', function (Blueprint $t) {
            $t->string('location', 120)->nullable();
            $t->unsignedBigInteger('assignee_id')->nullable();
            $t->date('due_date')->nullable();
        });
        Schema::table('decisions', function (Blueprint $t) {
            $t->json('options')->nullable(); // [{name, cost_impact}]
            $t->string('chosen', 120)->nullable();
        });
    }

    public function down(): void
    {
        foreach (self::NEW as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('transactions', fn (Blueprint $t) => $t->dropIndex(['ra_bill_id']));
        Schema::table('transactions', fn (Blueprint $t) => $t->dropIndex(['cash_by']));
        foreach (['businesses' => ['kind', 'features', 'stages', 'status', 'ends_on', 'max_users', 'max_projects', 'bill_limit', 'admin_note'], 'projects' => ['lat', 'lng'],
            'transactions' => ['ra_bill_id', 'cash_by'], 'issues' => ['location', 'assignee_id', 'due_date'], 'decisions' => ['options', 'chosen']] as $table => $columns) {
            Schema::table($table, fn (Blueprint $t) => $t->dropColumn($columns));
        }
    }
};
