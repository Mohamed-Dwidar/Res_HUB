<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    // Move balance (2026-12-02): the owner's edit of a moved balance needs a reason → who / why of the last edit, on both rows
    // (MoveBalanceService::update()). Existing rows: 0 / NULL.
    public function up(): void {
        Schema::table('extras', function (Blueprint $table) {
            $table->unsignedBigInteger('edited_by')->default(0)->after('delete_reason');
            $table->string('edit_reason', 255)->nullable()->after('edited_by');
        });
    }

    public function down(): void {
        Schema::table('extras', function (Blueprint $table) {
            $table->dropColumn(['edited_by', 'edit_reason']);
        });
    }
};
