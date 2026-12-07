{{--
    A row's note as a small (i) (2026-12-03, user: every list whose rows have a note): hover / keyboard focus (computer) or tap
    (phone) opens the note in a popover (custom.js "Note tips": one floating box on <body>, so tables never clip it); the text is
    escaped, line breaks kept, max width, a long note scrolls. Nothing when the note is empty.
    <x-note-tip :text="$row->notes" />   optional: label="Reason" (a title line), side="left" (kept for old callers, unused),
    inline (2026-12-07: a <span role="button"> instead of a <button>, for inside a link, e.g. the Schedule timeline blocks; the
    click never follows the link: custom.js stops it), lead (the (i) before the text: margin on its right)
--}}
@props(['text' => null, 'label' => null, 'side' => null, 'inline' => false, 'lead' => false])
@php($text = trim((string) $text))
@if ($text !== '')
    @if ($inline)
        <span role="button" tabindex="0" class="note-tip{{ $lead ? ' note-tip--lead' : '' }}" data-note="{{ $text }}" @if ($label) data-note-label="{{ $label }}" @endif aria-label="{{ $label ?: 'Note' }}: {{ $text }}"><i data-lucide="info"></i></span>
    @else
        <button type="button" class="note-tip{{ $lead ? ' note-tip--lead' : '' }}" data-note="{{ $text }}" @if ($label) data-note-label="{{ $label }}" @endif aria-label="{{ $label ?: 'Note' }}: {{ $text }}"><i data-lucide="info"></i></button>
    @endif
@endif
