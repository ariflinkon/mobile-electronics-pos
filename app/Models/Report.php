<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A phone that a shop reported as stolen, with the number of the GD. It belongs to all shops once GeckoX approved it, so it has no scope. */
class Report extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['gd_on' => 'date:Y-m-d', 'decided_at' => 'datetime'];
}
