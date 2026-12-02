<?php

namespace Modules\PaymentModule\app\Http\Controllers\Employee;

use Illuminate\Routing\Controller;
use Modules\PaymentModule\app\Http\Controllers\Concerns\MoveBalanceActions;

// logged in employee: Move balance (MoveBalanceActions, permission extras.move; the date = the business date); no edit / delete
class MoveBalanceEmployeeModuleController extends Controller
{
    use MoveBalanceActions;

    protected function area(): string
    {
        return 'employee';
    }
}
