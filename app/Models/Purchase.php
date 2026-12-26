<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Purchase extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['day' => 'date:Y-m-d'];
}
