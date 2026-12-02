@extends(request()->ajax() ? 'layoutmodule::modal' : 'layoutmodule::account.main')

{{-- delete a moved balance (2026-12-02): both rows, with a reason (MoveBalanceService::delete()) --}}
@section('title')
    Delete Moved Balance
@endsection

@section('modal-size', 'lg')

@section('content')
    <form method="POST" action="{{ route('account.move-balance.destroy', $from->id) }}" data-ajax
        data-confirm="Both sides are removed and recalculated."
        data-confirm-title="Delete this moved balance?"
        data-confirm-button="Delete"
        data-confirm-variant="danger">
        @csrf
        @method('DELETE')
        <input type="hidden" name="back" value="{{ $back }}">

        <dl class="detail-list">
            <div><dt>From</dt><dd>{{ $name($from->extrable) }} <span class="text-xs text-slate-500">({{ number_format($from->amount, 2) }})</span></dd></div>
            <div><dt>To</dt><dd>{{ $name($to->extrable) }} <span class="text-xs text-slate-500">({{ number_format($to->amount, 2) }})</span></dd></div>
            <div><dt>Date</dt><dd>{{ $from->date?->format(\Modules\ReservationModule\app\Models\Reservation::DATE_FORMAT) }}</dd></div>
        </dl>

        <div class="mt-5">
            @include('layoutmodule::partials.field', ['name' => 'reason', 'label' => 'Reason', 'type' => 'textarea', 'required' => true, 'attrs' => 'maxlength="255"'])
        </div>

        @php($backItem = $back === (int) $to->id ? $to->extrable : $from->extrable)
        @include('layoutmodule::partials.form-actions', ['cancel' => route('account.' . \Modules\PaymentModule\app\Services\ExtraService::kindOf($backItem) . 's.show', $backItem->id)])
    </form>
@endsection
