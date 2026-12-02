@extends(request()->ajax() ? 'layoutmodule::modal' : 'layoutmodule::account.main')

{{-- edit a moved balance (2026-12-02): amount / date / note of BOTH rows (MoveBalanceService::update()) --}}
@php($owed = (float) $from->amount < 0)

@section('title')
    Edit Moved {{ $owed ? 'Balance Due' : 'Credit' }}
@endsection

@section('modal-size', 'lg')

@section('content')
    <form method="POST" action="{{ route('account.move-balance.update', $from->id) }}" data-ajax
        data-confirm="Both sides change and are recalculated."
        data-confirm-title="Save the changes?"
        data-confirm-button="Save"
        data-confirm-variant="success">
        @csrf
        @method('PUT')
        <input type="hidden" name="back" value="{{ $back }}">

        <dl class="detail-list">
            <div><dt>From</dt><dd>{{ $name($from->extrable) }} <span class="text-xs text-slate-500">({{ number_format($from->amount, 2) }})</span></dd></div>
            <div><dt>To</dt><dd>{{ $name($to->extrable) }} <span class="text-xs text-slate-500">({{ number_format($to->amount, 2) }})</span></dd></div>
            <div><dt>Moved by</dt><dd>{{ $from->creatable?->userable?->displayName() ?? '-' }} · {{ $from->created_at?->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT . ' ' . \Modules\ReservationModule\app\Models\Reservation::TIME_FORMAT) }}</dd></div>
            @if ($from->edit_reason)
                <div><dt>Last edit</dt><dd>{{ $from->edit_reason }}</dd></div>
            @endif
        </dl>

        <div class="grid grid-cols-1 gap-5 mt-6 md:grid-cols-3">
            @include('layoutmodule::partials.field', ['name' => 'amount', 'label' => 'Amount', 'type' => 'number', 'required' => true,
                'value' => abs((float) $from->amount), 'attrs' => 'min="0.01" step="0.01"',
                'hint' => 'Not more than the source\'s ' . ($owed ? 'balance due' : 'credit') . ' before this move.'])
            @include('layoutmodule::partials.field', ['name' => 'date', 'label' => 'Date', 'type' => 'date', 'required' => true, 'value' => $from->date?->toDateString()])
        </div>
        <div class="mt-5">
            @include('layoutmodule::partials.field', ['name' => 'notes', 'label' => 'Note', 'type' => 'textarea', 'value' => $from->notes])
        </div>
        <div class="mt-5">
            @include('layoutmodule::partials.field', ['name' => 'reason', 'label' => 'Reason', 'type' => 'textarea', 'required' => true, 'attrs' => 'maxlength="255"',
                'hint' => 'Why it is changed (kept on both rows).'])
        </div>

        @php($backItem = $back === (int) $to->id ? $to->extrable : $from->extrable)
        @include('layoutmodule::partials.form-actions', ['cancel' => route('account.' . \Modules\PaymentModule\app\Services\ExtraService::kindOf($backItem) . 's.show', $backItem->id)])
    </form>
@endsection
