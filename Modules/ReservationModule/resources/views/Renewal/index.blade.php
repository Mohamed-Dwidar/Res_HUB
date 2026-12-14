@extends(Auth::user()->userable->layout())

{{--
    Upcoming renewals (2026-12-14, user; UpcomingRenewalActions / UpcomingRenewalService): the Schedule's "Next N days" over any
    range — the same rows (Schedule/partials/renewal-row, kind "next"), one table per subscription type. Filters: renewal dates
    (presets Next N days / 30 / 60 / 90, default = Settings' N days), type → space → unit, payment (the card's state), search.
    The content = json html of {area}.renewals.data on every change (custom.js "Live report"); [data-today] + data-today-form:
    custom.js todayPage reloads it after a save in a popup (Renew, Pay, Left).
--}}
@section('title', 'Upcoming Renewals')

@section('content')
    <form id="renewals-filters" class="report-toolbar" data-report-live data-url="{{ route($area . '.renewals.data') }}" data-target="[data-renewals-body]">
        {{-- the page of the list (the Prev / Next buttons), sent, not counted / reset by Clear --}}
        <input type="hidden" name="page" value="" data-filter-keep data-live-page-input>
        <div class="filter-bar">
            <input type="search" name="search" class="{{ config('layoutmodule.form.input') }}" placeholder="Member or phone" autocomplete="off">
            {{-- empty = the Next N days of Settings (the server's default) --}}
            @include('layoutmodule::partials.date-range-filter', ['presets' => $presets, 'placeholder' => 'Next ' . $renewalDays . ' days'])
            {{-- ?subscription_type_id= (the Schedule "View all"): chosen when the page opens; Clear = All Types --}}
            <select name="subscription_type_id" class="{{ config('layoutmodule.form.select') }}" aria-label="Type" @if ($initialType && isset($types[$initialType])) data-initial="{{ $initialType }}" @endif>
                <option value="">All Types</option>
                @foreach ($types as $id => $name)
                    <option value="{{ $id }}">{{ Str::humanize($name) }}</option>
                @endforeach
            </select>
            <select name="space_id" class="{{ config('layoutmodule.form.select') }}" aria-label="Space" data-filter-parents="subscription_type_id">
                <option value="">All Spaces</option>
                @foreach ($spaces as $id => $space)
                    <option value="{{ $id }}" @class(['option-inactive' => !$space['active']]) data-match="{{ collect($space['types'])->map(fn ($type) => 'subscription_type_id:' . $type)->implode(' ') }}">{{ Str::humanize($space['name']) }}{{ $space['active'] ? '' : ' (Inactive)' }}</option>
                @endforeach
            </select>
            <select name="unit_id" class="{{ config('layoutmodule.form.select') }}" aria-label="Unit" data-filter-parents="subscription_type_id space_id" data-filter-requires="space_id" hidden>
                <option value="">All Units</option>
                @foreach ($units as $id => $unit)
                    <option value="{{ $id }}" @class(['option-inactive' => !$unit['active']]) data-match="space_id:{{ $unit['space_id'] }} subscription_type_id:{{ $unit['subscription_type_id'] }}">{{ $unit['name'] }}{{ $unit['active'] ? '' : ' (Inactive)' }}</option>
                @endforeach
            </select>
            <select name="state" class="{{ config('layoutmodule.form.select') }}" aria-label="Payment">
                <option value="">All Payment States</option>
                @foreach (\Modules\ReservationModule\app\Services\UpcomingRenewalService::STATES as $value => $label)
                    <option value="{{ $value }}">{{ $label }}</option>
                @endforeach
            </select>
            @include('layoutmodule::partials.datatable-clear')
        </div>
    </form>

    <div class="today mt-5" data-renewals-body data-today data-today-form="#renewals-filters">
        <div class="box p-5 text-slate-500">Loading…</div>
    </div>
@endsection
