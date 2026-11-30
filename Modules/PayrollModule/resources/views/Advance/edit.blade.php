{{-- Edit an advance (popup, owner only, nothing deducted / repaid yet): the installment is worked out again, its company Cash Out follows --}}
@extends(request()->ajax() ? 'layoutmodule::modal' : Auth::user()->userable->layout())

@section('title')
    Edit Advance #{{ $advance->advance_no }} · {{ $staff->name }}
@endsection

@section('content')
    <form method="POST" action="{{ route('account.payroll.advances.update', [$staff->id, $advance->id]) }}" data-ajax data-advance-form data-advance-edit
        data-locked-months="{{ json_encode($lockedMonths) }}"
        data-confirm="The installment is worked out again and the company Cash Out{{ $advance->expense ? ' #' . $advance->expense->expense_no : '' }} changes with it."
        data-confirm-title="Save the changes?" data-confirm-button="Save">
        @csrf
        @method('PUT')
        <div class="notice notice--info mb-4">Nothing has been deducted or repaid yet. Installment changes already made stay from their months.</div>
        <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
            @include('layoutmodule::partials.field', ['name' => 'amount', 'label' => 'Amount', 'type' => 'number', 'required' => true, 'value' => $advance->amount, 'attrs' => 'min=0.01 step=0.01'])
            @include('layoutmodule::partials.field', ['name' => 'given_on', 'label' => 'Date Given', 'type' => 'date', 'required' => true, 'value' => $advance->given_on->toDateString()])
            @include('layoutmodule::partials.field', ['name' => 'installments', 'label' => 'Installments (months)', 'type' => 'number', 'required' => true, 'value' => $advance->installments,
                'attrs' => 'min=1 max=60 step=1', 'hint' => 'Monthly installment = amount ÷ months (rounded up).'])
            @include('layoutmodule::partials.field', ['name' => 'first_period', 'label' => 'First Deduction Month', 'type' => 'select', 'required' => true,
                'options' => $months, 'value' => $advance->first_period->toDateString()])
            <div class="md:col-span-2 text-sm text-slate-500 -mt-3" data-first-period-note hidden></div>
            @include('layoutmodule::partials.field', ['name' => 'payment_method_id', 'label' => 'Payment Method', 'type' => 'select', 'required' => true,
                'options' => ['' => '- Choose -'] + $methods, 'value' => $advance->payment_method_id])
            @include('layoutmodule::partials.field', ['name' => 'edit_reason', 'label' => 'Reason for the change', 'required' => true, 'attrs' => 'maxlength="150"'])
        </div>
        @include('layoutmodule::partials.form-actions', ['cancel' => route('account.hr.staff.show', [$staff->id, 'tab' => 'advances'])])
    </form>
@endsection
