{{--
    Confirm a draft contract ("Contract first", 2026-12-03): the reservation form pre-filled from the draft (its draft_data =
    $reservation, ReservationService::preview(), not saved), mode contract_confirm = the member choice ($memberChoice: the contract's
    typed party as a new member, or an existing one — the phone's match pre-chosen). Saving = ContractService::confirm(): the member,
    the reservation (the reservation form's rules incl. availability) and the contract linked + refreshed, in one transaction.
--}}
@php($area = request()->routeIs('employee.*') ? 'employee' : 'account')
@extends(Auth::user()->userable->layout())

@section('title')
    Confirm Draft Contract · {{ $contract->party_name }}
@endsection

@section('content')
    <form method="POST" action="{{ route($area . '.contracts.confirm.store', $contract->id) }}" data-ajax data-reservation-form
        data-confirm="The reservation is made (member{{ $memberChoice['source'] === 'new' ? ' added if new' : '' }}) and linked to this contract; the contract's term and value follow it. Then issue the contract."
        data-confirm-title="Confirm and make the reservation?"
        data-confirm-button="Confirm"
        data-confirm-variant="success">
        @csrf
        <div class="contract-draft-head">
            <span class="badge badge-status-warning">Not confirmed</span>
            <span class="text-slate-500">· draft contract{{ $contract->unit_number ? ' · ' . $contract->unit_number : '' }} · template: {{ $contract->template?->name ?? $contract->template_name }}</span>
        </div>

        @include('reservationmodule::Reservation.partials.form', ['reservation' => $reservation, 'mode' => 'contract_confirm', 'memberChoice' => $memberChoice])

        @include('layoutmodule::partials.form-actions', ['cancel' => route($area . '.contracts.show', $contract->id)])
    </form>
@endsection
