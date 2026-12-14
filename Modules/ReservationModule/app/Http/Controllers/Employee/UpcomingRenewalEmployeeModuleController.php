<?php

namespace Modules\ReservationModule\app\Http\Controllers\Employee;

use Illuminate\Routing\Controller;
use Modules\ReservationModule\app\Http\Controllers\Concerns\UpcomingRenewalActions;

// logged in employee: the Upcoming renewals page (the actions are in UpcomingRenewalActions)
class UpcomingRenewalEmployeeModuleController extends Controller
{
    use UpcomingRenewalActions;

    protected function area(): string
    {
        return 'employee';
    }
}
