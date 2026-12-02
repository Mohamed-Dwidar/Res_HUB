<?php

namespace Modules\PaymentModule\app\Http\Controllers\Concerns;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Modules\PaymentModule\app\Http\Requests\MoveBalanceRequest;
use Modules\PaymentModule\app\Models\Extra;
use Modules\PaymentModule\app\Services\ExtraService;
use Modules\PaymentModule\app\Services\MoveBalanceService;
use Modules\PaymentModule\app\Services\PaymentService;

/**
 * "Move balance" (2026-12-02) of a package / reservation to another one of the same member (MoveBalanceService), from its view
 * (popup); shared by the account and employees (permission extras.move; employees: the date = the business date). Edit / delete =
 * the account (MoveBalanceAccountModuleController). After saving, the popup shows the view it was opened from again.
 * The controller gives area(): "account" | "employee".
 */
trait MoveBalanceActions
{
    private MoveBalanceService $moveService;
    private ExtraService $extraService;

    abstract protected function area(): string;

    public function __construct(MoveBalanceService $moveService, ExtraService $extraService)
    {
        $this->moveService = $moveService;
        $this->extraService = $extraService;
    }

    private function accountId()
    {
        return Auth::user()->userable->ownerAccountId();
    }

    private function isOwner(): bool
    {
        return app(PaymentService::class)->isOwner(Auth::user());
    }

    // ?package_id=X or ?reservation_id=X → [kind, it]
    private function source(Request $request): array
    {
        $kind = $request->filled('reservation_id') ? 'reservation' : 'package';
        return [$kind, $this->extraService->findExtrable($this->accountId(), $kind, (int) $request->input($kind . '_id'))];
    }

    // back to the view of the item the popup was opened from (the source unless $backId = the other row's id)
    private function answer(string $message, Extra $row, $backId = null)
    {
        $item = (int) $backId === (int) $row->movePair?->id ? $row->movePair->extrable : $row->extrable;
        $url = route($this->area() . '.' . ExtraService::kindOf($item) . 's.show', $item->id);
        return response()->json(['message' => $message, 'reload' => true, 'modal' => $url, 'redirect' => $url]);
    }

    public function create(Request $request)
    {
        [$kind, $source] = $this->source($request);
        if ($error = $this->moveService->sourceError($source)) {
            abort(422, $error);
        }
        return view('paymentmodule::Extra.move', [
            'area' => $this->area(),
            'kind' => $kind,
            'source' => $source,
            'targets' => $this->moveService->targetOptions($source),
            'date' => $this->moveService->defaultDate($this->accountId()),
            'owner' => $this->isOwner(),
        ]);
    }

    public function store(MoveBalanceRequest $request)
    {
        [, $source] = $this->source($request);
        $row = $this->moveService->create($source, $request->validated(), Auth::user(), $this->isOwner());
        return $this->answer('The balance has been moved to ' . $this->moveService->name($row->movePair->extrable) . '.', $row);
    }
}
