<?php

namespace Tests;

use App\Models\Shop;
use App\Models\Driver;
use App\Models\Member;
use App\Models\Party;
use App\Models\Vehicle;
use App\Services\Book;
use App\Services\Doors;
use App\Services\Setup;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected const NOW = '2026-12-24 12:00:00';

    protected const TODAY = '2026-12-24';

    /** @var array<int, string> */
    private array $keys = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse(self::NOW));
        Cache::flush();
        Http::preventStrayRequests();
    }

    protected function tearDown(): void
    {
        Tenant::use(null);
        parent::tearDown();
    }

    /** Another moment: everybody signs in again and the package was just looked up. */
    protected function on(string $time): void
    {
        Carbon::setTestNow($time);
        $this->keys = [];
        Shop::query()->update(['access_checked_at' => now()]);
    }

    /** @param array<string, mixed> $rights */
    protected function shop(int $hubUser = 1, array $rights = []): Shop
    {
        return app(Setup::class)->open("Shop $hubUser", ['cng', 'truck', 'car'], ['id' => $hubUser, 'name' => "Owner $hubUser", 'phone' => null], [
            'access' => ['license' => 'LIC-1', 'plan' => 'pro', 'status' => 'active', 'ends_at' => now()->addYear()->timestamp, 'entitlements' => $rights + ['max_vehicles' => 20, 'max_users' => 10, 'max_branches' => 3, 'driver_app' => true, 'gps' => true, 'storage_gb' => 5]], 'access_checked_at' => now()]);
    }

    protected function member(Shop $shop, string $role = 'owner'): Member
    {
        return Tenant::for($shop, fn () => $role === 'owner' ? Member::where('role', 'owner')->first() : Member::create(['branch_id' => Tenant::branch()->id, 'name' => ucfirst($role), 'role' => $role, 'pin' => Hash::make('1234')]));
    }

    /** @param array<string, mixed> $more */
    protected function driver(Shop $shop, array $more = []): Driver
    {
        return Tenant::for($shop, fn () => Driver::create($more + ['branch_id' => Tenant::branch()->id, 'name' => 'Rahim', 'kind' => 'driver']));
    }

    /** @param array<string, mixed> $more */
    protected function vehicle(Shop $shop, array $more = []): Vehicle
    {
        return Tenant::for($shop, fn () => Vehicle::create($more + ['branch_id' => Tenant::branch()->id, 'kind' => 'cng', 'plate' => 'Dhaka '.Str::random(5), 'rate_full' => 50000]));
    }

    protected function party(Shop $shop, string $kind = 'party'): Party
    {
        return Tenant::for($shop, fn () => Party::create(['kind' => $kind, 'name' => 'Karim Traders', 'phone' => '01712345678']));
    }

    /** What somebody owes, from the book. */
    protected function due(Shop $shop, string $to, int $id): int
    {
        return Tenant::for($shop, fn () => Book::due($to, $id));
    }

    /** A call to the API as this person. @param array<string, mixed> $data */
    protected function by(Member $member, string $method, string $path, array $data = []): TestResponse
    {
        $this->keys[$member->id] ??= Tenant::for(Shop::find($member->shop_id), fn () => app(Doors::class)->open($member, Request::create('/')))[1];
        $answer = $this->withHeaders(['X-Gadget' => '1', 'Authorization' => 'Bearer '.$this->keys[$member->id]])->json($method, "/api/$path", $data);
        $this->flushHeaders();
        Tenant::use(null);

        return $answer;
    }

    /** @param array<string, mixed> $data */
    protected function act(Member $by, string $kind, array $data): TestResponse
    {
        return $this->by($by, 'POST', 'entries', $data + ['kind' => $kind, 'uuid' => (string) Str::uuid(), 'account' => 'cash']);
    }
}
