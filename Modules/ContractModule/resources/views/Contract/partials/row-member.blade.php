{{-- The Contracts list "Member" cell (2026-12-03, user): the contract's member (opens the member popup with members.view) + phone;
     a standalone draft not confirmed yet has none ("Not confirmed": the member is made / picked on Confirm) --}}
@if ($contract->member)
    @can('members.view')
        @include('membermodule::partials.member-link', ['member' => $contract->member, 'class' => 'font-medium'])
    @else
        <span class="font-medium">{{ $contract->member->name }}</span>
    @endcan
    <div class="text-xs text-slate-500">{{ $contract->member->phone }}</div>
@elseif ($contract->isUnconfirmed())
    <span class="text-slate-500">Not confirmed</span>
@else
    <span class="text-slate-500">-</span>
@endif
