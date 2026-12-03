<?php

namespace Modules\ContractModule\app\Http\Controllers\Concerns;

use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Modules\AccountModule\app\Models\Account;
use Illuminate\Support\Facades\Gate;
use Modules\ContractModule\app\Http\Requests\ContractCancelDraftRequest;
use Modules\ContractModule\app\Http\Requests\ContractConfirmRequest;
use Modules\ContractModule\app\Http\Requests\ContractRequest;
use Modules\EmployeeModule\app\Services\AccessLogService;
use Modules\ReservationModule\app\Models\Reservation;
use Modules\ReservationModule\app\Services\ReservationService;
use Modules\ContractModule\app\Http\Requests\ContractSignedRequest;
use Modules\ContractModule\app\Models\Contract;
use Modules\ContractModule\app\Models\ContractTemplate;
use Modules\ContractModule\app\Services\ContractService;
use Modules\SpaceModule\app\Services\SpaceService;
use Modules\UnitModule\app\Services\UnitService;
use niklasravnsborg\LaravelPdf\Facades\Pdf;
use Yajra\DataTables\Facades\DataTables;

/**
 * Contracts shared by the account and the employee controllers (ContractModule Phase 2, docs/contracts-plan.md): the list, Create /
 * Renew contract from a reservation (by hand only), the draft page (its fields + its wording in the editors: owner + employees,
 * 2026-10-31; a full page), view, Issue, PDF, Upload signed, delete a draft. What each user may do = ContractService::can().
 * The controller gives area(): "account" | "employee" (route names {area}.contracts.*). Popups as everywhere (data-modal).
 */
trait ContractActions
{
    private $contractService;

    abstract protected function area(): string;

    public function __construct(ContractService $contractService)
    {
        $this->contractService = $contractService;
    }

    // the account itself, or the account of the logged in employee
    private function accountId()
    {
        return Auth::user()->userable->ownerAccountId();
    }

    private function route(string $name, $parameters = []): string
    {
        return route($this->area() . '.contracts.' . $name, $parameters);
    }

    // the list page (the rows come from data()): search | date | space → unit | status | ending
    public function index()
    {
        return view('contractmodule::Contract.index', [
            'spaces' => app(SpaceService::class)->filterOptions($this->accountId(), $this->area() === 'employee'),
            'units' => app(UnitService::class)->filterOptions($this->accountId(), $this->area() === 'employee'),
            'endingDays' => (int) config('contractmodule.ending_days'),
        ]);
    }

    public function data(Request $request)
    {
        return $this->table(['search' => $request->input('search.value')] + $request->all())->toJson();
    }

    // No. | Tenant | Member | Space › Unit | Term | Status | Created By | menu
    private function table(array $filters)
    {
        $query = $this->contractService->listQuery($this->accountId());
        if (!request()->filled('order')) {
            $query->orderByDesc('contracts.starts_on')->orderByDesc('contracts.id');
        }
        $today = Account::settingsOf($this->accountId())?->businessDate() ?? now()->startOfDay();

        return DataTables::eloquent($query)
            ->filter(function ($query) use ($filters, $today) {
                $query->filter(Arr::only($filters, ['search', 'status', 'space_id', 'unit_id', 'date_from', 'date_to', 'confirmed']));
                // Ending: issued / signed ending in the next N days | ended (before today) with no renewal annex
                match ($filters['ending'] ?? null) {
                    'soon' => $query->whereIn('contracts.status', ['issued', 'signed'])->whereDate('contracts.ends_on', '>=', $today)
                        ->whereDate('contracts.ends_on', '<=', $today->copy()->addDays((int) config('contractmodule.ending_days'))),
                    'ended' => $query->whereIn('contracts.status', ['issued', 'signed', 'ended', 'terminated'])->whereDate('contracts.ends_on', '<', $today)
                        ->whereDoesntHave('renewals'),
                    default => null,
                };
            })
            ->setRowId(fn ($contract) => 'row-' . $contract->id)
            ->setRowClass(fn ($contract) => $contract->status === 'cancelled' ? 'row-muted' : '')
            ->addColumn('number_html', fn ($contract) => view('contractmodule::Contract.partials.row-number', compact('contract'))->render())
            ->addColumn('tenant_html', fn ($contract) => view('contractmodule::Contract.partials.row-tenant', compact('contract'))->render())
            ->addColumn('member_html', fn ($contract) => view('contractmodule::Contract.partials.row-member', compact('contract'))->render())
            // + the contract's unit no. under it when it has one (2026-12-03, user)
            ->addColumn('place', fn ($contract) => e(($contract->space?->name ?? '-') . ' › ' . ($contract->unit?->name ?? $contract->unit_text ?? '-'))
                . (trim((string) $contract->unit_number) !== '' ? '<div class="text-xs text-slate-500">رقم الوحدة: <bdo dir="ltr">' . e(trim($contract->unit_number)) . '</bdo></div>' : ''))
            ->addColumn('term_html', fn ($contract) => view('contractmodule::Contract.partials.row-term', ['contract' => $contract, 'today' => $today])->render())
            ->addColumn('status_html', fn ($contract) => view('contractmodule::Contract.partials.status', compact('contract'))->render())
            ->addColumn('by', fn ($contract) => e($contract->creatable?->userable?->displayName() ?? '-'))
            ->addColumn('actions', fn ($contract) => view('contractmodule::Contract.partials.row-actions', compact('contract'))->render())
            ->rawColumns(['number_html', 'tenant_html', 'member_html', 'place', 'term_html', 'status_html', 'actions'])
            ->only(['DT_RowId', 'DT_RowClass', 'number_html', 'tenant_html', 'member_html', 'place', 'term_html', 'status_html', 'by', 'actions']);
    }

    // Create contract / Renew contract (?reservation_id=): the draft form, filled by ContractService::draftFor()
    public function create(Request $request)
    {
        // "Contract first" (2026-12-03): no reservation = a standalone draft (the party typed, the proposed reservation's inputs)
        if (!$request->filled('reservation_id')) {
            return view('contractmodule::Contract.create', [
                'reservation' => new Reservation(['account_id' => $this->accountId()]),
                'draft' => $this->contractService->standaloneDraft($this->accountId()),
                'terms' => $this->terms(),
            ] + $this->standaloneOptions(null));
        }
        $reservation = $this->contractService->findReservation($this->accountId(), $request->query('reservation_id'));
        try {
            $draft = $this->contractService->draftFor($reservation);
        } catch (\Illuminate\Validation\ValidationException $e) {
            abort(422, collect($e->errors())->flatten()->first());
        }
        return view('contractmodule::Contract.create', compact('reservation', 'draft') + ['terms' => $this->terms()]
            + $this->contractService->editorData($reservation, null, $draft));
    }

    public function store(ContractRequest $request)
    {
        if ($request->isStandalone()) {
            $contract = $this->contractService->createStandalone($this->accountId(), $request->validated(), Auth::user());
            return response()->json([
                'message' => 'The draft contract has been created (no reservation yet: Confirm it to make the reservation).',
                'redirect' => $this->route('show', $contract->id),
            ]);
        }
        $contract = $this->contractService->createDraft($this->accountId(), $request->input('reservation_id'), $request->validated(), Auth::user());

        return response()->json([
            'message' => ($contract->isRenewal() ? 'The renewal annex' : 'The contract') . ' draft has been created.',
            // the draft page is a full page: on to the contract (PDF / Issue from there)
            'redirect' => $this->route('show', $contract->id),
        ]);
    }

    public function show($id)
    {
        $contract = $this->contractService->findContract($this->accountId(), $id);
        $languages = $this->contractService->languages($contract);
        return view('contractmodule::Contract.show', [
            'contract' => $contract->load(['events.creatable.userable']),
            // the contract with its annexes (Phase 3)
            'chain' => $this->contractService->chain($contract),
            // the whole contract as printed (the PDF's data), one per language
            'documents' => array_values(array_filter(array_map(fn ($lang) => $this->contractService->pdfData($this->accountId(), $id, $lang), $languages),
                fn ($document) => $document['body'] !== null)),
            'missing' => $contract->isDraft() ? $this->contractService->missingToIssue($contract) : [],
            'languages' => $languages,
            'hasScan' => (bool) $this->contractService->signedPath($contract),
        ]);
    }

    public function edit($id)
    {
        $contract = $this->contractService->findContract($this->accountId(), $id);
        abort_unless($this->contractService->can($contract, 'edit', Auth::user()), 403, 'Only a draft can be edited.');
        $reservation = $this->contractService->reservationOf($contract) ?? abort(404);
        return view('contractmodule::Contract.edit', ['contract' => $contract, 'reservation' => $reservation, 'terms' => $this->terms()]
            + ($contract->isUnconfirmed() ? $this->standaloneOptions($reservation, $contract) : [])
            + $this->contractService->editorData($reservation, $contract));
    }

    // the standalone draft page's extra data: the reservation form's drop menus (its saved choice: $reservation = the preview) + templates
    // the place chain = Template -> Space -> Subscription Type -> Unit -> Plan (ContractService::standalonePlaceOptions())
    private function standaloneOptions(?Reservation $reservation, ?Contract $contract = null): array
    {
        $options = app(ReservationService::class)->formOptions($this->accountId(), $reservation);
        $place = $this->contractService->standalonePlaceOptions($this->accountId(), $options, $reservation, $contract?->contract_template_id ? (int) $contract->contract_template_id : null);
        return ['standalone' => true, 'proposed' => $reservation, 'templates' => $this->contractService->contractTemplateOptions($this->accountId())]
            + $place + $options;
    }

    // Confirm (a standalone draft): the reservation form pre-filled from the draft + the member choice (the phone's match / a new one)
    public function confirmForm($contract)
    {
        Gate::authorize('reservations.create');
        $contract = $this->contractService->findContract($this->accountId(), $contract);
        abort_unless($this->contractService->can($contract, 'confirm', Auth::user()), 403, 'Only a draft without a reservation can be confirmed.');
        $reservation = $this->contractService->reservationOf($contract);
        return view('contractmodule::Contract.confirm', ['contract' => $contract, 'reservation' => $reservation,
            'memberChoice' => $this->contractService->memberChoice($contract)]
            + app(ReservationService::class)->formOptions($this->accountId(), $reservation));
    }

    public function confirm(ContractConfirmRequest $request, $contract)
    {
        Gate::authorize('reservations.create');
        [$contract, $reservation] = $this->contractService->confirm($this->accountId(), $contract, $request->validated(), Auth::user());

        return response()->json([
            'message' => 'Reservation #' . $reservation->id . ' has been made and linked to the contract: issue it when ready.',
            'reload' => true,
            'redirect' => $this->route('show', $contract->id),
        ]);
    }

    // Cancel a draft not confirmed (anyone with contracts.draft): the reason
    public function cancelDraftForm($id)
    {
        $contract = $this->contractService->findContract($this->accountId(), $id);
        abort_unless($this->contractService->can($contract, 'cancel_draft', Auth::user()), 403, 'Only a draft without a reservation can be cancelled here.');
        return view('contractmodule::Contract.cancel-draft', compact('contract'));
    }

    public function cancelDraft(ContractCancelDraftRequest $request, $id)
    {
        $contract = $this->contractService->cancelDraft($this->accountId(), $id, $request->validated()['reason'], Auth::user());

        return response()->json([
            'message' => 'The draft has been cancelled' . ($contract->unit_number ? ' (unit number ' . $contract->unit_number . ' is free again)' : '') . '.',
            'reload' => true,
            'redirect' => $this->route('show', $contract->id),
        ]);
    }

    public function update(ContractRequest $request, $id)
    {
        $contract = $this->contractService->updateDraft($this->accountId(), $id, $request->validated(), Auth::user());

        return response()->json([
            'message' => 'The draft has been saved.',
            'redirect' => $this->route('show', $contract->id),
        ]);
    }

    public function issue($id)
    {
        $contract = $this->contractService->issue($this->accountId(), $id, Auth::user());

        return response()->json([
            'message' => 'Contract #' . $contract->contract_no . ' has been issued.',
            'reload' => true,
            'redirect' => $this->route('show', $contract->id),
            'modal' => $this->route('show', $contract->id),
        ]);
    }

    // the PDF (?lang=ar | en; a new tab): mpdf A4, Cairo, RTL for Arabic, DRAFT / CANCELLED watermark
    public function pdf(Request $request, $id)
    {
        $lang = $request->query('lang') === 'en' ? 'en' : 'ar';
        // ?plain=1 (2026-12-03): a draft printed without the DRAFT watermark, its number left blank — every such print in the Access Log
        // allowed only on a draft without a reservation (ContractService::can() plain_pdf): with a reservation, not issued = 403
        if ($request->boolean('plain')) {
            abort_unless($this->contractService->can($this->contractService->findContract($this->accountId(), $id), 'plain_pdf', Auth::user()), 403,
                'A draft with a reservation prints with the DRAFT watermark until it is issued.');
        }
        $data = $this->contractService->pdfData($this->accountId(), $id, $lang, $request->boolean('plain'));
        abort_unless($data['body'] !== null, 404, 'This contract has no ' . ($lang === 'en' ? 'English' : 'Arabic') . ' text.');
        $watermark = $data['plain'] ? null : (['draft' => 'DRAFT', 'cancelled' => 'CANCELLED'][$data['contract']->status] ?? null);
        if ($data['plain']) {
            app(AccessLogService::class)->record('export', Auth::user(), [
                'page' => 'Draft contract PDF without watermark · draft #' . $data['contract']->id . ' (' . strtoupper($lang) . ')',
                'format' => 'pdf', 'subject' => $data['contract'],
            ], true);
        }

        // Cairo everywhere (autoLangToFont would print Arabic in mpdf's XB Riyaz, 2026-11-25); without its files: mpdf's own fonts
        $cairo = is_file(config('pdf.font_path') . 'Cairo-Regular.ttf');
        $config = [
            'format' => 'A4',
            'margin_top' => 31, 'margin_bottom' => 18, 'margin_left' => 9, 'margin_right' => 9, 'margin_header' => 9, 'margin_footer' => 7,
            'instanceConfigurator' => function ($mpdf) use ($watermark, $lang, $cairo) {
                $mpdf->autoScriptToLang = !$cairo;
                $mpdf->autoLangToFont = !$cairo;
                if ($lang === 'ar') {
                    $mpdf->SetDirectionality('rtl');
                }
                if ($watermark) {
                    $mpdf->SetWatermarkText($watermark, 0.08);
                    $mpdf->watermark_font = 'dejavusans';
                    $mpdf->showWatermarkText = true;
                }
            },
        ];
        if (!$cairo) {
            $config['default_font'] = 'dejavusans';
        }

        // the file name (user 2026-12-03): "عقد <unit name> <unit no.>.pdf" (e.g. عقد Virtual Office V 105.pdf; the English text + " (EN)");
        // also the PDF's own title (the tab title; browsers save an inline PDF by it); the old name = the ASCII fallback of old browsers
        $contract = $data['contract'];
        $ascii = 'contract-' . (!$data['plain'] && $contract->contract_no ? $contract->contract_no : 'draft-' . $contract->id) . ($lang === 'en' ? '-en' : '') . '.pdf';
        $unit = trim((string) $contract->unit?->name);
        $title = $unit !== '' ? trim(str_replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], ' ', 'عقد ' . $unit . ' ' . trim((string) $contract->unit_number))) . ($lang === 'en' ? ' (EN)' : '') : null;
        $name = $title ? $title . '.pdf' : $ascii;
        $data['fileTitle'] = $title;

        $pdf = Pdf::loadView('contractmodule::Contract.pdf', $data, [], $config)->output();
        return response($pdf, 200, ['Content-Type' => 'application/pdf',
            'Content-Disposition' => \Symfony\Component\HttpFoundation\HeaderUtils::makeDisposition('inline', $name, $ascii)]);
    }

    // Upload signed: the signing date + the scan (an issued contract; a signed one's scan = the owner)
    public function signedForm($id)
    {
        $contract = $this->contractService->findContract($this->accountId(), $id);
        abort_unless($this->contractService->can($contract, 'sign', Auth::user()) || $this->contractService->can($contract, 'replace_scan', Auth::user()), 403);
        return view('contractmodule::Contract.signed', compact('contract'));
    }

    public function signed(ContractSignedRequest $request, $id)
    {
        $contract = $this->contractService->markSigned($this->accountId(), $id, $request->validated() + ['signed_file' => $request->file('signed_file')], Auth::user());

        return response()->json([
            'message' => 'Contract ' . $contract->number_label . ' is signed.',
            'reload' => true,
            'redirect' => $this->route('show', $contract->id),
            'modal' => $this->route('show', $contract->id),
        ]);
    }

    // the signed scan: a private file, only the contract's account (and its employees) can open it
    public function signedFile($id)
    {
        $contract = $this->contractService->findContract($this->accountId(), $id);
        $path = $this->contractService->signedPath($contract) ?? abort(404);
        return Storage::disk('local')->response($path, 'contract-' . ($contract->contract_no ?: $contract->id) . '-signed.' . pathinfo($path, PATHINFO_EXTENSION));
    }

    // a draft only (the owner any draft, an employee their own)
    public function destroy($id)
    {
        $this->contractService->deleteDraft($this->accountId(), $id, Auth::user());

        return response()->json([
            'message' => 'The draft has been deleted.',
            'reload' => true,
            'redirect' => $this->route('index'),
        ]);
    }

    // the term choices: [months => "12 months"] (+ "The reservation's period" in the form)
    private function terms(): array
    {
        return collect(config('contractmodule.terms'))->mapWithKeys(fn ($months) => [$months => ContractTemplate::termLabel($months)])->all();
    }
}
