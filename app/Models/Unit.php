<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Unit extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['condition' => 'array', 'dereg' => 'array', 'neir_on' => 'date:Y-m-d', 'missing_at' => 'datetime', 'came_on' => 'date:Y-m-d'];

    /** What this very piece has cost, with repairs and parts. */
    public function realCost(): int
    {
        return $this->cost + $this->extra_cost;
    }

    /** @return list<string> */
    public function numbers(): array
    {
        return array_values(array_filter([$this->imei1, $this->imei2, $this->serial]));
    }
}
