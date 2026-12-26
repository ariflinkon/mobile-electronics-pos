<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Sale extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['at' => 'datetime', 'payments' => 'array', 'delivery' => 'array', 'neir_agreed' => 'boolean', 'vat_rate' => 'float'];
}
