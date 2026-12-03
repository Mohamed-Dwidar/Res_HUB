{{-- Cancel a draft not confirmed ("Contract first", 2026-12-03; anyone with contracts.draft; ContractService::cancelDraft()): the reason --}}
@php($area = request()->routeIs('employee.*') ? 'employee' : 'account')
@extends(request()->ajax() ? 'layoutmodule::modal' : Auth::user()->userable->layout())

@section('title')
    Cancel Draft · {{ $contract->party_name }}
@endsection

@section('content')
    <form method="POST" action="{{ route($area . '.contracts.cancel-draft.store', $contract->id) }}" data-ajax
        data-confirm="The draft becomes cancelled{{ $contract->unit_number ? ': unit number ' . $contract->unit_number . ' is free again' : '' }}. This can't be undone."
        data-confirm-title="Cancel this draft?"
        data-confirm-button="Cancel It"
        data-confirm-variant="danger">
        @csrf
        <div class="mb-4"><span dir="auto">{{ $contract->party_name }}</span> · {{ $contract->space?->name ?? '-' }} › {{ $contract->unit?->name ?? '-' }}
            @if ($contract->unit_number) · <span dir="auto">{{ $contract->unit_number }}</span>@endif · @include('contractmodule::Contract.partials.status')</div>
        @include('layoutmodule::partials.field', ['name' => 'reason', 'label' => 'Reason', 'type' => 'textarea', 'required' => true, 'attrs' => 'maxlength="255"',
            'hint' => 'Kept on the contract and in its history with your name.'])

        @include('layoutmodule::partials.form-actions', ['cancel' => route($area . '.contracts.show', $contract->id)])
    </form>
@endsection
