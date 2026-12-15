<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketingMemo extends Model
{
    public const STATUSES = ['draft' => 'Draft', 'published' => 'Published'];

    protected $fillable = [
        'memo_number', 'recipient', 'sender', 'subject', 'issue_date', 'month_code',
        'page_number', 'status', 'body', 'product_table',
    ];

    protected $casts = [
        'issue_date' => 'date',
        'month_code' => 'integer',
        'activity_sections' => 'array',
    ];

    public function activities(): array
    {
        return $this->activity_sections ?? [];
    }
}
