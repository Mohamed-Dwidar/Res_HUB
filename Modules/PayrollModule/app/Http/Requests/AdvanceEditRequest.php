<?php

namespace Modules\PayrollModule\app\Http\Requests;

// edit an advance (owner): the Give Advance fields + a required reason; the service checks the rest (AdvanceService::edit())
class AdvanceEditRequest extends AdvanceRequest
{
    public function rules(): array
    {
        return collect(parent::rules())->except('reason')->all() + ['edit_reason' => 'required|string|min:3|max:150'];
    }

    public function attributes(): array
    {
        return parent::attributes() + ['edit_reason' => 'reason'];
    }
}
