<?php

namespace Modules\ContractModule\app\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

// Cancel a draft not confirmed ("Contract first", 2026-12-03): why (kept on the contract + its history)
class ContractCancelDraftRequest extends FormRequest
{
    public function rules(): array
    {
        return ['reason' => 'required|string|min:3|max:255'];
    }

    public function authorize(): bool
    {
        return true;
    }
}
