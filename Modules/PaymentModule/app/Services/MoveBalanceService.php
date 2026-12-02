<?php

namespace Modules\PaymentModule\app\Services;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Modules\AccountModule\app\Models\Account;
use Modules\PackageModule\app\Models\Package;
use Modules\PaymentModule\app\Models\Extra;
use Modules\ReservationModule\app\Models\Reservation;

/**
 * "Move balance" (2026-12-02, user; every account): what a package still owes (remaining > 0) or the credit (remaining < 0) of a
 * package / a reservation paid on its own (a reservation: credit only) moved to ANOTHER package / payable reservation of the SAME member = TWO linked adjustments, same date, one
 * transaction (extras.move_pair_id = the other row, move_from = 1 on the source):
 *   owed X:   source −X "Balance due moved to <target>",  target +X "Balance due moved from <source>"
 *   credit X: source +X "Credit moved to <target>",       target −X "Credit moved from <source>"
 * A credit moved into a reservation never makes its remaining negative (max = what it owes).
 * Adjustments = untaxed, not revenue (ExtraService::applyTax() / afterTax()); both refreshed (ExtraService::afterChange()).
 * Create = the owner and employees (permission extras.move; an employee's date = the business date). Edit = amount / date / note of
 * BOTH rows, delete = both — the owner only, with a reason (edited_by / edit_reason, deleted_by / delete_reason). A reservation takes an adjustment only through this (ExtraService::extraData() still refuses it by hand).
 * Rule errors = ValidationException (422 under the fields).
 */
class MoveBalanceService
{
    // reservations offered as targets (a member may have thousands): owing / credit first, then the newest
    const TARGET_LIMIT = 200;

    public function __construct(private ExtraService $extraService, private PaymentService $paymentService)
    {
    }

    // why this package / reservation can't move its balance (null = it can)
    public function sourceError(Model $source): ?string
    {
        if ($error = $this->extrableError($source)) {
            return $error;
        }
        if (!(int) $source->member_id) {
            return 'It has no member.';
        }
        $remaining = round((float) $source->remaining, 2);
        // a reservation moves only its credit (2026-12-02, user); a package: owed or credit
        if ($source instanceof Reservation) {
            return $remaining < 0 ? null : 'A reservation can only move a credit (it has none).';
        }
        return $remaining == 0 ? 'Nothing is owed and there is no credit to move.' : null;
    }

    // a package; a reservation paid on its own and counted (not cancelled-like)
    private function extrableError(Model $payable): ?string
    {
        return $this->extraService->extrableError($payable);
    }

    // [value => label] of the targets: the member's packages + payable, counted reservations, not $source itself; moving a credit:
    // only reservations that still owe (a credit never makes a reservation's remaining negative)
    public function targetOptions(Model $source): array
    {
        $credit = round((float) $source->remaining, 2) < 0;
        $accountId = $source->account_id;
        $memberId = (int) $source->member_id;
        $options = [];

        Package::where('account_id', $accountId)->where('member_id', $memberId)
            ->when($source instanceof Package, fn ($query) => $query->whereKeyNot($source->id))
            ->orderByDesc('id')->get()
            ->each(function ($package) use (&$options) {
                $options['package-' . $package->id] = 'Package ' . $this->paymentService->payableName($package) . $this->remainingText($package);
            });

        Reservation::where('account_id', $accountId)->where('member_id', $memberId)->payableAlone()
            ->whereHas('status', fn ($query) => $query->where('is_counted', 1))
            ->when($source instanceof Reservation, fn ($query) => $query->whereKeyNot($source->id))
            ->when($credit, fn ($query) => $query->where('remaining', '>', 0))
            ->with('space', 'unit')
            ->orderByRaw('remaining = 0')->orderByDesc('start_at')->limit(self::TARGET_LIMIT)->get()
            ->each(function ($reservation) use (&$options) {
                $options['reservation-' . $reservation->id] = 'Reservation ' . $this->paymentService->payableName($reservation) . $this->remainingText($reservation);
            });

        return $options;
    }

    private function remainingText(Model $payable): string
    {
        $remaining = round((float) $payable->remaining, 2);
        return $remaining > 0 ? ' — Remaining ' . number_format($remaining, 2) : ($remaining < 0 ? ' — Credit ' . number_format(-$remaining, 2) : ' — Paid');
    }

    // the business date of the account (the form's default)
    public function defaultDate($accountId): string
    {
        return (Account::settingsOf($accountId)?->businessDate() ?? today())->toDateString();
    }

    /**
     * $data: target ("package-5" | "reservation-12"), amount (> 0, ≤ |remaining|), date, notes. Returns the source row.
     */
    public function create(Model $source, array $data, Model $creator, bool $owner = false): Extra
    {
        // employees can't choose the date (like cash in): the business date
        if (!$owner) {
            $data['date'] = $this->defaultDate($source->account_id);
        }
        return DB::transaction(function () use ($source, $data, $creator) {
            // the balance read again under a row lock (two moves at once)
            $source = $source->newQuery()->with($source instanceof Reservation ? ['status'] : [])->lockForUpdate()->findOrFail($source->id);
            if ($error = $this->sourceError($source)) {
                throw ValidationException::withMessages(['amount' => $error]);
            }
            $target = $this->target($source, (string) ($data['target'] ?? ''));
            $remaining = round((float) $source->remaining, 2);
            $owed = $remaining > 0;
            $max = abs($remaining);
            // a credit into a reservation: never more than it still owes
            if (!$owed && $target instanceof Reservation) {
                $owes = round((float) $target->remaining, 2);
                if ($owes <= 0) {
                    throw ValidationException::withMessages(['target' => 'This reservation owes nothing: a credit can\'t make its remaining negative.']);
                }
                $max = min($max, $owes);
            }
            $amount = $this->amount($data, $max);
            $date = Carbon::parse($data['date'] ?? $this->defaultDate($source->account_id))->toDateString();
            $notes = trim((string) ($data['notes'] ?? '')) ?: null;
            $label = $owed ? 'Balance due moved' : 'Credit moved';

            $from = $this->row($source, $label . ' to ' . $this->name($target), $owed ? -$amount : $amount, $date, $notes, $creator, true);
            $to = $this->row($target, $label . ' from ' . $this->name($source), $owed ? $amount : -$amount, $date, $notes, $creator, false);
            $from->forceFill(['move_pair_id' => $to->id])->save();
            $to->forceFill(['move_pair_id' => $from->id])->save();

            $this->changed($source);
            $this->changed($target);

            return $from->setRelation('movePair', $to);
        });
    }

    /**
     * Edit one row of a pair = both: amount (≤ the source's balance before this move), date, note; reason required (owner only).
     */
    public function update($accountId, $id, array $data, Model $user): Extra
    {
        $reason = trim((string) ($data['reason'] ?? ''));
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => 'Write why it is changed.']);
        }
        return DB::transaction(function () use ($accountId, $id, $data, $user, $reason) {
            [$from, $to] = $this->pair($accountId, $id);
            $source = $from->extrable;
            $owed = (float) $from->amount < 0;
            $old = abs((float) $from->amount);
            // the source's balance as if this move had not been made: owed = remaining + old, credit = −(remaining − old)
            $remaining = round((float) $source->remaining, 2);
            $before = $owed ? round($remaining + $old, 2) : round($old - $remaining, 2);
            if ($before <= 0) {
                throw ValidationException::withMessages(['amount' => 'The ' . ($owed ? 'balance due' : 'credit') . ' of the source is gone: delete this move instead.']);
            }
            $max = $before;
            // a credit into a reservation: never more than it owed before this move (its remaining now + the old amount)
            if (!$owed && $to->extrable instanceof Reservation) {
                $max = min($max, round((float) $to->extrable->remaining + $old, 2));
            }
            $amount = $this->amount($data, $max);
            $date = Carbon::parse($data['date'])->toDateString();
            $notes = trim((string) ($data['notes'] ?? '')) ?: null;

            foreach ([$from, $to] as $row) {
                $signed = ($row->move_from xor !$owed) ? -$amount : $amount;
                $row->fill(['unit_price' => $signed, 'amount' => $signed, 'date' => $date, 'notes' => $notes])
                    ->forceFill(['edited_by' => $user->id, 'edit_reason' => $reason])->save();
            }
            $this->changed($from->extrable);
            $this->changed($to->extrable);

            return $from->setRelation('movePair', $to);
        });
    }

    // delete both rows (soft), with who and why
    public function delete($accountId, $id, string $reason, Model $user): Extra
    {
        return DB::transaction(function () use ($accountId, $id, $reason, $user) {
            [$from, $to] = $this->pair($accountId, $id);
            foreach ([$from, $to] as $row) {
                $row->forceFill(['deleted_by' => $user->id, 'delete_reason' => $reason])->save();
                $row->delete();
            }
            $this->changed($from->extrable);
            $this->changed($to->extrable);

            return $from->setRelation('movePair', $to);
        });
    }

    // [source row, target row] of the pair $id belongs to (404 otherwise), locked
    public function pair($accountId, $id): array
    {
        $row = Extra::where('account_id', $accountId)->where('move_pair_id', '>', 0)->lockForUpdate()->findOrFail($id);
        $other = Extra::where('account_id', $accountId)->whereKey($row->move_pair_id)->lockForUpdate()->firstOrFail();
        [$from, $to] = $row->move_from ? [$row, $other] : [$other, $row];
        foreach ([$from, $to] as $item) {
            $item->load('extrable');
            if ($item->extrable instanceof Reservation) {
                $item->extrable->load('status');
            }
        }
        return [$from, $to];
    }

    // "Package <name>" / "Reservation #id"
    public function name(?Model $payable): string
    {
        return $payable instanceof Package ? 'Package ' . $payable->name : ($payable ? 'Reservation #' . $payable->id : '-');
    }

    private function target(Model $source, string $value): Model
    {
        [$kind, $id] = array_pad(explode('-', $value, 2), 2, 0);
        $class = ExtraService::EXTRABLES[$kind] ?? null;
        $target = $class ? $class::with($class === Reservation::class ? ['status'] : [])->where('account_id', $source->account_id)->lockForUpdate()->find((int) $id) : null;
        if (!$target) {
            throw ValidationException::withMessages(['target' => 'Choose where the balance goes.']);
        }
        if ($target instanceof $source && $target->id === $source->id) {
            throw ValidationException::withMessages(['target' => 'Choose another package / reservation.']);
        }
        if ((int) $target->member_id !== (int) $source->member_id) {
            throw ValidationException::withMessages(['target' => 'It must belong to the same member.']);
        }
        if ($error = $this->extrableError($target)) {
            throw ValidationException::withMessages(['target' => $error]);
        }
        return $target;
    }

    private function amount(array $data, float $max): float
    {
        $amount = round((float) ($data['amount'] ?? 0), 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => 'The amount must be more than 0.']);
        }
        if ($amount > round($max, 2)) {
            throw ValidationException::withMessages(['amount' => 'The amount can\'t be more than ' . number_format($max, 2) . '.']);
        }
        return $amount;
    }

    private function row(Model $extrable, string $item, float $amount, string $date, ?string $notes, Model $creator, bool $from): Extra
    {
        $row = new Extra([
            'account_id' => $extrable->account_id, 'type' => 'adjustment', 'income_category_id' => 0, 'item' => $item,
            'quantity' => 1, 'unit_price' => $amount, 'amount' => $amount, 'date' => $date, 'notes' => $notes,
        ]);
        $row->forceFill(['move_from' => $from]);
        $row->extrable()->associate($extrable);
        $row->creatable()->associate($creator);
        $row->save();
        return $row;
    }

    // a reservation's extras_total + paid / remaining; a package's paid / remaining
    private function changed(Model $extrable): void
    {
        $this->extraService->afterChange($extrable);
    }
}
