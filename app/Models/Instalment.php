<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;

class Instalment extends Model
{
    use BelongsToShop, Synced;

    protected $guarded = ['id', 'shop_id'];

    protected $casts = ['due_on' => 'date:Y-m-d', 'paid_on' => 'date:Y-m-d'];

    /** What the delay has cost up to a day and is not paid yet. The loan says how much a day and how much at most. */
    public function fee(Loan $loan, ?string $day = null): int
    {
        $until = $this->paid >= $this->amount ? $this->paid_on?->format('Y-m-d') : ($day ?? today()->format('Y-m-d'));
        $late = max(0, (int) $this->due_on->diffInDays($until, false));

        return max(0, min($late * $loan->fee_day, $loan->fee_max) - $this->fee_paid - $this->fee_waived);
    }
}
