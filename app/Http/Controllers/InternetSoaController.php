<?php

namespace App\Http\Controllers;

use App\Models\InternetSoa;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;
use App\Services\WorkflowNotifications;
use App\Services\RecurringBilling;
use App\Services\CurrentStatement;
use App\Services\RequestRecordFilters;
use App\Services\DuplicateBills;
use App\Services\DirectoryLinks;
use App\Services\TableSort;
use App\Services\RequestRevisions;
use App\Services\RequestComments;
use App\Services\PrivateAttachments;
use App\Services\SafeUploads;
use App\Services\SecurityAudit;

class InternetSoaController extends Controller
{
    private const PAST_BILLING_YEAR = 'Choose a billing month in the current year or later.';

    public function destroy(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate([
            'passcode' => ['required', 'string', 'digits:4'],
            'workflow_version' => ['required', 'integer', 'min:1'],
        ]);
        if (!hash_equals((string) config('security.internet_soa_delete_passcode'), $data['passcode'])) {
            throw ValidationException::withMessages(['passcode' => 'The delete passcode is incorrect.']);
        }

        DB::transaction(function () use ($request, $internetSoa) {
            DuplicateBills::lock();
            $record = InternetSoa::whereKey($internetSoa->id)->lockForUpdate()->firstOrFail();
            RequestRevisions::checkVersion($request, $record);
            abort_unless($record->canBeDeleted() && !$record->payment()->exists(), 409, 'Processed or paid Internet SOAs cannot be deleted.');
            $record->delete();
            SecurityAudit::record('billing', 'request.deleted', $record, ['status' => $record->status]);
        });

        return response()->json(['message' => 'Internet SOA deleted.']);
    }

    public function returnRequest(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(RequestRevisions::returnRequest($request, $internetSoa));
    }

    public function resubmit(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(RequestRevisions::resubmit($request, $internetSoa));
    }

    public function reopen(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(RequestRevisions::reopen($request, $internetSoa));
    }

    public function cancelDuplicate(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(DuplicateBills::cancel($request, $internetSoa));
    }

    public function billingMetadata(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(DuplicateBills::metadata($request, $internetSoa));
    }

    public function recurrence(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(RecurringBilling::configure($request, $internetSoa));
    }

    public function statement(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(CurrentStatement::upload($request, $internetSoa));
    }

    public function statementCandidates(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        abort_unless($internetSoa->status === 'awaiting_soa', 409, 'This request is no longer awaiting a statement.');
        $period = DuplicateBills::period($internetSoa);

        return response()->json([
            'period' => $period,
            'max_uploads' => max(1, (int) ini_get('max_file_uploads')),
            'records' => DuplicateBills::activeForPeriod('internet-soa', $period)
                ->where('status', 'awaiting_soa')
                ->orderBy('store_name')->orderBy('id')
                ->get(['id', 'store_name', 'provider', 'amount', 'workflow_version']),
        ])->header('Cache-Control', 'no-store');
    }

    public function attachStatements(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $rules = CurrentStatement::rules();
        $entries = $request->validate([
            'entries' => ['required', 'array', 'list', 'max:'.max(1, (int) ini_get('max_file_uploads'))],
            'entries.*' => ['required', 'array:id,workflow_version,amount,soa'],
            'entries.*.id' => ['required', 'integer', 'distinct', 'min:1'],
            'entries.*.workflow_version' => ['required', 'integer', 'min:1'],
            'entries.*.amount' => $rules['amount'],
            'entries.*.soa' => $rules['soa'],
        ], ['entries.*.soa.required' => 'Select a statement for every store. If a file did not upload, try a smaller batch.'])['entries'];
        $ids = array_map('intval', array_column($entries, 'id'));
        abort_unless(in_array($internetSoa->id, $ids, true), 422, 'Include the original request in the batch.');

        $paths = [];
        try {
            foreach ($entries as $index => $entry) {
                $file = $this->storeStatement($entry['soa'], $paths, "entries.$index.soa");
                $entries[$index]['path'] = $file['attachment_path'];
            }
            DB::transaction(function () use ($request, $internetSoa, $ids, $entries) {
                DuplicateBills::lock();
                $records = InternetSoa::whereKey($ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
                abort_unless($records->count() === count($ids), 409, 'A selected request is no longer available. Reopen Attach SOA to refresh the list.');
                $period = DuplicateBills::period($records[$internetSoa->id]);
                foreach ($entries as $entry) {
                    $record = $records[$entry['id']];
                    abort_unless($record->workflow_version === (int) $entry['workflow_version']
                        && DuplicateBills::period($record) === $period, 409, 'A selected request changed. Reopen Attach SOA to refresh the list.');
                    CurrentStatement::attach($request, $record, $entry['amount'], $entry['path'], $entry['soa']);
                }
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($paths);
            throw $error;
        }

        $count = count($entries);
        return response()->json(['message' => $count === 1
            ? 'SOA attached and sent to Accounting.'
            : "$count SOAs attached and sent to Accounting."]);
    }

    public function update(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $entryRules = self::entryRules();
        $data = $request->validate([
            'workflow_version' => ['required', 'integer', 'min:1'],
            'due_date' => $entryRules['due_date'],
            'amount' => CurrentStatement::rules()['amount'],
            'purchase_request_number' => ['nullable', 'string', 'digits_between:1,8'],
            'soa' => ['required_if:has_soa,1', ...$entryRules['soa']],
            'purchase_request' => ['required_if:has_purchase_request,1', ...$entryRules['purchase_request']],
        ]);

        $paths = [];
        try {
            $statement = isset($data['soa']) ? $this->storeStatement($data['soa'], $paths, 'soa') : [];
            $purchaseRequest = isset($data['purchase_request']) ? $this->storePurchaseRequest($data['purchase_request'], $paths, 'purchase_request') : [];
            DB::transaction(function () use ($request, $internetSoa, $data, $statement, $purchaseRequest) {
                DuplicateBills::lock();
                $record = InternetSoa::whereKey($internetSoa->id)->lockForUpdate()->firstOrFail();
                RequestRevisions::checkVersion($request, $record);
                abort_unless($record->canBeEdited(), 409, 'Only requests awaiting a statement or voucher can be edited here.');
                $before = RequestRevisions::snapshot($record);
                $record->fill(collect($data)->only(['due_date', 'amount'])->all());
                if (array_key_exists('purchase_request_number', $data)) {
                    $record->purchase_request_number = $data['purchase_request_number'] === null
                        ? null : str_pad($data['purchase_request_number'], 8, '0', STR_PAD_LEFT);
                }
                $record->forceFill($statement + $purchaseRequest);
                if ($statement) {
                    $record->status = 'awaiting_voucher';
                }
                if (!$record->isDirty()) {
                    return;
                }
                DuplicateBills::assertClear($record);
                $record->workflow_version++;
                $record->save();
                RequestRevisions::event($record, $request, 'internet_soa_updated', 'Pending Internet SOA updated by admin.', $before);
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($paths);
            throw $error;
        }

        return response()->json(['message' => 'Internet SOA updated.']);
    }

    public function payment(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'finance', 403);
        abort_unless($internetSoa->status === 'vouchered', 409, 'Only processed vouchers awaiting payment can be paid.');
        $data = $request->validate([
            'workflow_version' => ['nullable', 'integer', 'min:1'],
            'paid_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.now('Asia/Manila')->toDateString()],
            'method' => ['required', 'in:bank_transfer,cash,check,e_wallet,other'],
            'reference' => ['required', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'proof' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:10240'],
        ]);
        $file = $request->file('proof');
        $path = \App\Services\SafeUploads::store($file, 'internet-payment-proofs', 'proof');
        abort_unless($path, 500, 'Could not save the proof of payment. Please try again.');
        try {
            DB::transaction(function () use ($request, $internetSoa, $data, $file, $path) {
                DuplicateBills::lock();
                $record = InternetSoa::whereKey($internetSoa->id)->lockForUpdate()->firstOrFail();
                abort_unless($record->status === 'vouchered', 409, 'This voucher is no longer awaiting payment. Refresh to see the latest details.');
                RequestRevisions::checkVersion($request, $record);
                DuplicateBills::assertClear($record);
                $payment = $record->payment()->make(collect($data)->except('proof')->all());
                $payment->amount = $record->amount;
                $payment->user_id = $request->user()->id;
                $payment->proof_path = $path;
                $payment->proof_name = mb_substr(basename(str_replace('\\', '/', $file->getClientOriginalName())), 0, 255);
                $payment->save();
                $record->status = 'paid';
                $record->workflow_version++;
                $record->save();
                WorkflowNotifications::paymentProcessed($record);
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($path);
            throw $error;
        }
        return response()->json(['message' => 'Payment recorded and SOA request marked as paid.'], 201);
    }

    public function paymentProof(Request $request, InternetSoa $internetSoa): StreamedResponse
    {
        $payment = $internetSoa->payment;
        abort_unless($payment && Storage::disk('local')->exists($payment->proof_path), 404);
        return \App\Services\PrivateAttachments::respond($request, $payment->proof_path, $payment->proof_name);
    }

    public function details(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        $request->validate([
            'history_page' => ['nullable', 'integer', 'min:1'],
            'revisions_page' => ['nullable', 'integer', 'min:1'],
            'comments_page' => ['nullable', 'integer', 'min:1'],
        ]);
        $history = TableSort::history(DirectoryLinks::history($internetSoa)->with(['creator', 'voucherActor', 'payment.recordedBy']), $request, 'due_date')
            ->paginate($this->pageSize($request, 10, 'history_per_page'), ['*'], 'history_page');
        $history->through(function ($record) {
            if ($record->payment) {
                $record->payment->setAttribute('proof_url', route('internet-soa.payment-proof', $record));
            }
            return array_merge($record->toArray(), ['duplicate_count' => count(DuplicateBills::matches($record)), 'detail_url' => route('internet-soa.detail', $record), 'attachment_url' => route('internet-soa.attachment', $record)]);
        });
        $internetSoa->setAttribute('recurrence', RecurringBilling::scheduleFor($internetSoa));
        $internetSoa->load(['creator', 'voucherActor', 'payment.recordedBy', 'store.assignedRso', 'supplier', 'billingAccount']);
        if ($internetSoa->payment) {
            $internetSoa->payment->setAttribute('proof_url', route('internet-soa.payment-proof', $internetSoa));
        }
        return response()->json([
            'record' => array_merge($internetSoa->toArray(), [
                'attachment_url' => route('internet-soa.attachment', $internetSoa),
                'purchase_request_url' => $internetSoa->purchase_request_path ? route('internet-soa.purchase-request', $internetSoa) : null,
            ]),
            'timeline' => \App\Services\RequestTimeline::history($internetSoa, $request),
            'revisions' => RequestRevisions::history($internetSoa, $request),
            'revision_permissions' => RequestRevisions::permissions($request, $internetSoa),
            'duplicates' => DuplicateBills::matches($internetSoa),
            'history' => $history,
            'comments' => $internetSoa->comments()->with('author')->orderByDesc('id')->paginate(20, ['*'], 'comments_page')->through(fn ($comment) => RequestComments::present($comment, $internetSoa)),
        ]);
    }

    public function comment(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        return response()->json(RequestComments::create($request, $internetSoa), 201);
    }

    public function commentAttachment(Request $request, InternetSoa $internetSoa, int $commentId): StreamedResponse
    {
        return RequestComments::attachment($request, $internetSoa, $commentId);
    }

    public function voucherAction(Request $request, InternetSoa $internetSoa): JsonResponse
    {
        abort_unless($request->user()->role === 'accounting', 403);
        $data = $request->validate([
            'workflow_version' => ['nullable', 'integer', 'min:1'],
            'action' => ['required', 'in:process,cancel'],
            'voucher_reference' => ['required_if:action,process', 'nullable', 'string', 'max:100'],
            'cancellation_reason' => ['required_if:action,cancel', 'nullable', 'string', 'max:5000'],
        ]);
        $status = $data['action'] === 'process' ? 'vouchered' : 'cancelled';
        // Only one accountant can resolve a pending SOA request, including simultaneous requests.
        $updated = DB::transaction(function () use ($request, $internetSoa, $data, $status) {
            DuplicateBills::lock();
            $current = $internetSoa->fresh();
            RequestRevisions::checkVersion($request, $current);
            if ($status === 'vouchered') DuplicateBills::assertClear($current);
            $updated = InternetSoa::whereKey($internetSoa->id)->where('status', 'awaiting_voucher')->update([
            'workflow_version' => DB::raw('workflow_version + 1'),
            'status' => $status,
            'voucher_action_by' => $request->user()->id,
            'voucher_action_at' => now(),
            'voucher_reference' => $status === 'vouchered' ? ($data['voucher_reference'] ?? null) : null,
            'cancellation_reason' => $status === 'cancelled' ? $data['cancellation_reason'] : null,
        ]);
            if ($updated) \App\Services\SecurityAudit::record('billing', $status === 'vouchered' ? 'voucher.processed' : 'request.cancelled',
                $internetSoa->fresh(), \App\Services\SecurityAudit::clean($current->getAttributes()), \App\Services\SecurityAudit::clean($internetSoa->fresh()->getAttributes()));
            if ($updated && $status === 'vouchered') WorkflowNotifications::voucherProcessed($internetSoa->fresh());
            return $updated;
        });
        if (!$updated) {
            return response()->json(['message' => 'This SOA request has already been processed or cancelled. Refresh the queue to see the latest records.'], 409);
        }
        return response()->json([
            'message' => $status === 'vouchered' ? 'Voucher processed and sent to Finance for payment.' : 'SOA request cancelled.',
            'record' => $internetSoa->fresh(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:150'],
            'page' => ['nullable', 'integer', 'min:1'],
            'status' => ['sometimes', 'required', 'in:all,awaiting_soa,awaiting_voucher,needs_revision,processed,vouchered,paid,cancelled'],
            'sort' => ['sometimes', 'required', 'in:id,store_name,due_date,amount,status,created_at,attachment_name'],
            'direction' => ['sometimes', 'required', 'in:asc,desc'],
        ]);
        $data = array_merge($data, RequestRecordFilters::validate($request));
        $query = InternetSoa::query();
        $status = $data['status'] ?? match ($request->user()->role) {
            'accounting' => 'awaiting_voucher',
            'finance' => 'vouchered',
            default => 'all',
        };
        if ($status === 'processed') {
            $query->whereIn('status', ['vouchered', 'paid']);
        } elseif ($status !== 'all') {
            $query->where('status', $status);
        }
        if (!empty($data['search'])) {
            $query->where('store_name', 'like', '%'.addcslashes($data['search'], '%_\\').'%');
        }
        RequestRecordFilters::apply($query, $data, 'due_date');
        $sort = $data['sort'] ?? 'due_date';
        $direction = $data['direction'] ?? 'asc';
        if ($sort === 'status') {
            $query->orderByRaw("CASE status WHEN 'needs_revision' THEN -1 WHEN 'awaiting_soa' THEN 0 WHEN 'awaiting_voucher' THEN 1 WHEN 'vouchered' THEN 2 WHEN 'paid' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END ".$direction);
        } else {
            $query->orderBy($sort, $direction);
        }
        if ($sort !== 'id') $query->orderBy('id', $direction);
        $records = $query->paginate($this->pageSize($request));
        $admin = $request->user()->role === 'admin';
        $records->through(fn ($record) => array_merge($record->toArray(), [
            'duplicate_count' => count(DuplicateBills::matches($record)),
            'detail_url' => route('internet-soa.detail', $record),
            'attachment_url' => route('internet-soa.attachment', $record),
            'can_edit' => $admin && $record->canBeEdited(),
            'can_delete' => $admin && $record->canBeDeleted(),
        ]));
        $totals = InternetSoa::selectRaw('status, COUNT(*) as total, SUM(amount) as amount')->groupBy('status')->get()->keyBy('status');
        return response()->json(array_merge($records->toArray(), ['summary' => [
            'needs_revision_count' => (int) ($totals->get('needs_revision')?->total ?? 0),
            'awaiting_soa_count' => (int) ($totals->get('awaiting_soa')?->total ?? 0),
            'pending_count' => (int) ($totals->get('awaiting_voucher')?->total ?? 0),
            'pending_amount' => number_format((float) ($totals->get('awaiting_voucher')?->amount ?? 0), 2, '.', ''),
            'awaiting_payment_count' => (int) ($totals->get('vouchered')?->total ?? 0),
            'awaiting_payment_amount' => number_format((float) ($totals->get('vouchered')?->amount ?? 0), 2, '.', ''),
            'paid_count' => (int) ($totals->get('paid')?->total ?? 0),
            'paid_amount' => number_format((float) ($totals->get('paid')?->amount ?? 0), 2, '.', ''),
            'overdue_pending_count' => InternetSoa::where('status', 'awaiting_voucher')->where('due_date', '<', now('Asia/Manila')->toDateString())->count(),
        ]]));
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate(array_merge(DirectoryLinks::rules(), DuplicateBills::rules(), [
            'store_name' => ['required_without:billing_account_id', 'nullable', 'string', 'max:150'],
            'amount' => ['exclude_unless:billing_account_id,null', 'required', 'numeric', 'decimal:0,2', 'min:0.01', 'max:9999999999.99'],
        ], self::entryRules()), ['due_date.date_format' => 'Enter a valid due date with a four-digit year.']);

        $paths = [];
        try {
            $record = $this->prepareEntry($data, $request->user()->id, $paths);
            DB::transaction(function () use ($record) {
                DuplicateBills::lock();
                $this->saveEntry($record);
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($paths);
            throw $error;
        }
        return response()->json([
            'message' => $record->attachment_path
                ? 'Internet SOA saved and queued for Accounting voucher processing.'
                : 'Internet SOA saved. Attach the statement when it is available to send the request to Accounting.',
            'status' => $record->status,
        ], 201);
    }

    public function availability(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate(['billing_period' => self::batchPeriodRules()], [
            'billing_period.after_or_equal' => self::PAST_BILLING_YEAR,
        ]);

        return response()->json($this->usedDirectoryEntries($data['billing_period']))->header('Cache-Control', 'no-store');
    }

    public function storeBatch(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $rules = self::entryRules();
        $data = $request->validate([
            'billing_period' => self::batchPeriodRules(),
            'purchase_request_number' => ['required', 'string', 'digits_between:1,8'],
            'purchase_request' => ['required_if:has_purchase_request,1', ...$rules['purchase_request']],
            'entries' => ['required', 'array', 'list', 'min:1'],
            'entries.*' => ['required', 'array:store_id,billing_account_id,due_date,soa,purchase_request,has_soa,has_purchase_request'],
            'entries.*.store_id' => ['required', 'integer', 'distinct', 'exists:stores,id'],
            'entries.*.billing_account_id' => ['required', 'integer', 'distinct', 'exists:store_billing_accounts,id'],
            'entries.*.due_date' => $rules['due_date'],
            'entries.*.soa' => ['required_if:entries.*.has_soa,1', ...$rules['soa']],
            'entries.*.purchase_request' => ['required_if:entries.*.has_purchase_request,1', ...$rules['purchase_request']],
        ], [
            'billing_period.after_or_equal' => self::PAST_BILLING_YEAR,
            'purchase_request_number.required' => 'Set the PR number before saving.',
            'purchase_request_number.digits_between' => 'Enter up to eight digits for the PR number.',
            'purchase_request.required_if' => 'The selected purchase request did not upload. Try again with fewer attachments.',
            'entries.*.store_id.distinct' => 'Choose a different store for each request.',
            'entries.*.billing_account_id.distinct' => 'Choose a different supplier account for each request.',
            'entries.*.due_date.date_format' => 'Enter a valid due date with a four-digit year.',
            'entries.*.soa.required_if' => 'The selected statement did not upload. Try again with fewer attachments.',
            'entries.*.purchase_request.required_if' => 'The selected purchase request did not upload. Try again with fewer attachments.',
        ]);

        $paths = [];
        $records = [];
        $purchaseRequestNumber = str_pad($data['purchase_request_number'], 8, '0', STR_PAD_LEFT);
        try {
            $sharedPurchaseRequest = [];
            if ($file = $data['purchase_request'] ?? null) {
                $sharedPurchaseRequest = $this->storePurchaseRequest($file, $paths, 'purchase_request');
            }

            foreach ($data['entries'] as $index => $entry) {
                $record = $this->prepareEntry($entry + [
                    'billing_period' => $data['billing_period'],
                    'purchase_request_number' => $purchaseRequestNumber,
                ], $request->user()->id, $paths, "entries.$index.");
                if ($sharedPurchaseRequest && !$record->purchase_request_path) {
                    $record->forceFill($sharedPurchaseRequest);
                }
                $records[] = $record;
            }

            DB::transaction(function () use ($records, $data) {
                DuplicateBills::lock();
                $used = $this->usedDirectoryEntries($data['billing_period']);
                foreach ($records as $index => $record) {
                    if (in_array((int) $record->store_id, $used['store_ids'], true)
                        || in_array((int) $record->billing_account_id, $used['billing_account_ids'], true)) {
                        throw ValidationException::withMessages(["entries.$index.store_id" => 'This store or supplier account already has an Internet SOA for the selected billing month.']);
                    }
                    try {
                        $this->saveEntry($record);
                    } catch (ValidationException $error) {
                        throw ValidationException::withMessages(collect($error->errors())->mapWithKeys(
                            fn ($messages, $field) => ["entries.$index.$field" => $messages]
                        )->all());
                    }
                }
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($paths);
            throw $error;
        }

        $count = count($records);
        $statuses = array_unique(array_map(fn ($record) => $record->status, $records));

        return response()->json([
            'message' => $count === 1 ? 'Internet SOA saved.' : "$count Internet SOAs saved.",
            'status' => count($statuses) === 1 ? reset($statuses) : 'all',
        ], 201);
    }

    private static function batchPeriodRules(): array
    {
        $firstMonthOfYear = now('Asia/Manila')->format('Y').'-01';

        return ['bail', 'required', 'date_format:Y-m', 'regex:/^[1-9][0-9]{3}-[0-9]{2}$/D', 'after_or_equal:'.$firstMonthOfYear];
    }

    private static function entryRules(): array
    {
        $attachment = ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:10240'];

        return [
            'due_date' => ['bail', 'required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:9999-12-31'],
            'soa' => $attachment,
            'purchase_request' => $attachment,
        ];
    }

    private function usedDirectoryEntries(string $period): array
    {
        $records = DuplicateBills::activeForPeriod('internet-soa', $period)->orderBy('id')->get(['store_id', 'billing_account_id']);

        return [
            'store_ids' => $records->pluck('store_id')->filter()->map(fn ($id) => (int) $id)->unique()->values()->all(),
            'billing_account_ids' => $records->pluck('billing_account_id')->filter()->map(fn ($id) => (int) $id)->unique()->values()->all(),
        ];
    }

    private function prepareEntry(array $data, int $userId, array &$paths, string $fieldPrefix = ''): InternetSoa
    {
        $record = new InternetSoa(collect($data)->except(['soa', 'purchase_request', 'has_soa', 'has_purchase_request'])->all());
        $record->created_by = $userId;

        if ($file = $data['soa'] ?? null) {
            $record->forceFill($this->storeStatement($file, $paths, $fieldPrefix.'soa'));
        }
        if ($file = $data['purchase_request'] ?? null) {
            $record->forceFill($this->storePurchaseRequest($file, $paths, $fieldPrefix.'purchase_request'));
        }
        $record->status = $record->attachment_path ? 'awaiting_voucher' : 'awaiting_soa';

        return $record;
    }

    private function storeStatement(UploadedFile $file, array &$paths, string $field): array
    {
        $path = SafeUploads::store($file, 'internet-soas', $field);
        abort_unless($path, 500, 'Could not save the SOA attachment. Please try again.');
        $paths[] = $path;

        return [
            'attachment_path' => $path,
            'attachment_name' => mb_substr(basename(str_replace('\\', '/', $file->getClientOriginalName())), 0, 255),
        ];
    }

    private function storePurchaseRequest(UploadedFile $file, array &$paths, string $field): array
    {
        $path = SafeUploads::store($file, 'internet-purchase-requests', $field);
        abort_unless($path, 500, 'Could not save the purchase request. Please try again.');
        $paths[] = $path;

        return [
            'purchase_request_path' => $path,
            'purchase_request_name' => mb_substr(basename(str_replace('\\', '/', $file->getClientOriginalName())), 0, 255),
        ];
    }

    private function saveEntry(InternetSoa $record): void
    {
        $usesSavedAccount = $record->billing_account_id !== null;
        $account = DirectoryLinks::assign($record);
        if ($usesSavedAccount) {
            $amount = $account?->amount;
            if ($amount === null || $amount <= 0) {
                throw ValidationException::withMessages(['amount' => 'Set a positive amount for this supplier account in Stores & suppliers before saving.']);
            }
            $record->amount = $amount;
        }
        DuplicateBills::assertClear($record);
        $record->save();
    }

    public function purchaseRequest(Request $request, InternetSoa $internetSoa): StreamedResponse
    {
        abort_unless($internetSoa->purchase_request_path, 404);
        return PrivateAttachments::respond($request, $internetSoa->purchase_request_path, $internetSoa->purchase_request_name);
    }

    public function attachment(Request $request, InternetSoa $internetSoa): StreamedResponse
    {
        abort_unless($internetSoa->attachment_path && Storage::disk('local')->exists($internetSoa->attachment_path), 404);
        return \App\Services\PrivateAttachments::respond($request, $internetSoa->attachment_path, $internetSoa->attachment_name);
    }
}
