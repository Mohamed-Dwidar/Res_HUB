<?php

namespace Modules\PaymentModule\app\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

// Move balance (2026-12-02): add (target + amount + date + note) / edit (amount + date + note + reason); MoveBalanceService checks the rules again
class MoveBalanceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'target' => $this->isMethod('post') ? 'required|string|max:40' : 'exclude',
            'amount' => 'required|numeric|min:0.01|max:99999999',
            'date' => 'required|date',
            'notes' => 'nullable|string|max:5000',
            // the owner's edit: why (stored on both rows)
            'reason' => $this->isMethod('post') ? 'exclude' : 'required|string|min:3|max:255',
        ];
    }

    public function attributes(): array
    {
        return ['target' => 'move to', 'notes' => 'note'];
    }

    public function authorize(): bool
    {
        return true;
    }
}
