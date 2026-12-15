<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class StoreBillingAccount extends Model {
    protected $attributes = ['is_active' => true];
    protected $fillable = ['store_id', 'supplier_id', 'module', 'account_number', 'amount', 'billing_cycle_months', 'is_active', 'due_day', 'automatic_creation_day'];
    protected $hidden = ['name_key', 'identity_key', 'automatic_created_by'];
    protected function casts(): array
    {
        return [
            'is_active' => 'boolean', 'amount' => 'decimal:2', 'due_day' => 'integer',
            'automatic_creation_day' => 'integer', 'next_automatic_creation' => 'immutable_date:Y-m-d',
        ];
    }
    public function store() { return $this->belongsTo(Store::class); }
    public function supplier() { return $this->belongsTo(Supplier::class); }
}
