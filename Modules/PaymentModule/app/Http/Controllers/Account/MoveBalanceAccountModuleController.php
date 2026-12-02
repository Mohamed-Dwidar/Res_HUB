<?php

namespace Modules\PaymentModule\app\Http\Controllers\Account;

use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Auth;
use Modules\PaymentModule\app\Http\Controllers\Concerns\MoveBalanceActions;
use Modules\PaymentModule\app\Http\Requests\MoveBalanceRequest;

// logged in account: Move balance (MoveBalanceActions, shared with employees) + edit / delete of a moved balance = both rows, with a
// reason (2026-12-02)
class MoveBalanceAccountModuleController extends Controller
{
    use MoveBalanceActions;

    protected function area(): string
    {
        return 'account';
    }

    public function edit($id)
    {
        [$from, $to] = $this->moveService->pair($this->accountId(), $id);
        return view('paymentmodule::Extra.move-edit', ['from' => $from, 'to' => $to, 'back' => (int) $id, 'name' => fn ($item) => $this->moveService->name($item)]);
    }

    public function update(MoveBalanceRequest $request, $id)
    {
        $row = $this->moveService->update($this->accountId(), $id, $request->validated(), Auth::user());
        return $this->answer('The moved balance has been updated (both sides).', $row, $request->input('back'));
    }

    public function deleteForm($id)
    {
        [$from, $to] = $this->moveService->pair($this->accountId(), $id);
        return view('paymentmodule::Extra.move-delete', ['from' => $from, 'to' => $to, 'back' => (int) $id, 'name' => fn ($item) => $this->moveService->name($item)]);
    }

    public function destroy(Request $request, $id)
    {
        $data = $request->validate(['reason' => 'required|string|min:3|max:255']);
        $row = $this->moveService->delete($this->accountId(), $id, $data['reason'], Auth::user());
        return $this->answer('The moved balance has been deleted (both sides).', $row, $request->input('back'));
    }
}
