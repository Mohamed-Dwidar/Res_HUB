<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

// DATA migration (2026-12-14, user): the new key "renewals.view" (the Upcoming renewals page) is part of the default "Front desk" role. Found by
// rule (no ids): every account's default role (roles.is_default = 1, not deleted) that doesn't have it yet gets it appended;
// a second run changes 0. Changed roles are recorded in `data_migration_rows` → down() takes the key out of exactly those.
// The preset = 100030::FRONT_DESK + 100076::ADDED + ADDED (EmployeeRoutesTest). A copy of 100076 with another key.
return new class extends Migration {
    const NAME = '2026_12_14_100081_add_renewals_view_to_front_desk_roles';
    const ADDED = ['renewals.view'];

    public function up(): void {
        if (!Schema::hasTable('data_migration_rows')) {
            Schema::create('data_migration_rows', function (Blueprint $table) {
                $table->id();
                $table->string('migration', 150);
                $table->string('table_name', 64);
                $table->unsignedBigInteger('row_id');
                $table->timestamp('created_at')->nullable();
                $table->unique(['migration', 'table_name', 'row_id']);
            });
        }

        DB::transaction(function () {
            $changed = 0;
            $now = now();
            foreach (DB::table('roles')->where('is_default', 1)->whereNull('deleted_at')->lockForUpdate()->get(['id', 'permissions']) as $role) {
                $permissions = json_decode($role->permissions ?: '[]', true) ?: [];
                $missing = array_values(array_diff(self::ADDED, $permissions));
                if (!$missing) {
                    continue;
                }
                DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode(array_merge($permissions, $missing))]);
                DB::table('data_migration_rows')->insertOrIgnore(['migration' => self::NAME, 'table_name' => 'roles', 'row_id' => $role->id, 'created_at' => $now]);
                $changed++;
            }
            $this->say("default roles given renewals.view: {$changed}");
        });
    }

    public function down(): void {
        if (!Schema::hasTable('data_migration_rows')) {
            return;
        }
        DB::transaction(function () {
            $ids = DB::table('data_migration_rows')->where('migration', self::NAME)->where('table_name', 'roles')->pluck('row_id');
            foreach (DB::table('roles')->whereIn('id', $ids)->get(['id', 'permissions']) as $role) {
                $permissions = json_decode($role->permissions ?: '[]', true) ?: [];
                DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode(array_values(array_diff($permissions, self::ADDED)))]);
            }
            DB::table('data_migration_rows')->where('migration', self::NAME)->delete();
            $this->say('reverted roles: ' . $ids->count());
        });
        if (DB::table('data_migration_rows')->doesntExist()) {
            Schema::drop('data_migration_rows');
        }
    }

    private function say(string $text): void {
        Log::info('Front desk renewals.view: ' . $text);
        if (app()->runningInConsole()) {
            fwrite(STDOUT, '  Front desk renewals.view: ' . $text . PHP_EOL);
        }
    }
};
