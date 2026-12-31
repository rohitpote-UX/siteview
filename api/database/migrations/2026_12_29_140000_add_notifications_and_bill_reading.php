<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->json('notify')->nullable(); // kinds switched off: {"reminders": false}
        });
        Schema::table('businesses', function (Blueprint $t) {
            // The owner's yes to sending bill photos to the AI service. Empty means no.
            $t->timestamp('bill_reading_at')->nullable();
            // No foreign key: on SQLite, adding one here drops and rebuilds this table, and every other table hangs from it.
            $t->unsignedBigInteger('bill_reading_by')->nullable();
        });

        // One row per phone or browser that asked for notifications.
        Schema::create('push_subscriptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            // The sign-in it belongs to. When that ends, so do its notifications.
            $t->unsignedBigInteger('token_id')->index();
            $t->char('endpoint_hash', 64)->unique();
            $t->text('endpoint');
            $t->string('p256dh', 120);
            $t->string('auth', 60);
            $t->timestamps();
        });

        // Written with the change that caused it, sent after. The unique key means nobody is told the same thing twice.
        Schema::create('notices', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->nullable()->constrained()->cascadeOnDelete();
            $t->string('key', 80);
            $t->string('kind', 20);
            $t->json('title');
            $t->json('body');
            $t->string('link', 120);
            $t->boolean('urgent')->default(false);
            $t->timestamp('created_at')->index();
            $t->timestamp('done_at')->nullable()->index(); // sent, or found to be no longer needed
            $t->unique(['user_id', 'key']);
        });

        // Every bill sent to the AI service, for the monthly limit and the cost. Not what the bill said.
        Schema::create('bill_reads', function (Blueprint $t) {
            $t->id();
            $t->foreignId('business_id')->constrained()->cascadeOnDelete();
            $t->foreignId('project_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('status', 20)->default('started');
            $t->unsignedInteger('input_tokens')->default(0);
            $t->unsignedInteger('output_tokens')->default(0);
            $t->timestamps();
            $t->index(['business_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bill_reads');
        Schema::dropIfExists('notices');
        Schema::dropIfExists('push_subscriptions');
        Schema::table('businesses', fn (Blueprint $t) => $t->dropColumn(['bill_reading_at', 'bill_reading_by']));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn('notify'));
    }
};
