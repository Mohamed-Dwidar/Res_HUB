<?php

namespace Modules\ReservationModule\app\Http\Controllers\Concerns;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Modules\AccountModule\app\Models\Account;
use Modules\ReservationModule\app\Services\UpcomingRenewalService;
use Modules\SpaceModule\app\Models\SubscriptionType;
use Modules\SpaceModule\app\Services\SpaceService;
use Modules\SpaceModule\app\Services\SubscriptionTypeService;
use Modules\UnitModule\app\Services\UnitService;

/**
 * The "Upcoming renewals" page (2026-12-14), the same for the account and its employees (UpcomingRenewalService): index() = the page
 * (filters), data() = its content (json html, custom.js "Live report"; ?page=). ?subscription_type_id= = chosen when it opens (the
 * Schedule's "View all").
 */
trait UpcomingRenewalActions
{
    abstract protected function area(): string;

    public function index(Request $request)
    {
        [$accountId, $account] = $this->renewalsAccount();
        $activeOnly = $this->area() === 'employee';
        return view('reservationmodule::Renewal.index', [
            'area' => $this->area(),
            // the period types only (the ones that renew)
            'types' => array_intersect_key(app(SubscriptionTypeService::class)->options($accountId),
                array_flip(SubscriptionType::where('account_id', $accountId)->where('booking_mode', 'period')->pluck('id')->all())),
            'spaces' => app(SpaceService::class)->filterOptions($accountId, $activeOnly),
            'units' => app(UnitService::class)->filterOptions($accountId, $activeOnly),
            'presets' => app(UpcomingRenewalService::class)->presets($account),
            'initialType' => (int) $request->query('subscription_type_id') ?: null,
            'renewalDays' => $account->renewalDays(),
        ]);
    }

    public function data(Request $request)
    {
        [$accountId, $account] = $this->renewalsAccount();
        $page = app(UpcomingRenewalService::class)->page($accountId, $account, $request->all(), (int) $request->query('page', 1));
        return response()->json([
            'html' => view('reservationmodule::Renewal.partials.body', $page + ['area' => $this->area(), 'isToday' => true])->render(),
        ]);
    }

    private function renewalsAccount(): array
    {
        $accountId = Auth::user()->userable->ownerAccountId();
        return [$accountId, Account::settingsOf($accountId)];
    }
}
