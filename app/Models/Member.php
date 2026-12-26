<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use App\Models\Concerns\Synced;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A person who works in the shop. The owner comes with the account of geckox.net, everybody else with a PIN on a known device. */
class Member extends Model
{
    use BelongsToShop, Synced;

    public const ROLES = ['owner', 'manager', 'seller', 'technician', 'collector'];

    /** What the owner can allow or take away, and who has it from the start. */
    public const RIGHTS = [
        'cost' => ['owner'],                                            // buying prices and profit
        'below_min' => ['owner'],                                       // selling under the lowest price without the PIN of the owner
        'stock' => ['owner', 'manager'],                                // taking goods in, prices, corrections
        'money' => ['owner', 'manager'],                                // costs, dealers, closing of the day
        'returns' => ['owner', 'manager'],
        'reports' => ['owner', 'manager'],
    ];

    protected $guarded = ['id', 'shop_id'];

    protected $hidden = ['pin'];

    protected $casts = ['is_active' => 'boolean', 'pin_locked_until' => 'datetime', 'rights' => 'array', 'pay' => 'array', 'prefs' => 'array'];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function hasRole(string ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    public function can(string $right): bool
    {
        return $this->role === 'owner' || ($this->rights[$right] ?? in_array($this->role, self::RIGHTS[$right], true));
    }
}
