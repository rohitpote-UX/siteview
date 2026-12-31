<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Ready-made plans, and a diary of our calls with each client. Only adds. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_plans', function (Blueprint $t) {
            $t->id();
            $t->string('name', 60);
            $t->string('about', 200)->nullable();
            $t->unsignedBigInteger('price')->nullable(); // paise, without GST. null: not decided
            $t->string('price_every', 10)->default('month');
            $t->json('features');
            $t->unsignedInteger('max_users')->nullable();
            $t->unsignedInteger('max_projects')->nullable();
            $t->unsignedInteger('bill_limit')->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('platform_notes', function (Blueprint $t) {
            $t->id();
            $t->uuid('ref')->unique();
            $t->unsignedBigInteger('business_id')->index();
            $t->unsignedBigInteger('admin_id')->nullable();
            $t->string('kind', 10); // call, visit, message, note
            $t->text('body');
            $t->date('next_on')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
        Schema::table('businesses', function (Blueprint $t) {
            $t->unsignedBigInteger('plan_id')->nullable(); // the plan they were given. Its values were copied, so changing a plan changes nobody
            $t->date('next_call_on')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_notes');
        Schema::dropIfExists('platform_plans');
        Schema::table('businesses', fn (Blueprint $t) => $t->dropIndex(['next_call_on']));
        Schema::table('businesses', fn (Blueprint $t) => $t->dropColumn(['plan_id', 'next_call_on']));
    }
};
