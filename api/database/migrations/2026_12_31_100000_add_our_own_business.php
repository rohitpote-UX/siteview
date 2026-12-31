<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Our own business: what each client pays us, and what has come in. Only adds. Money is in paise. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('businesses', function (Blueprint $t) {
            $t->unsignedBigInteger('price')->nullable(); // without GST, for one period. null: not decided, 0: free
            $t->string('price_every', 10)->default('month'); // month, quarter, half, year
            $t->boolean('is_test')->default(false); // demo and trial set-ups: left out of our figures
        });
        Schema::create('platform_payments', function (Blueprint $t) {
            $t->id();
            $t->uuid('ref')->unique(); // made by the form, so a double tap cannot record the money twice
            $t->unsignedBigInteger('business_id')->index();
            $t->unsignedBigInteger('admin_id')->nullable();
            $t->string('purpose', 10); // plan, setup, other
            $t->unsignedBigInteger('amount'); // everything received, GST included
            $t->unsignedBigInteger('gst')->default(0); // the part of it that is GST
            $t->date('paid_on')->index();
            $t->date('covers_until')->nullable();
            $t->string('method', 10); // upi, bank, cash, cheque, card
            $t->string('reference', 80)->nullable();
            $t->string('note', 300)->nullable();
            $t->timestamp('void_at')->nullable();
            $t->string('void_reason', 200)->nullable();
            $t->unsignedBigInteger('void_by')->nullable();
            $t->timestamps();
        });
        // The demo company the seeder makes is not a client.
        DB::table('businesses')->whereIn('id', DB::table('users')->where('email', 'owner@siteview.test')->select('business_id'))->update(['is_test' => true]);
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_payments');
        Schema::table('businesses', fn (Blueprint $t) => $t->dropColumn(['price', 'price_every', 'is_test']));
    }
};
