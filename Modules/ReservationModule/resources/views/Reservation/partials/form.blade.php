{{--
    Reservation create / edit fields. $reservation is null on create (or not saved yet: a renewal pre-filled from a subscription). Every drop menu is searchable (Tom Select).
    The drop menus chain: subscription type -> spaces -> units -> plans, all sent with the form ($placeTree, ReservationService::placeTree()
    in [data-place-tree]) and filtered in the browser (custom.js select[data-place], no request); a list with only one (active)
    option selects it (data-auto-single), so its own list follows. Unit + dates + times = the live availability line
    ([data-availability], {area}.reservations.availability); saving checks it again.
    The package locks the member, the plan fills the amount; the discount type (% or fixed amount) gives the net amount
    (custom.js "Reservation form"), the server calculates them again (and the subscription day from the start date).
    The status is not chosen here (a new reservation gets the first active status, it is changed in another place).
    $mode (optional, ContractModule "Contract first", 2026-12-03): 'contract_draft' = the standalone draft contract page (no Member
    section: the party is typed on the contract; no repeat / renewal / notes; $reservation = ReservationService::preview() of its
    draft_data, not saved) | 'contract_confirm' = Confirm a draft (the Member section = $memberChoice: the contract's typed party
    as a new member, or an existing member — the phone's match pre-chosen; no repeat / renewal).
--}}
@php
    $area = request()->routeIs('employee.*') ? 'employee' : 'account';
    $mode ??= null;
    $contractMode = $mode !== null;
    // the unit capacity (data-capacity): 1 or 0 = the number of people is 1, the field is hidden (custom.js reservationCapacity())
    $unitOptions = collect($units)->mapWithKeys(fn ($unit) => [$unit['id'] => ['name' => $unit['name'], 'data' => ['capacity' => $unit['capacity']]]])->all();
    // data-time-based: the plan reservations have a start / end time (custom.js shows the time inputs)
    // + the plan's tax type / "Invoice by default" (custom.js reservationTax(), docs/payments-plan.md §3)
    $planOptions = collect($plans)->mapWithKeys(fn ($plan) => [$plan['id'] => ['name' => $plan['name'], 'data' => ['amount' => $plan['amount'], 'time-based' => $plan['timeBased'], 'period-hours' => $plan['periodHours'], 'lease-period' => $plan['leasePeriod'],
        'vat-exempt' => $plan['vatExempt'], 'table-tax' => $plan['tableTax'], 'inclusive' => $plan['inclusive'], 'invoice-default' => $plan['invoiceDefault'],
        'increase-type' => $plan['increaseType'] ?? 'none', 'increase-value' => $plan['increaseValue'] ?? 0]]])->all();
    $packageOptions = collect($packages)->map(fn ($package) => ['name' => $package['name'], 'data' => ['member-id' => $package['member_id'], 'member-text' => $package['member_text'], 'search' => $package['member_text']]])->all();
    // the date / time inputs need Y-m-d / H:i values (the browser shows them in the user's format)
    // create: today, now -> in 1 hour (pre-filled from the Schedule page: its start -> in 1 hour); edit / renew: the saved values
    // (the times only for a time based plan)
    $now = now();
    $prefilled = $reservation && !$reservation->exists && !$reservation->plan_id;
    $fresh = !$reservation || $prefilled;
    $startDefault = $prefilled && $reservation->start_at ? $reservation->start_at : $now;
    $endDefault = $startDefault->copy()->addHour();
    $timeBased = (bool) $reservation?->plan?->is_time_based;
    $startAt = old('start_at', $fresh ? $startDefault->format('Y-m-d') : $reservation->start_at?->format('Y-m-d'));
    $endAt = $fresh ? $endDefault->format('Y-m-d') : $reservation->end_at?->format('Y-m-d');
    $startTime = old('start_time', $fresh ? $startDefault->format('H:i') : ($timeBased ? $reservation->start_at?->format('H:i') : null));
    $endTime = old('end_time', $fresh ? $endDefault->format('H:i') : ($timeBased ? $reservation->end_at?->format('H:i') : null));
    // a new reservation at night (before the cutoff of Settings › General): a full day one is for the business date (the day
    // before), a time based one for now — custom.js reservationTimeBased() switches the untouched dates with the plan
    $nightDates = '';
    $businessDate = \Modules\AccountModule\app\Models\Account::current()?->businessDate();
    if (!$reservation && $businessDate && !$businessDate->isSameDay($now)) {
        $nightDates = ' data-business-date="' . $businessDate->format('Y-m-d') . '"';
        $startAt = old('start_at', $businessDate->format('Y-m-d'));
        $endAt = $businessDate->format('Y-m-d');
    }
    // "Renewal of #": the account's edit form only (a mistake fix); the Renew form sends it hidden
    $renewalField = $reservation?->exists && $area === 'account' && $reservation->isPeriod();
    // the Renew form (?renew=ID): member, package and subscription type stay the renewed period's (hidden, shown as text; the
    // service enforces them too), no repeat; place, plan, dates and amounts can change
    $renewing = $reservation && !$reservation->exists && $reservation->renewal_of;
    $renewed = $renewing ? $reservation->renewalOf : null;
    // opened from the Schedule page (+ New / a timeline slot: ?subscription_type_id=): the type is fixed (hidden, with its repeat
    // flag for custom.js reservationTypeOptions()), the popup title names it (create.blade.php)
    $fixedType = !$contractMode && $reservation && !$reservation->exists && !$renewing && $reservation->subscription_type_id
        && isset($subscriptionTypes[$reservation->subscription_type_id]) ? $subscriptionTypes[$reservation->subscription_type_id] : null;
    // "Book For": a saved reservation in a package opens on Package
    $bookFor = old('book_for', $reservation?->package_id ? 'package' : 'member');
    // the anchor day of the Renew / edit form (custom.js reservationEndFromPlan(): a month plan ends by it; new = the start day)
    $anchorDay = ($renewing || $reservation?->exists) && $reservation->subscription_day ? $reservation->subscription_day : null;
    // an hourly reservation keeps its duration when the start / plan changes (custom.js reservationKeepDuration(), 2026-11-01):
    // edit, Renew and a Schedule slot (?start=) have one from the start; a fresh new form once its end is changed
    $keepDuration = $reservation?->exists || $renewing || ($prefilled && request()->filled('start')) || ($contractMode && $reservation?->plan_id);
    // the renewal increase (2026-11-12): the renewal's price = the renewed period's + its increase (the discount % kept); employees
    // can't change it (amounts read only, the service enforces it), the owner can; data-renewal-price keeps it when custom.js
    // reservationPlanAmount() would refill the amount from the plan
    $renewalPrice = $renewed?->nextRenewalPrice();
    $priceLocked = $renewalPrice !== null && $area !== 'account';
    $amountAttrs = $renewalPrice !== null ? ' data-renewal-price="' . $renewalPrice . '" data-renewal-plan="' . $renewed->plan_id . '"' . ($priceLocked ? ' data-renewal-locked readonly' : '') : '';
@endphp

@if ($renewing)
    <input type="hidden" name="renewal_of" value="{{ $reservation->renewal_of }}">
    <input type="hidden" name="member_id" value="{{ $reservation->member_id }}">
    <input type="hidden" name="package_id" value="{{ $reservation->package_id ?: '' }}">
    <input type="hidden" name="subscription_type_id" value="{{ $reservation->subscription_type_id }}">
    <div class="mb-5 text-primary">
        Renewal of <b>{{ $reservation->member?->name ?? '-' }}</b>{{ $renewed?->unit ? ' · ' . $renewed->unit->name : '' }}:
        the current period ends {{ $renewed?->realEnd()?->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) ?? '-' }}, the new one starts the day after.
        @if ($renewalPrice !== null)
            <div class="renewal-price-line">Renewal price: <b>{{ number_format($renewalPrice, 2) }}</b> ({{ $renewed->renewalIncreaseLabel() }} on {{ number_format((float) $renewed->amount, 2) }})@if ((float) $renewed->discount_percentage > 0) · discount {{ rtrim(rtrim(number_format((float) $renewed->discount_percentage, 2, '.', ''), '0'), '.') }}% kept = {{ number_format((float) $reservation->net_amount, 2) }}@endif</div>
        @endif
    </div>
    {{-- renewing a period that still owes (2026-10-29, owner AND employees): what the member will owe across their periods + a
         required reason (ReservationService::unpaidRenewalNote(): the new period's notes + reservation_events → Payment Exceptions) --}}
    @if ($renewed && $renewed->renewalDebt() > 0)
        @php
            $owing = \Modules\ReservationModule\app\Models\Reservation::owingPeriodsOf($renewed->account_id, $renewed->member_id);
            $newAmount = (float) $reservation->net_amount;
        @endphp
        <div class="mb-5 tax-warning">
            <div class="font-medium">#{{ $renewed->id }} is not fully paid. This member will owe {{ number_format($owing->sum('remaining') + $newAmount, 2) }} across {{ $owing->count() + 1 }} periods:</div>
            @foreach ($owing as $period)
                <div>#{{ $period->id }} · {{ $period->start_at?->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) }} → {{ $period->realEnd()?->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) }} · still owes {{ number_format($period->remaining, 2) }}</div>
            @endforeach
            <div>This renewal · {{ number_format($newAmount, 2) }}</div>
        </div>
        <div class="mb-5">
            @include('layoutmodule::partials.field', ['name' => 'unpaid_renewal_reason', 'label' => 'Why Renew Before It Is Paid?', 'type' => 'textarea', 'required' => true,
                'attrs' => 'maxlength="255"', 'hint' => 'Kept in the new period\'s notes and listed in Payment Exceptions › Unpaid Renewals with your name.'])
        </div>
    @endif
    <div class="form-section">Member</div>
    <dl class="detail-list">
        <div><dt>Member</dt><dd>{{ $reservation->member?->name ?? '-' }} @if ($reservation->member?->phone)<span class="text-xs text-slate-500">{{ $reservation->member->phone }}</span>@endif
            @if ($reservation->member)
                <span class="member-commitment" data-member-commitment data-member-id="{{ $reservation->member->id }}"
                    data-url="{{ route((request()->routeIs('employee.*') ? 'employee' : 'account') . '.members.commitment') }}" hidden></span>
            @endif</dd></div>
        @if ($reservation->package_id)
            <div><dt>Package</dt><dd>{{ $reservation->package?->name ?? '#' . $reservation->package_id }}</dd></div>
        @endif
    </dl>
@elseif ($mode === 'contract_draft')
    {{-- the party is typed on the contract (معلومات المستأجر); the member is chosen / made at Confirm --}}
@elseif ($mode === 'contract_confirm')
    {{-- Confirm (2026-12-03): the member = a new one from the contract's typed party, or an existing one (the phone's match
         pre-chosen, any other can be searched); ContractService::confirm() --}}
    <input type="hidden" name="book_for" value="member">
    <div class="form-section">Member</div>
    <div class="grid grid-cols-1 gap-5 md:grid-cols-3">
        @include('layoutmodule::partials.field', ['name' => 'member_source', 'label' => 'Member', 'type' => 'select', 'required' => true,
            'options' => ['new' => 'New member from the contract', 'existing' => 'Existing member'], 'value' => $memberChoice['source']])
    </div>
    <div class="mt-3" data-show-if="member_source=new">
        <div class="text-slate-600">New member: <b dir="auto">{{ $memberChoice['new']['name'] ?: '-' }}</b> <span dir="ltr">{{ $memberChoice['new']['phone'] ?: '-' }}</span>
            @if (!empty($memberChoice['new']['legal_name'])) · <span dir="auto">{{ $memberChoice['new']['legal_name'] }}</span>@endif</div>
    </div>
    <div class="grid grid-cols-1 gap-5 mt-3 md:grid-cols-1" data-show-if="member_source=existing">
        @if ($memberChoice['match'])
            <div class="notice">This mobile belongs to <b>{{ $memberChoice['match']->name }}</b> ({{ $memberChoice['match']->phone }}): chosen below.</div>
        @endif
        @include('membermodule::partials.member-select', ['member' => $memberChoice['match'], 'required' => true, 'companies' => $companies, 'commitment' => true])
    </div>
@else
{{-- "Book for" decides the next field (user 2026-10-22): Member → the Member field + "New member" | Package → the package
     list, its member shown as text under it (custom.js reservationLockMember(); the server takes the package's member) --}}
<div class="form-section">Member</div>
<div class="grid grid-cols-1 gap-5 md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'book_for', 'label' => 'Book For', 'type' => 'select', 'required' => true,
        'options' => ['member' => 'Member', 'package' => 'Package'], 'value' => $bookFor])
</div>
<div class="grid grid-cols-1 gap-5 mt-5 md:grid-cols-1" data-show-if="book_for=package">
    {{-- as wide as the Member field (user 2026-10-22) --}}
    @include('layoutmodule::partials.field', ['name' => 'package_id', 'label' => 'Package', 'type' => 'select', 'required' => true, 'searchable' => true,
        'width' => 'long', 'options' => ['' => '- Select -'] + $packageOptions, 'value' => $reservation?->package_id ?: null,
        'hint' => 'Search by package or member name.'])
    <div class="package-member" data-package-member hidden>Member: <b data-package-member-name></b>
        <span class="member-commitment" data-member-commitment
            data-url="{{ route((request()->routeIs('employee.*') ? 'employee' : 'account') . '.members.commitment') }}" hidden></span></div>
</div>
<div class="grid grid-cols-1 gap-5 mt-5 md:grid-cols-1" data-show-if="book_for=member">
    {{-- server search + quick add (membermodule::partials.member-select) --}}
    @include('membermodule::partials.member-select', ['member' => $reservation?->member, 'required' => true, 'companies' => $companies, 'commitment' => true])
</div>
@endif

<div class="form-section mt-8">Place & Plan</div>
{{-- every active space / unit / plan of the account by type (custom.js placeOptions()) --}}
<script type="application/json" data-place-tree>@json($placeTree ?? ['spaces' => [], 'units' => [], 'plans' => []])</script>
@if ($fixedType)
    <input type="hidden" name="subscription_type_id" value="{{ $reservation->subscription_type_id }}" data-can-repeat="{{ $fixedType['data']['can-repeat'] }}" data-booking-mode="{{ $fixedType['data']['booking-mode'] }}" data-period="{{ $fixedType['data']['period'] ?? 0 }}">
@endif
@if ($mode === 'contract_draft')
{{-- the standalone draft contract (user 2026-12-03): the chain starts at the contract's template (above):
     Template -> Subscription Type (of its units) -> Space (with its units of that type) -> Unit (of the template) -> Plan; no Number of
     People (a reservation's, not the contract's: 1, set on Confirm); $placeTree / $spaces / $subscriptionTypes / $units =
     ContractService::standalonePlaceOptions(), keys in data-place-key --}}
<div class="grid grid-cols-1 gap-5 md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'subscription_type_id', 'label' => 'Subscription Type', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $subscriptionTypes, 'value' => $reservation?->subscription_type_id ?: null,
        'attrs' => 'data-place="types" data-parent="contract_template_id" data-place-key="contract_template_id" data-auto-single data-none="No units on this template"' . (empty($subscriptionTypes) ? ' disabled' : '')])
</div>
<div class="grid grid-cols-1 gap-5 mt-5 md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'space_id', 'label' => 'Space', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $spaces, 'value' => $reservation?->space_id,
        'attrs' => 'data-place="spaces" data-parent="subscription_type_id" data-place-key="contract_template_id subscription_type_id" data-auto-single data-none="No spaces"' . (empty($spaces) ? ' disabled' : '')])
    @include('layoutmodule::partials.field', ['name' => 'unit_id', 'label' => 'Unit', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $unitOptions, 'value' => $reservation?->unit_id,
        'attrs' => 'data-place="units" data-parent="space_id" data-place-key="contract_template_id subscription_type_id space_id" data-auto-single data-none="No active units on this template for this space and type"' . (empty($unitOptions) ? ' disabled' : '')])
@else
@unless ($renewing || $fixedType)
<div class="grid grid-cols-1 gap-5 md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'subscription_type_id', 'label' => 'Subscription Type', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $subscriptionTypes, 'value' => $reservation?->subscription_type_id ?: null,
        'hint' => empty($subscriptionTypes) ? 'No subscription types yet, add them from Spaces > Subscription Types.' : 'The spaces with this subscription type are shown.'])
</div>
@endunless
<div class="grid grid-cols-1 gap-5 {{ $renewing || $fixedType ? '' : 'mt-5' }} md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'space_id', 'label' => 'Space', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $spaces, 'value' => $reservation?->space_id,
        'attrs' => 'data-place="spaces" data-parent="subscription_type_id" data-auto-single data-none="No spaces with this subscription type"' . (empty($spaces) ? ' disabled' : '')])
    @include('layoutmodule::partials.field', ['name' => 'unit_id', 'label' => 'Unit', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $unitOptions, 'value' => $reservation?->unit_id,
        'attrs' => 'data-place="units" data-parent="space_id" data-also="subscription_type_id" data-auto-single data-none="No active units for this space and subscription type"' . (empty($unitOptions) ? ' disabled' : '')])
@endif
    @include('layoutmodule::partials.field', ['name' => 'plan_id', 'label' => 'Plan', 'type' => 'select', 'required' => true, 'searchable' => true,
        'options' => ['' => '- Select -'] + $planOptions, 'value' => $reservation?->plan_id,
        'attrs' => 'data-place="plans" data-parent="unit_id" data-auto-single data-none="No plans for this unit"' . (empty($planOptions) ? ' disabled' : ''),
        'hint' => 'The amount is filled from the plan.'])
    {{-- the Renew form keeps the renewed period's number of people (hidden); the standalone draft contract: none (1) --}}
    @if ($mode === 'contract_draft')
        <input type="hidden" name="number_of_peoples" value="1">
    @elseif ($renewing)
        <input type="hidden" name="number_of_peoples" value="{{ $reservation->number_of_peoples ?: 1 }}">
    @else
        @include('layoutmodule::partials.field', ['name' => 'number_of_peoples', 'label' => 'Number of People', 'type' => 'number', 'required' => true,
        'value' => $reservation?->number_of_peoples ?? 1, 'attrs' => 'min="1" step="1" max="100000"', 'hint' => 'Not more than the unit capacity.'])
    @endif
</div>

<div class="form-section mt-8">Dates</div>
{{-- one line, three columns (user 2026-12-03): Start Date | End Date | (empty) --}}
<div class="grid grid-cols-1 gap-5 md:grid-cols-3">
    <div class="date-time-pair">
        @include('layoutmodule::partials.field', ['name' => 'start_at', 'label' => 'Start Date', 'type' => 'date', 'required' => true, 'value' => $startAt,
            'attrs' => $nightDates ? $nightDates . ' data-real-date="' . $now->format('Y-m-d') . '"' : ''])
        {{-- only for a time based plan (custom.js [data-time-fields]) --}}
        <div data-time-fields>
            @include('layoutmodule::partials.field', ['name' => 'start_time', 'label' => 'Start Time', 'type' => 'time', 'required' => true, 'value' => $startTime])
        </div>
    </div>
    <div class="date-time-pair">
        {{-- always required ("The reservation continues" removed 2026-10-15: a subscription is renewed by a new period, renewal_of) --}}
        @include('layoutmodule::partials.field', ['name' => 'end_at', 'label' => 'End Date', 'type' => 'date', 'required' => true,
            'value' => old('end_at', $endAt),
            'attrs' => 'data-default-from="start_at"' . ($anchorDay ? ' data-anchor="' . $anchorDay . '"' : '') . ($keepDuration ? ' data-keep-duration' : '')
                . ($nightDates ? $nightDates . ' data-real-date="' . $endDefault->format('Y-m-d') . '"' : '')])
        <div data-time-fields>
            @include('layoutmodule::partials.field', ['name' => 'end_time', 'label' => 'End Time', 'type' => 'time', 'required' => true, 'value' => $endTime])
        </div>
    </div>
</div>
{{-- the live availability of the unit in these dates / times (custom.js reservationAvailability(); saving checks it again) --}}
<div class="availability-line" data-availability data-url="{{ route($area . '.reservations.availability') }}"
    @if ($reservation?->exists) data-ignore="{{ $reservation->id }}" @endif hidden></div>

<div class="form-section mt-8">Amount</div>
{{-- the discount (2026-11-17, user): Discount Type = Percentage or Fixed amount, only its input is shown; the net is calculated
     (custom.js reservationCalculate(), the server again: ReservationService::discountAmounts()); a fixed amount is one-off — copied
     to the next renewal only with "Repeat on renewal" (period types) --}}
@php
    $discountType = old('discount_type', (float) ($reservation?->discount_fixed ?? 0) > 0 ? 'fixed' : 'percentage');
@endphp
{{-- Amount, Discount, Net Amount — each one changes the others (custom.js reservationCalculate():
     the net typed = the discount worked out in its type; net_typed tells the server to keep that exact net) --}}
<input type="hidden" name="net_typed" value="0">
{{-- on one line (user 2026-12-03): Amount | Discount (its amount, then its type) | Net Amount --}}
<div class="grid grid-cols-1 gap-5 md:grid-cols-3">
    @include('layoutmodule::partials.field', ['name' => 'amount', 'label' => 'Amount', 'type' => 'number', 'required' => true, 'value' => $reservation?->amount ?? 0,
        'attrs' => 'min="0" step="0.01" max="99999999"' . $amountAttrs, 'hint' => $priceLocked ? 'The renewal price (the previous price + the increase).' : null])
    @include('layoutmodule::partials.discount-field', ['type' => $discountType, 'percentage' => $reservation?->discount_percentage ?? 0,
        'fixed' => $reservation?->discount_fixed ?? 0, 'locked' => $priceLocked, 'valueFirst' => true])
    @include('layoutmodule::partials.field', ['name' => 'net_amount', 'label' => 'Net Amount', 'type' => 'number', 'value' => $reservation?->net_amount ?? 0,
        'attrs' => 'min="0" step="0.01" data-net' . ($priceLocked ? ' readonly' : ''), 'hint' => $priceLocked ? null : 'Change the amount, the discount or the net: the others follow.'])
</div>
<div data-show-if="discount_type=fixed">
    <div class="mt-4" @unless ($renewing) data-type-allows="period" @endunless>
        @include('layoutmodule::partials.checkbox', ['name' => 'discount_fixed_repeat', 'label' => 'Repeat on renewal',
            'checked' => (bool) $reservation?->discount_fixed_repeat, 'hint' => 'Unticked: the next renewal has no discount (the fixed amount is one-off).'])
    </div>
</div>

{{-- the renewal increase of a period (2026-11-12): the owner sets it (new = the plan's default, custom.js reservationIncreaseDefault(), not after it was changed;
     Renew = the renewed period's, copied to the renewal); employees see it --}}
<div @unless ($renewing) data-type-allows="period" @endunless>
    @if ($area === 'account')
        <div class="form-section mt-8">Renewal Increase</div>
        <div class="grid grid-cols-1 gap-5 md:grid-cols-3">
            @include('layoutmodule::partials.field', ['name' => 'renewal_increase_type', 'label' => 'Increase on Renewal', 'type' => 'select',
                'options' => \Modules\ReservationModule\app\Models\Reservation::RENEWAL_INCREASE_TYPES,
                'value' => old('renewal_increase_type', $reservation?->renewal_increase_type ?: 'none'),
                'attrs' => $reservation?->exists || $renewing ? 'data-increase-keep' : '',
                'hint' => $renewing ? 'Copied to this renewal: its own renewal costs its price + this increase.' : 'The next renewal costs this price + the increase (the discount % is kept).'])
            <div data-show-if="renewal_increase_type=percent fixed">
                @include('layoutmodule::partials.field', ['name' => 'renewal_increase_value', 'label' => 'Increase Value', 'type' => 'number',
                    'value' => old('renewal_increase_value', (float) $reservation?->renewal_increase_value ?: null), 'attrs' => 'min="0" step="0.01" max="99999999"',
                    'hint' => 'A percent (10 = 10%) or an amount.'])
            </div>
        </div>
    @elseif ($reservation && ($label = \Modules\ReservationModule\app\Models\Reservation::increaseLabel(...\Modules\ReservationModule\app\Models\Reservation::increaseSetting($reservation->renewal_increase_type, $reservation->renewal_increase_value))))
        <div class="form-section mt-8">Renewal Increase</div>
        <div class="text-slate-600">{{ $label }} on every renewal (set by the account owner).</div>
    @endif
</div>

{{-- Taxes only when the customer requests an invoice (docs/payments-plan.md §3), once taxes apply to this reservation (the tax
     start date; a saved one keeps its tax type): the checkbox (new = the plan's "Invoice by default", Renew = the renewed
     period's), the live breakdown and the "will owe X more" warning on a paid one (custom.js reservationTax(); the server
     recalculates). Inside a package the package's invoice counts (Phase C). --}}
@php
    $taxAccount = \Modules\AccountModule\app\Models\Account::current();
    $taxesOn = $taxAccount && ($reservation?->exists
        ? \Modules\PaymentModule\app\Services\Tax\TaxSnapshot::applies($taxAccount, $reservation)
        : $taxAccount->taxesApplyTo(now()));
    $storedRule = $reservation?->exists ? \Modules\PaymentModule\app\Services\Tax\TaxRule::fromSnapshot($reservation) : null;
    // created before the (back-dated) start date was set: the owner only, never pre-ticked (Account::isBackdated())
    $backdated = $taxesOn && $reservation?->exists && $taxAccount->isBackdated($reservation->created_at);
    $taxesOn = $taxesOn && !($backdated && $area !== 'account');
    // the standalone draft contract (user 2026-12-03): no "Invoice requested" (the reservation's, chosen on Confirm)
    $taxesOn = $taxesOn && $mode !== 'contract_draft';
@endphp
@if ($taxesOn)
    <div class="tax-box" data-tax-box data-vat-rate="{{ $taxAccount->vatRate() }}" data-table-rate="{{ $taxAccount->tableTaxRate() }}"
        data-rounding="{{ $taxAccount->taxRounding() }}" data-keep="{{ $reservation?->exists || $renewing || ($contractMode && $reservation?->plan_id) ? 1 : 0 }}"
        data-in-package="{{ $renewing && $reservation->package_id ? 1 : 0 }}"
        @if ($storedRule) data-stored-plan="{{ $reservation->plan_id }}"
            data-stored="{{ json_encode(['vat' => $storedRule->vatBasisPoints(), 'table' => $storedRule->tableBasisPoints(), 'inclusive' => $storedRule->inclusive, 'rounding' => $storedRule->rounding]) }}" @endif
        @if ($reservation?->exists) data-paid="{{ (float) $reservation->paid_amount }}" data-due="{{ $reservation->totalDue() }}" data-was="{{ $reservation->invoice_requested ? 1 : 0 }}"
            data-extras="{{ json_encode(app(\Modules\PaymentModule\app\Services\ExtraService::class)->amountsOf($reservation)) }}" @endif>
        @unless ($renewing && $reservation->package_id)
            <div @unless ($renewing || $contractMode) data-show-if="book_for=member" @endunless>
                @include('layoutmodule::partials.checkbox', ['name' => 'invoice_requested', 'label' => 'Invoice requested',
                    'checked' => (bool) $reservation?->invoice_requested,
                    'hint' => 'Taxes are added only when the customer asks for an invoice (the plan sets which taxes).'])
            </div>
        @endunless
        @if ($backdated)
            <div class="{{ config('layoutmodule.form.hint') }}">Made before taxes were set up (back-dated start date): tick it only if the customer asks for an invoice. Only you (the owner) see it.</div>
        @endif
        <div class="tax-breakdown" data-tax-breakdown></div>
        <div class="tax-warning" data-tax-warning hidden></div>
        {{-- the double-tax guard: the member's VAT (manual) cash ins near the dates, while "Invoice requested" is ticked --}}
        <div class="tax-warning" data-tax-vat data-url="{{ route($area . '.reservations.manual-vat') }}" hidden></div>
    </div>
@endif

{{-- only when the subscription type can repeat (custom.js [data-type-allows]) --}}
{{-- on create only: the copies are made when it is saved (not changed on edit) --}}
@unless ($reservation?->exists || $renewing || $contractMode)
    <div data-type-allows="can-repeat">
        <div class="form-section mt-8">Repeat</div>
        @include('layoutmodule::partials.checkbox', ['name' => 'is_repeat', 'label' => 'Repeat this reservation', 'checked' => false])
        {{-- one row (user 2026-12-03): Repeat Frequency | Repeat Every | Repeat Until --}}
        <div class="grid grid-cols-1 gap-5 mt-5 md:grid-cols-3" data-show-if="is_repeat">
            <div>
                @include('layoutmodule::partials.field', ['name' => 'repeat_frequency', 'label' => 'Repeat Frequency', 'type' => 'select', 'searchable' => true, 'required' => true,
                    'options' => \Modules\ReservationModule\app\Models\Reservation::REPEAT_FREQUENCIES, 'value' => 'weekly'])
            </div>
            <div>
                @include('layoutmodule::partials.field', ['name' => 'repeat_interval', 'label' => 'Repeat Every', 'type' => 'number', 'required' => true,
                    'value' => 1, 'attrs' => 'min="1" step="1" max="365"', 'hint' => 'e.g. 2 with weekly = every 2 weeks.'])
            </div>
            <div>
                @include('layoutmodule::partials.field', ['name' => 'repeat_until', 'label' => 'Repeat Until', 'type' => 'date', 'required' => true,
                    'hint' => 'A copy of the reservation is added for each repeat until this date.'])
            </div>
        </div>
    </div>
@endunless

@if ($renewalField && !$contractMode)
    <div class="form-section mt-8">Renewal</div>
    <div class="grid grid-cols-1 gap-5 md:grid-cols-3">
        @include('layoutmodule::partials.field', ['name' => 'renewal_of', 'label' => 'Renewal of #', 'type' => 'number', 'value' => $reservation->renewal_of,
            'attrs' => 'min="1" step="1"', 'hint' => 'The reservation number of the period this one renews (empty = none). Same subscription type, not renewed by another one.'])
        {{-- the anchor day (subscription_day, 2026-10-23): a monthly renewal starts on this day of the month (the month's last day when shorter) --}}
        @include('layoutmodule::partials.field', ['name' => 'subscription_day', 'label' => 'Billing day', 'type' => 'number',
            'value' => old('subscription_day', $reservation->subscription_day ?: $reservation->start_at?->day),
            'attrs' => 'min="1" max="31" step="1"', 'hint' => 'The day of the month the subscription renews on (31 = the last day of a shorter month).'])
    </div>
@endif

@unless ($mode === 'contract_draft')
<div class="mt-5">
    @include('layoutmodule::partials.field', ['name' => 'notes', 'label' => 'Notes', 'type' => 'textarea', 'value' => $reservation?->notes])
</div>
@endunless
