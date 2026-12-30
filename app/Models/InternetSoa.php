<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class InternetSoa extends Model
{
    use SoftDeletes;

    protected $hidden = ['attachment_path', 'purchase_request_path', 'deleted_at'];

    protected $fillable = ['store_id', 'billing_account_id', 'provider', 'billing_period', 'store_name', 'due_date', 'amount', 'purchase_request_number'];

    public function store() { return $this->belongsTo(Store::class); }
    public function supplier() { return $this->belongsTo(Supplier::class); }
    public function billingAccount() { return $this->belongsTo(StoreBillingAccount::class, 'billing_account_id'); }

    public function payment(): HasOne
    {
        return $this->hasOne(InternetSoaPayment::class);
    }

    public function canBeDeleted(): bool
    {
        return in_array($this->status, ['awaiting_soa', 'awaiting_voucher', 'needs_revision', 'cancelled'], true);
    }

    public function canBeEdited(): bool
    {
        return in_array($this->status, ['awaiting_soa', 'awaiting_voucher'], true);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->select(['id', 'name', 'role']);
    }

    public function voucherActor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voucher_action_by')->select(['id', 'name', 'role']);
    }

    public function comments(): HasMany
    {
        return $this->hasMany(InternetSoaComment::class);
    }

    protected function casts(): array
    {
        return ['due_date' => 'date:Y-m-d', 'amount' => 'decimal:2', 'voucher_action_at' => 'datetime', 'duplicate_cancelled_at' => 'datetime', 'returned_at' => 'datetime', 'workflow_version' => 'integer', 'review_cycle' => 'integer'];
    }
}
