<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Target extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];
}
