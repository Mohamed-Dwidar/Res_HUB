{{--
    The Upcoming renewals content (UpcomingRenewalService::page()): the dates line + the state chips (counts in SQL, the Payment
    filter not applied to them), one table per subscription type ("Type (count)", the Schedule look), the rows =
    Schedule/partials/renewal-row (kind "next", + a wa.me link next to the phone), Prev / Next when more than one page.
--}}
<div class="today-summary">
    <span class="today-summary__label">Renewal dates {{ $from->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) }} → {{ $to->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) }}:</span>
    <span class="today-summary__item"><span>All</span> <b>{{ $total }}</b></span>
    @foreach ($states as $state)
        <span class="today-summary__item"><span>{{ $state['label'] }}</span> <b>{{ $state['count'] }}</b></span>
    @endforeach
</div>

@if ($rows->isEmpty())
    <div class="today-empty">No renewals in these dates.</div>
@else
    @foreach ($groups as $group)
        <section class="today-section">
            <div class="today-section__head">
                <div class="today-section__title">{{ $group['type']?->name ?? '-' }} ({{ $group['count'] }})</div>
            </div>
            <div class="table-wrap">
                <table class="data-table today-renewals">
                    <colgroup><col class="renewal-col--member"><col class="renewal-col--unit"><col class="renewal-col--date"><col class="renewal-col--price"><col class="renewal-col--payment"><col class="renewal-col--action"></colgroup>
                    <tbody>
                        <tr class="today-renewals__head"><th>Member</th><th>Unit</th><th>Renewal date</th><th class="text-center">Renewal price</th><th>Payment</th><th class="text-right">Action</th></tr>
                        @foreach ($group['rows'] as $reservation)
                            @include('reservationmodule::Schedule.partials.renewal-row', ['kind' => 'next', 'chatLink' => true])
                        @endforeach
                    </tbody>
                </table>
            </div>
        </section>
    @endforeach

    @if ($rows->lastPage() > 1)
        <div class="renewals-pager">
            <button type="button" class="btn btn-secondary btn-sm" data-live-page="{{ $rows->currentPage() - 1 }}" @disabled($rows->onFirstPage())><i data-lucide="chevron-left"></i> Previous</button>
            <span class="text-slate-500">Page {{ $rows->currentPage() }} of {{ $rows->lastPage() }} · {{ $rows->firstItem() }}–{{ $rows->lastItem() }} of {{ $total }}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-live-page="{{ $rows->currentPage() + 1 }}" @disabled(!$rows->hasMorePages())>Next <i data-lucide="chevron-right"></i></button>
        </div>
    @endif
@endif
