<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketingActivity extends Model
{
    public const TYPES = ['Campaign', 'Promotion', 'Content', 'Event', 'Meeting', 'Deadline', 'Other'];

    protected $fillable = ['user_id', 'activity_date', 'title', 'notes', 'activity_type', 'starts_at', 'ends_at', 'location'];
}
