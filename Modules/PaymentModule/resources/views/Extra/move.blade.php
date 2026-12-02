@extends(request()->ajax() ? 'layoutmodule::modal' : Auth::user()->userable->layout())

{{-- Move balance (2026-12-02, MoveBalanceService): the balance due / credit of this package / reservation moved to another one of
     the same member = two linked adjustments (untaxed, not revenue) --}}
@php($remaining = round((float) $source->remaining, 2))
@php($owed = $remaining > 0)

@section('title')
    Move {{ $owed ? 'Balance Due' : 'Credit' }} · {{ $kind === 'reservation' ? 'Reservation #' . $source->id : $source->name }}
@endsection

@section('modal-size', 'lg')

@section('content')
    <form method="POST" action="{{ route($area . '.move-balance.store') }}" data-ajax
        data-confirm="Two linked adjustments will be added (this one and the one you chose), both recalculated."
        data-confirm-title="Move this {{ $owed ? 'balance due' : 'credit' }}?"
        data-confirm-button="Move"
        data-confirm-variant="success">
        @csrf
        <input type="hidden" name="{{ $kind }}_id" value="{{ $source->id }}">

        <dl class="detail-list">
            <div><dt>Member</dt><dd>{{ $source->member?->name ?? '-' }}</dd></div>
            <div><dt>{{ $owed ? 'Balance due' : 'Credit' }}</dt><dd class="font-medium {{ $owed ? 'text-danger' : 'text-primary' }}">{{ number_format(abs($remaining), 2) }}</dd></div>
        </dl>

        @if (empty($targets))
            <div class="notice notice--warning mt-5">This member has no other package / reservation (paid on its own, not cancelled{{ $owed ? '' : ', still owing' }}) to move it to.</div>
        @endif

        <div class="grid grid-cols-1 gap-5 mt-6 md:grid-cols-3">
            @include('layoutmodule::partials.field', ['name' => 'target', 'label' => 'Move To', 'type' => 'select', 'required' => true, 'searchable' => true,
                'options' => ['' => '- Select -'] + $targets, 'wrapperClass' => 'md:col-span-3',
                'hint' => $owed ? 'Packages and reservations of the same member (owing / credit first).' : 'Packages of the same member and their reservations that still owe.'])
            @include('layoutmodule::partials.field', ['name' => 'amount', 'label' => 'Amount', 'type' => 'number', 'required' => true,
                'value' => abs($remaining), 'attrs' => 'min="0.01" step="0.01" max="' . abs($remaining) . '"',
                'hint' => 'Up to ' . number_format(abs($remaining), 2) . ($owed ? '.' : '; a reservation takes up to what it still owes.')])
            {{-- employees can't change it (MoveBalanceService forces the business date) --}}
            @include('layoutmodule::partials.field', ['name' => 'date', 'label' => 'Date', 'type' => 'date', 'required' => true, 'value' => $date,
                'attrs' => $owner ? '' : 'readonly', 'hint' => $owner ? null : 'Today (the business date).'])
        </div>
        <div class="mt-5">
            @include('layoutmodule::partials.field', ['name' => 'notes', 'label' => 'Note', 'type' => 'textarea'])
        </div>

        @include('layoutmodule::partials.form-actions', ['cancel' => route($area . '.' . $kind . 's.show', $source->id)])
    </form>
@endsection
