@php($area = request()->routeIs('employee.*') ? 'employee' : 'account')
@extends(Auth::user()->userable->layout())

@section('title')
    {{ !empty($standalone) ? 'New Draft Contract' : ($draft['kind'] === 'renewal' ? 'Renew Contract' : 'Create Contract') }}
@endsection


@section('content')
    <form method="POST" action="{{ route($area . '.contracts.store') }}" data-ajax data-contract-form data-contract-template-form @if (!empty($standalone)) data-reservation-form @endif
        data-confirm="{{ !empty($standalone) ? 'A draft contract is created without a reservation (no number, no payments). Its wording can be edited next; Confirm makes the reservation.' : 'A draft is created with this text (no number yet; the template is not changed). Issue it after checking the PDF.' }}"
        data-confirm-title="Create the draft?"
        data-confirm-button="Create"
        data-confirm-variant="success">
        @csrf

        @include('contractmodule::Contract.partials.form', ['contract' => null])

        @include('layoutmodule::partials.form-actions', ['cancel' => !empty($standalone) ? route($area . '.contracts.index') : route($area . '.reservations.show', $reservation->id)])
    </form>
@endsection
