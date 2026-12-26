<?php

namespace App\Models;

use App\Models\Concerns\AppendOnly;
use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class UnitEvent extends Model
{
    use AppendOnly, BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['at' => 'datetime'];
}
