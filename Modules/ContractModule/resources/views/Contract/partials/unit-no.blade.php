{{-- The contract's unit no. as a flag, "رقم الوحدة : V 150" (2026-12-03, user); nothing when it has none. $contract (null = nothing).
     Used by the contract cards (partials/timeline) and the contract badge of the reservation view (partials/badge withUnitNo). --}}
@if ($contract && trim((string) $contract->unit_number) !== '')
    <span class="badge badge-status-slate" dir="rtl">رقم الوحدة : <bdo dir="ltr">{{ trim($contract->unit_number) }}</bdo></span>
@endif
