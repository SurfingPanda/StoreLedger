<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketingDocument extends Model
{
    protected $fillable = ['user_id', 'title', 'content'];
}
