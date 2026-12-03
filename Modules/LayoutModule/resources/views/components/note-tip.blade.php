{{--
    A row's note as a small (i) (2026-12-03, user: every list whose rows have a note): hover / keyboard focus (computer) or tap
    (phone) opens the note in a popover (custom.js "Note tips": one floating box on <body>, so tables never clip it); the text is
    escaped, line breaks kept, max width, a long note scrolls. Nothing when the note is empty.
    <x-note-tip :text="$row->notes" />   optional: label="Reason" (a title line), side="left" (kept for old callers, unused)
--}}
@props(['text' => null, 'label' => null, 'side' => null])
@php($text = trim((string) $text))
@if ($text !== '')
    <button type="button" class="note-tip" data-note="{{ $text }}" @if ($label) data-note-label="{{ $label }}" @endif aria-label="{{ $label ?: 'Note' }}: {{ $text }}"><i data-lucide="info"></i></button>
@endif
