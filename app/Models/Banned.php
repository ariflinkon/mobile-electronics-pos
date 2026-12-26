<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Banned extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $table = 'blacklist';

    protected $casts = ['is_active' => 'boolean'];
}
