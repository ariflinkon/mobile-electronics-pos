<?php

namespace App\Models;

use App\Models\Concerns\AppendOnly;
use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Who looked at an identity card, a face, a signature or the lock of a phone, and why. */
class FileView extends Model
{
    use AppendOnly, BelongsToShop;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'shop_id'];

    public function member(): BelongsTo
    {
        return $this->belongsTo(Member::class);
    }
}
