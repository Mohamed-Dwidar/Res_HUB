<?php

use Illuminate\Support\Facades\Route;
use Modules\AccountModule\app\Models\Account;
use Modules\EmployeeModule\app\Models\Employee;
use Modules\PaymentModule\app\Http\Controllers\Account\DailySummaryAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\ExpenseAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\ExpenseCategoryAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\ExtraAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\MoveBalanceAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\IncomeCategoryAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\MyShiftAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\PaymentAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\PaymentExceptionAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\PaymentMethodAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\ShiftClosingAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Account\WithholdingCertificateAccountModuleController;
use Modules\PaymentModule\app\Http\Controllers\Employee\ExpenseEmployeeModuleController;
use Modules\PaymentModule\app\Http\Controllers\Employee\ExtraEmployeeModuleController;
use Modules\PaymentModule\app\Http\Controllers\Employee\MoveBalanceEmployeeModuleController;
use Modules\PaymentModule\app\Http\Controllers\Employee\PaymentEmployeeModuleController;
use Modules\PaymentModule\app\Http\Controllers\Employee\ShiftClosingEmployeeModuleController;
use Modules\PaymentModule\app\Http\Middleware\WithholdingEnabled;

/**
 *  Payments: added and viewed by the account and by its employees (same actions, see Concerns\PaymentActions);
 *  refund = both (into the refunder's shift); edit / delete = the account only
 */
$paymentRoutes = function ($controller) {
    Route::get('/', [$controller, 'index'])->name('index')->can('payments.view');
    Route::get('data', [$controller, 'data'])->name('data')->can('payments.view');
    // the All / Cash Out tabs: payments + expenses together (2026-10-14)
    Route::get('cash-data', [$controller, 'cashData'])->name('cash-data')->can('payments.view');
    // the member's reservations / packages drop menu of the form
    Route::get('options/payables', [$controller, 'payables'])->name('options.payables')->can('payments.form');
    Route::get('create', [$controller, 'create'])->name('create')->can('payments.create');
    Route::post('/', [$controller, 'store'])->name('store')->can('payments.create');
    Route::get('{id}', [$controller, 'show'])->name('show')->can('payments.view');
    Route::get('{id}/receipt', [$controller, 'receipt'])->name('receipt')->can('payments.receipt');
    // the combined invoice PDF of a reservation paid on its own / a package (2026-11-08; same right as the receipts), ?lang=ar
    Route::get('invoice/{kind}/{id}', [$controller, 'invoice'])->name('invoice')->where('kind', 'reservation|package')->can('payments.receipt');
    // edit: the owner any payment, an employee their own cash in while their shift is open (PaymentService::canEdit())
    Route::get('{id}/edit', [$controller, 'edit'])->name('edit')->can('payments.edit_own_open');
    Route::put('{id}', [$controller, 'update'])->name('update')->can('payments.edit_own_open');
    // a refund (reason required) goes into the refunder's own open shift
    // a reservation's / package's credit given back (2026-11-18): one refund linked to it, same permission
    Route::get('credit-refund/{kind}/{payableId}', [$controller, 'creditRefundForm'])->name('credit-refund')->can('payments.refund')
        ->whereIn('kind', ['reservation', 'package'])->whereNumber('payableId');
    Route::post('credit-refund/{kind}/{payableId}', [$controller, 'creditRefund'])->name('credit-refund.store')->can('payments.refund')
        ->whereIn('kind', ['reservation', 'package'])->whereNumber('payableId');
    Route::get('{id}/refund', [$controller, 'refundForm'])->name('refund')->can('payments.refund');
    Route::post('{id}/refund', [$controller, 'refund'])->name('refund.store')->can('payments.refund');
};

Route::prefix('account/payments')->name('account.payments.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $paymentRoutes(PaymentAccountModuleController::class));

// the owner only: delete (a payment of a closed shift: reason required, logged on the shift)
Route::prefix('account/payments')->name('account.payments.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('{id}/delete', [PaymentAccountModuleController::class, 'deleteForm'])->name('delete');
    Route::delete('{id}', [PaymentAccountModuleController::class, 'destroy'])->name('destroy');
});

Route::prefix('employee/payments')->name('employee.payments.')->middleware(['auth', 'user.active:' . Employee::class])
    ->group(fn () => $paymentRoutes(PaymentEmployeeModuleController::class));

/**
 *  Payment settings (payment methods, income categories): only the account manages them
 */
$settingRoutes = function ($controller) {
    Route::get('/', [$controller, 'index'])->name('index');
    Route::get('data', [$controller, 'data'])->name('data');
    Route::get('create', [$controller, 'create'])->name('create');
    Route::post('/', [$controller, 'store'])->name('store');
    Route::get('{id}/edit', [$controller, 'edit'])->name('edit');
    Route::put('{id}', [$controller, 'update'])->name('update');
    Route::patch('{id}/active', [$controller, 'toggleActive'])->name('active');
    Route::delete('{id}', [$controller, 'destroy'])->name('destroy');
};

Route::prefix('account/payment-methods')->name('account.payment-methods.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $settingRoutes(PaymentMethodAccountModuleController::class));

Route::prefix('account/income-categories')->name('account.income-categories.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $settingRoutes(IncomeCategoryAccountModuleController::class));

Route::prefix('account/expense-categories')->name('account.expense-categories.')->middleware(['auth', 'user.active:' . Account::class])
    ->group(fn () => $settingRoutes(ExpenseCategoryAccountModuleController::class));

/**
 *  Expenses (docs/payments-plan.md "Expenses"): recorded by the account and its employees into their own open shift
 *  (Concerns\ExpenseActions); edit = the owner or the recorder while their shift is open; delete = the account only
 */
$expenseRoutes = function ($controller) {
    Route::get('/', [$controller, 'index'])->name('index')->can('expenses.view');
    Route::get('data', [$controller, 'data'])->name('data')->can('expenses.view');
    Route::get('create', [$controller, 'create'])->name('create')->can('expenses.create');
    Route::post('/', [$controller, 'store'])->name('store')->can('expenses.create');
    Route::get('{id}', [$controller, 'show'])->name('show')->can('expenses.view');
    Route::get('{id}/attachment', [$controller, 'attachment'])->name('attachment')->can('expenses.view');
    // edit: the owner, or the recorder while their shift is open (2026-11-01, ExpenseService::canEdit())
    Route::get('{id}/edit', [$controller, 'edit'])->name('edit')->can('expenses.edit_own_open');
    Route::put('{id}', [$controller, 'update'])->name('update')->can('expenses.edit_own_open');
};

Route::prefix('account/expenses')->name('account.expenses.')->middleware(['auth', 'user.active:' . Account::class])->group(function () use ($expenseRoutes) {
    $expenseRoutes(ExpenseAccountModuleController::class);
    Route::get('{id}/delete', [ExpenseAccountModuleController::class, 'deleteForm'])->name('delete');
    Route::delete('{id}', [ExpenseAccountModuleController::class, 'destroy'])->name('destroy');
});

Route::prefix('employee/expenses')->name('employee.expenses.')->middleware(['auth', 'user.active:' . Employee::class])
    ->group(fn () => $expenseRoutes(ExpenseEmployeeModuleController::class));

/**
 *  Withholding tax certificates: only the account manages them
 */
// hidden (404) while Settings › General "Withholding tax" is off (WithholdingEnabled)
Route::prefix('account/withholding-certificates')->name('account.withholding-certificates.')->middleware(['auth', 'user.active:' . Account::class, WithholdingEnabled::class])->group(function () {
    Route::get('/', [WithholdingCertificateAccountModuleController::class, 'index'])->name('index');
    Route::get('data', [WithholdingCertificateAccountModuleController::class, 'data'])->name('data');
    Route::get('create', [WithholdingCertificateAccountModuleController::class, 'create'])->name('create');
    Route::post('/', [WithholdingCertificateAccountModuleController::class, 'store'])->name('store');
    Route::get('{id}', [WithholdingCertificateAccountModuleController::class, 'show'])->name('show');
    Route::get('{id}/edit', [WithholdingCertificateAccountModuleController::class, 'edit'])->name('edit');
    Route::put('{id}', [WithholdingCertificateAccountModuleController::class, 'update'])->name('update');
    Route::delete('{id}', [WithholdingCertificateAccountModuleController::class, 'destroy'])->name('destroy');
    Route::get('{id}/attachment', [WithholdingCertificateAccountModuleController::class, 'attachment'])->name('attachment');
});

/**
 *  ONE closing level, the shift (docs/payments-plan.md §2b, 2026-10-13): every login closes its own shift (My Shift);
 *  the account also sees the Daily Summary (read only) and views / closes its employees' shifts (on their behalf)
 */
Route::prefix('account/daily-summary')->name('account.daily-summary.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    // ?date= (default today)
    Route::get('/', [DailySummaryAccountModuleController::class, 'index'])->name('index');
});

// Payment Exceptions (2026-10-27, the account only, read only): late entries, edits, deletions, employees' big cash outs
Route::prefix('account/payment-exceptions')->name('account.payment-exceptions.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    // ?tab= late | edited | deleted | expenses, ?from= / ?to= (default this month), ?user_id=
    Route::get('/', [PaymentExceptionAccountModuleController::class, 'index'])->name('index');
});

// the account's own shift (MyShiftActions, the same page as the employees')
Route::prefix('account/shift')->name('account.shift.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('/', [MyShiftAccountModuleController::class, 'index'])->name('index');
    Route::get('data', [MyShiftAccountModuleController::class, 'data'])->name('data');
    Route::get('confirm', [MyShiftAccountModuleController::class, 'confirm'])->name('confirm');
    Route::post('close', [MyShiftAccountModuleController::class, 'close'])->name('close');
});

// any shift of the account (view, history, reopen), an employee's open shift closed on their behalf (?user_id=)
Route::prefix('account/shifts')->name('account.shifts.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('confirm', [ShiftClosingAccountModuleController::class, 'confirm'])->name('confirm');
    Route::post('close', [ShiftClosingAccountModuleController::class, 'close'])->name('close');
    // an open shift in the popup (the Daily Summary names, 2026-10-28)
    Route::get('open', [ShiftClosingAccountModuleController::class, 'open'])->name('open');
    Route::get('{id}', [ShiftClosingAccountModuleController::class, 'show'])->name('show');
    // reopen = the closing is removed, its rows go back to the open shift (DELETE: the popup does not go back to it)
    Route::get('{id}/reopen', [ShiftClosingAccountModuleController::class, 'reopenForm'])->name('reopen');
    Route::delete('{id}/reopen', [ShiftClosingAccountModuleController::class, 'reopen'])->name('reopen.store');
});

/**
 *  The employee's shift: their open shift (own payments only), close it (confirmation popup), their past closings, the reminders
 */
// R0 (docs/roles-plan.md): only a role that collects money (shift.has)
Route::prefix('employee/shift')->name('employee.shift.')->middleware(['auth', 'user.active:' . Employee::class, 'can:shift.has'])->group(function () {
    Route::get('/', [ShiftClosingEmployeeModuleController::class, 'index'])->name('index');
    Route::get('data', [ShiftClosingEmployeeModuleController::class, 'data'])->name('data');
    Route::get('confirm', [ShiftClosingEmployeeModuleController::class, 'confirm'])->name('confirm');
    Route::post('close', [ShiftClosingEmployeeModuleController::class, 'close'])->name('close');
    // the reminders (popups) + the "still working" answer
    Route::get('reminder', [ShiftClosingEmployeeModuleController::class, 'reminder'])->name('reminder');
    Route::get('logout', [ShiftClosingEmployeeModuleController::class, 'logoutPrompt'])->name('logout-prompt');
    Route::post('still-working', [ShiftClosingEmployeeModuleController::class, 'stillWorking'])->name('still-working');
    Route::get('{id}', [ShiftClosingEmployeeModuleController::class, 'show'])->name('show');
});

/**
 *  Package extras / adjustments: the account manages them (from the package view); employees add extras (sales) only
 */
Route::prefix('account/extras')->name('account.extras.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('create', [ExtraAccountModuleController::class, 'create'])->name('create');
    Route::post('/', [ExtraAccountModuleController::class, 'store'])->name('store');
    Route::get('{id}/edit', [ExtraAccountModuleController::class, 'edit'])->name('edit');
    Route::put('{id}', [ExtraAccountModuleController::class, 'update'])->name('update');
    Route::delete('{id}', [ExtraAccountModuleController::class, 'destroy'])->name('destroy');
});
/**
 *  Move balance (2026-12-02): a package's / reservation's balance due or credit moved to another one of the same member = two
 *  linked adjustments (MoveBalanceService); employees create (extras.move), edit / delete = the owner
 */
Route::prefix('account/move-balance')->name('account.move-balance.')->middleware(['auth', 'user.active:' . Account::class])->group(function () {
    Route::get('create', [MoveBalanceAccountModuleController::class, 'create'])->name('create');
    Route::post('/', [MoveBalanceAccountModuleController::class, 'store'])->name('store');
    Route::get('{id}/edit', [MoveBalanceAccountModuleController::class, 'edit'])->name('edit');
    Route::put('{id}', [MoveBalanceAccountModuleController::class, 'update'])->name('update');
    Route::get('{id}/delete', [MoveBalanceAccountModuleController::class, 'deleteForm'])->name('delete');
    Route::delete('{id}', [MoveBalanceAccountModuleController::class, 'destroy'])->name('destroy');
});
Route::prefix('employee/move-balance')->name('employee.move-balance.')->middleware(['auth', 'user.active:' . Employee::class, 'can:extras.move'])->group(function () {
    Route::get('create', [MoveBalanceEmployeeModuleController::class, 'create'])->name('create');
    Route::post('/', [MoveBalanceEmployeeModuleController::class, 'store'])->name('store');
});
Route::prefix('employee/extras')->name('employee.extras.')->middleware(['auth', 'user.active:' . Employee::class, 'can:extras.create'])->group(function () {
    Route::get('create', [ExtraEmployeeModuleController::class, 'create'])->name('create');
    Route::post('/', [ExtraEmployeeModuleController::class, 'store'])->name('store');
});
