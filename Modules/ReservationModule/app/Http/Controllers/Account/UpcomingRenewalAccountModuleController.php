<?php

namespace Modules\ReservationModule\app\Http\Controllers\Account;

use Illuminate\Routing\Controller;
use Modules\ReservationModule\app\Http\Controllers\Concerns\UpcomingRenewalActions;

// logged in account: the Upcoming renewals page (the actions are in UpcomingRenewalActions)
class UpcomingRenewalAccountModuleController extends Controller
{
    use UpcomingRenewalActions;

    protected function area(): string
    {
        return 'account';
    }
}
