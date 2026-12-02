<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    // "Move balance" (2026-12-02): a balance moved between two packages / reservations of one member = TWO linked adjustments
    // (MoveBalanceService). move_pair_id = the other row (0 = an ordinary extra / adjustment), move_from = 1 on the source row;
    // a deleted pair keeps who deleted it and why. Existing rows: 0 / 0 / NULL = unchanged.
    public function up(): void {
        Schema::table('extras', function (Blueprint $table) {
            $table->unsignedBigInteger('move_pair_id')->default(0)->after('notes')->index();
            $table->boolean('move_from')->default(false)->after('move_pair_id');
            $table->unsignedBigInteger('deleted_by')->default(0)->after('move_from');
            $table->string('delete_reason', 255)->nullable()->after('deleted_by');
        });
    }

    public function down(): void {
        Schema::table('extras', function (Blueprint $table) {
            $table->dropIndex(['move_pair_id']);
            $table->dropColumn(['move_pair_id', 'move_from', 'deleted_by', 'delete_reason']);
        });
    }
};
