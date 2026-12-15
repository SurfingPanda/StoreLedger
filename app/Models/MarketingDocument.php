<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketingDocument extends Model
{
    public const STATUSES = [
        'draft' => 'Draft',
        'in_review' => 'In Review',
        'approved' => 'Approved',
        'published' => 'Published',
    ];

    protected $fillable = ['user_id', 'title', 'content', 'status', 'tags'];

    protected $casts = ['tags' => 'array'];
}
