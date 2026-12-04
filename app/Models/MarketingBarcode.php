<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketingBarcode extends Model
{
    public const PRODUCT_PREFIXES = ['bw' => '480901120', 'asset' => '551210914'];
    public const CATEGORIES = ['bw' => 'BW Products', 'asset' => 'Asset Items', 'other' => 'Other'];

    protected $fillable = ['barcode_value', 'product_id', 'registered_product_id', 'label', 'category', 'created_by'];
}
