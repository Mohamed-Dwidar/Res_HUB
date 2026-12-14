<?php

use Illuminate\Support\Facades\Route;
use Modules\AccountModule\app\Models\Account;
use Modules\EmployeeModule\app\Models\Employee;
use Modules\ReservationModule\app\Http\Controllers\Account\ReservationAccountModuleController;
use Modules\ReservationModule\app\Http\Controllers\Account\ReservationStatusAccountModuleController;
use Modules\ReservationModule\app\Http\Controllers\Account\ScheduleAccountModuleController;
use Modules\ReservationModule\app\Http\Controllers\Account\UpcomingRenewalAccountModuleController;
use Modules\ReservationModule\app\Http\Controllers\Employee\ReservationEmployeeModuleController;
use Modules\ReservationModule\app\Http\Controllers\Employee\ScheduleEmployeeModuleController;
use Modules\ReservationModule\app\Http\Controllers\Employee\UpcomingRenewalEmployeeModuleController;

/**
 *  Reservations: managed by the account and by its employees (same actions, see Concerns\ReservationActions)
 */
$reservationRoutes = function ($controller) {
    Route::get('/', [$controller, 'index'])->name('index')->can('reservations.view');
    Route::get('data', [$controller, 'data'])->name('data')->can('reservations.view');
    // the form's live availability check (unit + dates + times; custom.js reservationAvailability())
    Route::get('availability', [$controller, 'availability'])->name('availability')->can('reservations.form');
    // the double-tax guard: the member's VAT (manual) cash ins near the dates (custom.js reservationTax())
    Route::get('manual-vat', [$controller, 'manualVat'])->name('manual-vat')->can('reservations.form');
    Route::get('create', [$controller, 'create'])->name('create')->can('reservations.form');
    Route::post('/', [$controller, 'store'])->name('store')->can('reservations.form');
    Route::get('{id}', [$controller, 'show'])->name('show')->can('reservations.view');
    Route::get('{id}/edit', [$controller, 'edit'])->name('edit')->can('reservations.edit');
    Route::put('{id}', [$controller, 'update'])->name('update')->can('reservations.edit');
    Route::patch('{id}/status', [$controller, 'changeStatus'])->name('status')->can('reservations.status');
    // a not counted reservation (cancelled ...) back to the default counted status, after the availability check
    Route::get('{id}/restore', [$controller, 'restoreForm'])->name('restore')->can('reservations.status');
    Route::patch('{id}/restore', [$controller, 'restore'])->name('restore.store')->can('reservations.status');
    // a not renewed subscription period: marked "left" (off the Schedule page's Not renewed list) / undone
    Route::patch('{id}/left', [$controller, 'markLeft'])->name('left')->can('reservations.mark_left');
    Route::patch('{id}/left/undo', [$controller, 'undoLeft'])->name('left.undo')->can('reservations.mark_left');
    Route::delete('{id}', [$controller, 'destroy'])->name('destroy')->can('reservations.delete');
};

Route::prefix('account/reservations')->name('account.reservations.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $reservationRoutes(ReservationAccountModuleController::class));

Route::prefix('employee/reservations')->name('employee.reservations.')->middleware(['auth', 'user.active:' . Employee::class])
    ->group(fn () => $reservationRoutes(ReservationEmployeeModuleController::class));

/**
 *  The Schedule page (ScheduleActions): the same for the account (under Dashboard) and its employees (their home page);
 *  renamed from Today 2026-10-16: the old /today URLs redirect (bookmarks)
 */
$scheduleRoutes = function ($controller) {
    Route::get('/', [$controller, 'index'])->name('index')->can('schedule.view');
    Route::get('sections', [$controller, 'sections'])->name('sections')->can('schedule.view');
    Route::get('cancelled', [$controller, 'cancelled'])->name('cancelled')->can('schedule.view');
};

Route::prefix('account/schedule')->name('account.schedule.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $scheduleRoutes(ScheduleAccountModuleController::class));

Route::prefix('employee/schedule')->name('employee.schedule.')->middleware(['auth', 'user.active:' . Employee::class])
    ->group(fn () => $scheduleRoutes(ScheduleEmployeeModuleController::class));

/**
 *  Upcoming renewals (2026-12-14, UpcomingRenewalActions): the Schedule's Next N days over any range, the account + its employees
 */
$renewalRoutes = function ($controller) {
    // no permission of its own (2026-12-14, user): whoever opens the Reservations list
    Route::get('/', [$controller, 'index'])->name('index')->can('reservations.view');
    Route::get('data', [$controller, 'data'])->name('data')->can('reservations.view');
};

Route::prefix('account/renewals')->name('account.renewals.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $renewalRoutes(UpcomingRenewalAccountModuleController::class));

Route::prefix('employee/renewals')->name('employee.renewals.')->middleware(['auth', 'user.active:' . Employee::class])
    ->group(fn () => $renewalRoutes(UpcomingRenewalEmployeeModuleController::class));

Route::redirect('account/today', '/account/schedule');
Route::redirect('employee/today', '/employee/schedule');

/**
 *  Reservation statuses: only the account manages them
 */
Route::prefix('account/reservation-statuses')->name('account.reservation-statuses.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('/', [ReservationStatusAccountModuleController::class, 'index'])->name('index');
    Route::get('data', [ReservationStatusAccountModuleController::class, 'data'])->name('data');
    Route::get('create', [ReservationStatusAccountModuleController::class, 'create'])->name('create');
    Route::post('/', [ReservationStatusAccountModuleController::class, 'store'])->name('store');
    Route::get('{id}/edit', [ReservationStatusAccountModuleController::class, 'edit'])->name('edit');
    Route::put('{id}', [ReservationStatusAccountModuleController::class, 'update'])->name('update');
    Route::patch('{id}/active', [ReservationStatusAccountModuleController::class, 'toggleActive'])->name('active');
    Route::patch('{id}/default', [ReservationStatusAccountModuleController::class, 'toggleDefault'])->name('default');
    Route::delete('{id}', [ReservationStatusAccountModuleController::class, 'destroy'])->name('destroy');
});
