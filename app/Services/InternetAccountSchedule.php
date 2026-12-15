<?php

namespace App\Services;

use App\Models\InternetSoa;
use App\Models\StoreBillingAccount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class InternetAccountSchedule
{
    public static function configure(StoreBillingAccount $account, int $userId): void
    {
        if ($account->module !== 'internet-soa') {
            $account->due_day = null;
            $account->automatic_creation_day = null;
        }

        if (!$account->automatic_creation_day) {
            $account->next_automatic_creation = null;
            $account->automatic_created_by = null;
            return;
        }

        if ($account->amount <= 0) {
            throw ValidationException::withMessages(['amount' => 'Enter a positive amount for automatic monthly requests.']);
        }
        if ((int) $account->billing_cycle_months !== 1) {
            throw ValidationException::withMessages(['billing_cycle_months' => 'Choose a monthly billing cycle for automatic monthly requests.']);
        }

        if (!$account->next_automatic_creation || $account->isDirty('automatic_creation_day')) {
            $today = CarbonImmutable::today('Asia/Manila');
            $next = self::dayInMonth($today, $account->automatic_creation_day);
            if ($next->lt($today)) {
                $next = self::dayInMonth($today->startOfMonth()->addMonth(), $account->automatic_creation_day);
            }
            $account->next_automatic_creation = $next;
            $account->automatic_created_by = $userId;
        }
    }

    public static function generate(int $accountId, CarbonImmutable $today): int
    {
        return DB::transaction(function () use ($accountId, $today) {
            DuplicateBills::lock();
            $account = StoreBillingAccount::with(['store', 'supplier'])->whereKey($accountId)->lockForUpdate()->firstOrFail();
            if ($account->module !== 'internet-soa' || !$account->is_active || !$account->next_automatic_creation
                || !$account->store->is_active || !$account->supplier->is_active) {
                return 0;
            }

            $created = 0;
            $run = $account->next_automatic_creation;
            for ($cycle = 0; $cycle < 12 && $run->toDateString() <= $today->toDateString(); $cycle++) {
                $period = $run->format('Y-m');
                if (!DuplicateBills::activeForPeriod('internet-soa', $period)
                    ->where(fn ($query) => $query->where('store_id', $account->store_id)->orWhere('billing_account_id', $account->id))->exists()) {
                    self::createRequest($account, $run);
                    $created++;
                }
                $run = self::dayInMonth($run->startOfMonth()->addMonth(), $account->automatic_creation_day);
            }

            $account->next_automatic_creation = $run;
            // Advancing the scheduler is internal bookkeeping, separate from editing the account settings.
            $account->saveQuietly();
            return $created;
        });
    }

    private static function createRequest(StoreBillingAccount $account, CarbonImmutable $run): void
    {
        $dueDay = $account->due_day ?? $account->automatic_creation_day;
        $dueMonth = $dueDay < $account->automatic_creation_day ? $run->startOfMonth()->addMonth() : $run;
        $record = new InternetSoa([
            'store_id' => $account->store_id,
            'billing_account_id' => $account->id,
            'amount' => $account->amount,
            'billing_period' => $run->format('Y-m'),
            'due_date' => self::dayInMonth($dueMonth, $dueDay),
        ]);
        $record->store_name = $account->store->name;
        $record->supplier_id = $account->supplier_id;
        $record->provider = $account->supplier->name;
        $record->account_number = $account->account_number;
        $record->status = 'awaiting_soa';
        $record->created_by = $account->automatic_created_by;
        $record->save();
    }

    private static function dayInMonth(CarbonImmutable $month, int $day): CarbonImmutable
    {
        return $month->day(min($day, $month->daysInMonth));
    }
}
