<?php

namespace Modules\ReservationModule\app\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Modules\AccountModule\app\Models\Account;
use Modules\ReservationModule\app\Models\Reservation;
use Modules\ReservationModule\app\Models\ReservationStatus;
use Modules\SpaceModule\app\Models\SubscriptionType;

/**
 * The "Upcoming renewals" page (2026-12-14, user): the Schedule's "Next N days" list over any range — no renewal logic of its own:
 * rows = Reservation::renewalStatus('upcoming') (period types, counted, member, end, not left, renewal date in [from, to)) with the
 * reservations list filters (Reservation::scopeFilter: search, type, space, unit); each row = Schedule/partials/renewal-row with
 * kind "next" (RenewalView). Grouped by subscription type (the Schedule's section order), counts in SQL, PER_PAGE rows a page.
 * Payment filter = the state the card shows: not renewed yet | renewed & unpaid | renewed & partially paid | renewed & paid.
 */
class UpcomingRenewalService
{
    const PER_PAGE = 50;

    const STATES = [
        'not_renewed' => 'Not renewed yet',
        'unpaid' => 'Renewed & Unpaid',
        'partial' => 'Renewed & Partially paid',
        'paid' => 'Renewed & paid',
    ];

    public function __construct(private ReservationService $reservationService)
    {
    }

    /**
     * [from, to) of the renewal dates: the picked days (date_from / date_to), else the Schedule's Next N days = the business date
     * + 1 … + N (Settings › General renewals window).
     */
    public function range(Account $account, array $filters): array
    {
        $today = $account->businessDate()->copy()->startOfDay();
        $from = $this->date($filters['date_from'] ?? null);
        $to = $this->date($filters['date_to'] ?? null);
        if ($from) {
            return [$from, ($to && $to->gte($from) ? $to : $from)->copy()->addDay()];
        }
        return [$today->copy()->addDay(), $today->copy()->addDays($account->renewalDays() + 1)];
    }

    // the date presets inside the calendar: Next N days (the setting) / 30 / 60 / 90 days, from tomorrow (the business date)
    public function presets(Account $account): array
    {
        $tomorrow = $account->businessDate()->copy()->startOfDay()->addDay();
        return collect([$account->renewalDays(), 30, 60, 90])->unique()->map(fn ($days) => [
            'label' => 'Next ' . $days . ' days', 'from' => $tomorrow->toDateString(), 'to' => $tomorrow->copy()->addDays($days - 1)->toDateString(),
        ])->values()->all();
    }

    public function page(int $accountId, Account $account, array $filters, int $page = 1): array
    {
        [$from, $to] = $this->range($account, $filters);
        $query = fn () => $this->query($accountId, $filters, $from, $to);

        // counts (SQL): per type (the group titles) and per state (the summary chips; the state filter not applied to them)
        $byType = $query()->toBase()->reorder()->groupBy('reservations.subscription_type_id')
            ->selectRaw('reservations.subscription_type_id AS type_id, COUNT(*) AS n')->pluck('n', 'type_id');
        $states = $this->query($accountId, array_diff_key($filters, ['state' => 1]), $from, $to)->toBase()->reorder()
            ->selectRaw(collect(self::STATES)->keys()->map(fn ($state) => 'COALESCE(SUM(CASE WHEN ' . $this->stateSql($state) . ' THEN 1 ELSE 0 END), 0) AS ' . $state)->implode(', '))
            ->first();

        // the types in the Schedule order (home_order, name); the rows: type, renewal date, member
        $types = SubscriptionType::where('account_id', $accountId)->orderBy('home_order')->orderBy('name')->get()->keyBy('id');
        $order = $types->keys()->map(fn ($id) => (int) $id)->implode(',') ?: '0';
        $rows = $query()
            ->with('messageLogs', 'renewedBy.member', 'renewedBy.space', 'renewedBy.unit.color', 'renewedBy.plan', 'renewedBy.package', 'renewedBy.status', 'renewedBy.messageLogs')
            ->reorder()
            ->orderByRaw("FIELD(reservations.subscription_type_id, $order)")
            ->orderByRaw(Reservation::RENEWAL_DATE_SQL)
            ->orderBy('reservations.id')
            ->paginate(self::PER_PAGE, ['reservations.*'], 'page', max(1, $page));

        // the Schedule's Next N days rows: the renewal period under the renewal date (the next one while not renewed: in memory)
        foreach ($rows as $reservation) {
            $reservation->renews_on = $reservation->renewalDate()?->toDateString();
            if (!$reservation->renewedBy) {
                $reservation->next_period = $this->reservationService->renewalOf($reservation);
            }
        }

        return [
            'from' => $from,
            'to' => $to->copy()->subDay(),
            'date' => $account->businessDate()->copy()->startOfDay(),
            'rows' => $rows,
            'groups' => collect($rows->items())->groupBy('subscription_type_id')
                ->map(fn (Collection $items, $typeId) => ['type' => $types[$typeId] ?? null, 'rows' => $items, 'count' => (int) ($byType[$typeId] ?? $items->count())]),
            'total' => $rows->total(),
            'states' => collect(self::STATES)->map(fn ($label, $state) => ['label' => $label, 'count' => (int) ($states->$state ?? 0)]),
        ];
    }

    // the account's upcoming renewals in [from, to) with the filters
    private function query(int $accountId, array $filters, Carbon $from, Carbon $to)
    {
        $list = ['search' => trim((string) ($filters['search'] ?? ''))]
            + array_intersect_key($filters, array_flip(['subscription_type_id', 'space_id', 'unit_id']));
        $query = $this->reservationService->listQuery($accountId, array_filter($list))->renewalStatus('upcoming', $from, $to);
        $state = (string) ($filters['state'] ?? '');
        if (isset(self::STATES[$state])) {
            $query->whereRaw($this->stateSql($state));
        }
        return $query;
    }

    // SQL: the state of the period's renewal (a counted, not deleted reservation with renewal_of = it) — Reservation::renewedSql() /
    // paidRenewalSql() for not renewed / paid; unpaid / partial = a renewal still owing on its own, with nothing / something paid
    private function stateSql(string $state): string
    {
        if ($state === 'not_renewed') {
            return 'NOT ' . Reservation::renewedSql();
        }
        if ($state === 'paid') {
            return Reservation::paidRenewalSql();
        }
        $notCounted = implode(',', array_map('intval', ReservationStatus::notCountedIds()) ?: [0]);
        $paid = $state === 'partial' ? 'owing_renewal.paid_amount > 0' : 'owing_renewal.paid_amount <= 0';
        return 'EXISTS (SELECT 1 FROM reservations owing_renewal WHERE owing_renewal.renewal_of = reservations.id AND owing_renewal.deleted_at IS NULL'
            . " AND owing_renewal.reservation_status_id NOT IN ({$notCounted}) AND owing_renewal.package_id = 0 AND owing_renewal.remaining > 0 AND {$paid})";
    }

    private function date($value): ?Carbon
    {
        return is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) && strtotime($value) ? Carbon::parse($value)->startOfDay() : null;
    }
}
