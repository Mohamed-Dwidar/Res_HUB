<?php

namespace Modules\ContractModule\app\Http\Requests;

use Illuminate\Validation\Rule;
use Modules\ReservationModule\app\Http\Requests\ReservationRequest;

/**
 * Confirm a standalone draft contract ("Contract first", 2026-12-03): the reservation form's rules as they are (ReservationRequest:
 * the place chain, dates, amounts, capacity, the availability) — a new reservation for a member, no package, no repeat, not a renewal —
 * + the member: "new" (made from the contract's typed party by ContractService::confirm()) | "existing" (member_id). The route's
 * parameter is {contract}, so ReservationRequest sees a create (route('id') = null).
 */
class ContractConfirmRequest extends ReservationRequest
{
    protected function prepareForValidation(): void
    {
        $this->merge(['book_for' => 'member', 'package_id' => null, 'is_repeat' => 0]);
    }

    public function rules(): array
    {
        $accountId = $this->user()->userable->ownerAccountId();
        return array_merge(parent::rules(), [
            'member_source' => ['required', Rule::in(['new', 'existing'])],
            'member_id' => ['exclude_unless:member_source,existing', 'required', 'integer', Rule::exists('members', 'id')->where('account_id', $accountId)->whereNull('deleted_at')],
            'renewal_of' => ['exclude'],
            'unpaid_renewal_reason' => ['exclude'],
            'subscription_day' => ['exclude'],
        ]);
    }

    public function messages(): array
    {
        return parent::messages() + ['member_id.required' => 'Choose the member.'];
    }
}
