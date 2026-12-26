<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Product extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['warranties' => 'array', 'fits' => 'array', 'is_public' => 'boolean', 'is_active' => 'boolean'];

    public function title(): string
    {
        return trim(implode(' ', array_filter([$this->brand, $this->model, $this->ram || $this->rom ? trim("$this->ram/$this->rom", '/') : null, $this->color])));
    }
}
