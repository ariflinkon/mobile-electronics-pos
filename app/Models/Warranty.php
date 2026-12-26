<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Warranty extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['starts_on' => 'date:Y-m-d', 'ends_on' => 'date:Y-m-d'];
}
