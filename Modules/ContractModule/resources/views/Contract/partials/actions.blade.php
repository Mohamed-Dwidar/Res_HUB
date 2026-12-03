{{--
    The buttons of one contract (its view header; the reservation view's Contract block with $compact): PDF (AR / EN, new tab),
    Edit draft (a full page: its fields + its wording; owner + employees), Issue, Upload signed / Replace scan, the scan, Delete draft — by
    ContractService::can() for the logged in user. $languages (optional) = the PDF languages (default: Arabic only).
--}}
@php
    $area = request()->routeIs('employee.*') ? 'employee' : 'account';
    $contractService = app(\Modules\ContractModule\app\Services\ContractService::class);
    $user = Auth::user();
    $size = !empty($compact) ? 'btn-sm' : '';
@endphp
@foreach ($languages ?? ['ar'] as $lang)
    <a href="{{ route($area . '.contracts.pdf', ['id' => $contract->id, 'lang' => $lang]) }}" target="_blank" class="btn btn-secondary {{ $size }}"><i data-lucide="file-down"></i> PDF {{ strtoupper($lang) }}</a>
@endforeach
{{-- a draft printed without the DRAFT watermark, its number blank (2026-12-03; every print in the Access Log): only a draft with no
     reservation yet (can() plain_pdf) --}}
@if ($contractService->can($contract, 'plain_pdf', $user) && empty($compact))
    @foreach ($languages ?? ['ar'] as $lang)
        <a href="{{ route($area . '.contracts.pdf', ['id' => $contract->id, 'lang' => $lang, 'plain' => 1]) }}" target="_blank" class="btn btn-secondary {{ $size }}"
            title="Print without watermark (no number; logged in the Access Log)"><i data-lucide="printer"></i> No Watermark {{ strtoupper($lang) }}</a>
    @endforeach
@endif
@if ($contractService->can($contract, 'confirm', $user) && Gate::allows('reservations.create'))
    <a href="{{ route($area . '.contracts.confirm', $contract->id) }}" class="btn btn-pay {{ $size }}" title="Make the reservation from this draft"><i data-lucide="calendar-check"></i> Confirm</a>
@endif
@if ($contractService->can($contract, 'edit', $user))
    <a href="{{ route($area . '.contracts.edit', $contract->id) }}" class="btn btn-secondary {{ $size }}" title="Its fields and its wording (a full page)"><i data-lucide="pencil"></i> Edit Draft</a>
@endif
@if ($contractService->can($contract, 'issue', $user))
    <form method="POST" action="{{ route($area . '.contracts.issue', $contract->id) }}" class="inline-form" data-ajax
        data-confirm="It gets its contract number{{ $contract->contract_no ? ' (it keeps ' . $contract->number_label . ')' : '' }} and its text and values are kept as they are now: an issued contract is never edited. Check the PDF first."
        data-confirm-title="Issue this {{ $contract->isRenewal() ? 'renewal annex' : 'contract' }}?"
        data-confirm-button="Issue"
        data-confirm-variant="success">
        @csrf
        <button type="submit" class="btn btn-primary {{ $size }}"><i data-lucide="stamp"></i> Issue</button>
    </form>
@endif
@if ($contractService->can($contract, 'sign', $user))
    <a href="{{ route($area . '.contracts.signed', $contract->id) }}" data-modal class="btn btn-pay {{ $size }}"><i data-lucide="upload"></i> Upload Signed</a>
@elseif ($contractService->can($contract, 'replace_scan', $user))
    <a href="{{ route($area . '.contracts.signed', $contract->id) }}" data-modal class="btn btn-secondary {{ $size }}"><i data-lucide="upload"></i> Replace Scan</a>
@endif
@if ($contract->signed_file)
    <a href="{{ route($area . '.contracts.signed.file', $contract->id) }}" target="_blank" class="btn btn-secondary {{ $size }}"><i data-lucide="paperclip"></i> Signed Scan</a>
@endif
@if ($contractService->can($contract, 'unissue', $user))
    <a href="{{ route('account.contracts.unissue', $contract->id) }}" data-modal class="btn btn-secondary {{ $size }}" title="Not issued again: it can be edited (the owner only)"><i data-lucide="undo-2"></i> Back to Draft</a>
@endif
@if ($contractService->can($contract, 'cancel', $user))
    <a href="{{ route('account.contracts.close', [$contract->id, 'cancel']) }}" data-modal class="btn btn-secondary {{ $size }}" title="Void it (the owner only)"><i data-lucide="ban"></i> Cancel</a>
@endif
@if ($contractService->can($contract, 'cancel_draft', $user))
    <a href="{{ route($area . '.contracts.cancel-draft', $contract->id) }}" data-modal class="btn btn-secondary {{ $size }}" title="Cancel this draft (a reason; frees its unit number)"><i data-lucide="ban"></i> Cancel Draft</a>
@endif
@if ($contractService->can($contract, 'delete', $user))
    <form method="POST" action="{{ route($area . '.contracts.destroy', $contract->id) }}" class="inline-form" data-ajax
        data-confirm="{{ $contract->contract_no ? 'The draft will be deleted; its number ' . $contract->number_label . ' is not used again.' : 'The draft will be deleted (no number was given).' }}"
        data-confirm-title="Delete this draft?"
        data-confirm-button="Delete"
        data-confirm-variant="danger">
        @csrf
        @method('DELETE')
        <button type="submit" class="btn btn-secondary {{ $size }}" title="Delete the draft" aria-label="Delete the draft"><i data-lucide="trash-2"></i></button>
    </form>
@endif
