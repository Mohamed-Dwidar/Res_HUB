{{--
    Old entry point, kept for PHP callers that render a view (yajra columns): the same as <x-note-tip> (2026-12-03).
    @include('layoutmodule::partials.note-tip', ['note' => $payment->notes])
--}}
<x-note-tip :text="$note ?? null" :label="$label ?? null" />
