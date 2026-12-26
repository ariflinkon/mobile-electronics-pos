<?php

namespace App\Models;

use App\Support\Defaults;
use Illuminate\Database\Eloquent\Model;

/** A tenant: one shop owner with all branches and all data. */
class Shop extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['settings' => 'array', 'access' => 'array', 'access_checked_at' => 'datetime', 'active_at' => 'datetime', 'backup_at' => 'datetime', 'drive' => 'encrypted:array'];

    /** A setting of this shop, or the one every shop starts with. */
    public function setting(string $key): mixed
    {
        return $this->settings[$key] ?? Defaults::SETTINGS[$key] ?? null;
    }

    /** New entries are possible while the package runs, and in the days after it. Everything stays readable later. */
    public function isRunning(): bool
    {
        return $this->suspended_reason === null && in_array($this->access['status'] ?? null, ['active', 'grace'], true);
    }

    /** What the package allows. null: no limit; a key the package does not have: 0 or no. */
    public function allows(string $key): mixed
    {
        $all = $this->access['entitlements'] ?? null;

        return is_array($all) ? ($all[$key] ?? (array_key_exists($key, $all) ? null : 0)) : null;
    }

    /** Whether the package runs here: 'web' in a browser, 'android' in the phone app. */
    public function runsOn(string $platform): bool
    {
        $all = $this->access['entitlements']['platforms'] ?? null;

        return ! is_array($all) || in_array($platform, $all, true);
    }

    public function logoUrl(): ?string
    {
        return $this->logo ? url('media/'.$this->uuid.'/'.basename($this->logo)) : null;
    }
}
