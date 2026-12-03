{{-- The Contracts list "Tenant" cell: the tenant named on the contract (opens the contract popup, like the No.; 2026-12-03, user) + its
     mobile (the member = its own column, row-member) --}}
@php($area = request()->routeIs('employee.*') ? 'employee' : 'account')
<a href="{{ route($area . '.contracts.show', $contract->id) }}" data-modal class="font-medium" dir="auto" title="Contract details">{{ $contract->party_name ?: '-' }}</a>
@if ($contract->tenant_mobile)
    <div class="text-xs text-slate-500" dir="ltr">{{ $contract->tenant_mobile }}</div>
@endif
