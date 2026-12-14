{{--
    A plain WhatsApp chat link (2026-12-14, the Upcoming renewals page): wa.me/<number> with no text, opens WhatsApp in a new tab;
    the number = MessagingService::phone() (Egyptian mobile → 20…, + / 00 international); nothing when it can't be used.
    $member.
--}}
@php([$waNumber] = app(\Modules\MessagingModule\app\Services\MessagingService::class)->phone($member ?? null))
@if ($waNumber)
    <a href="https://wa.me/{{ $waNumber }}" target="_blank" rel="noopener" class="wa-btn wa-chat" title="Chat on WhatsApp" aria-label="Chat on WhatsApp"><img src="{{ asset('assets/images/whatsapp.svg') }}" alt=""></a>
@endif
