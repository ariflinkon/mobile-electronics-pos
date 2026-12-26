<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Repair extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['received' => 'array', 'unlock' => 'encrypted', 'agreed_at' => 'datetime', 'due_on' => 'date:Y-m-d', 'log' => 'array', 'moved_at' => 'datetime'];

    public function total(): int
    {
        return max(0, $this->service + $this->parts_price - $this->discount);
    }
}
