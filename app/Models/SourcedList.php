<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Service centres of the brands with their source. They belong to the product, not to a shop. */
class SourcedList extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['rows' => 'array', 'starts_on' => 'date:Y-m-d', 'approved_at' => 'datetime', 'withdrawn_at' => 'datetime'];
}
