<?php

namespace App\Console\Commands;

use App\Models\Shop;
use App\Services\Drive;
use App\Support\Tenant;
use Illuminate\Console\Command;

/** Every quarter of an hour at night, a few shops at a time, so that shared hosting does not stop it halfway. */
class Drives extends Command
{
    protected $signature = 'gadget:drives {--most=5}';

    protected $description = 'Puts the sealed backup of shops into the Google Drive of their owners';

    public function handle(Drive $drive): int
    {
        if (! Drive::ready()) {
            return self::SUCCESS;
        }
        $left = (int) $this->option('most');
        foreach (Shop::whereNotNull('drive')->cursor() as $shop) {
            $tried = max($shop->drive['last'] ?? '', $shop->drive['problem'] ?? '');
            if ($left > 0 && $tried < now()->subHours(20)->toIso8601String()) {
                Tenant::for($shop, fn () => $drive->save($shop));
                $left--;
            }
        }

        return self::SUCCESS;
    }
}
