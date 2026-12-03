<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    /**
     * "Contract first" (2026-12-03, docs/contracts-plan.md §7): a draft contract made without a reservation keeps the proposed
     * reservation's inputs in draft_data (type, space, unit, plan, dates, amount, discount, invoice requested, renewal increase);
     * reservation_id stays 0 (= none, the project's rule) until "Confirm" makes the reservation (confirmed_at / confirmed_by =
     * users.id). Existing contracts: draft_data NULL (made from a reservation), nothing changes.
     */
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->json('draft_data')->nullable()->after('values');
            $table->timestamp('confirmed_at')->nullable()->after('draft_data');
            $table->unsignedBigInteger('confirmed_by')->nullable()->after('confirmed_at');
        });
    }

    public function down(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->dropColumn(['draft_data', 'confirmed_at', 'confirmed_by']);
        });
    }
};
