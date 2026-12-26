<?php

namespace Tests;

use App\Models\Member;
use App\Models\Product;
use App\Models\Shop;
use App\Models\Unit;
use App\Services\Book;
use App\Services\Doors;
use App\Services\Setup;
use App\Support\Imei;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected const NOW = '2026-12-24 12:00:00';

    /** @var array<int, string> */
    private array $keys = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse(self::NOW));
        Cache::flush();
        Http::preventStrayRequests();
        Storage::fake('local');
        Storage::fake('public');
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

    /** @param array<string, mixed> $rights @param array<string, mixed> $settings */
    protected function shop(int $hubUser = 1, array $rights = [], array $settings = []): Shop
    {
        return app(Setup::class)->open("Shop $hubUser", ['id' => $hubUser, 'name' => "Owner $hubUser", 'phone' => null], ['settings' => $settings, 'access_checked_at' => now(),
            'access' => ['license' => 'LIC-1', 'plan' => 'both', 'status' => 'active', 'ends_at' => now()->addYear()->timestamp, 'entitlements' => $rights + ['platforms' => ['web', 'android', 'ios'], 'max_branches' => 3, 'max_users' => 15, 'max_devices' => 15, 'storage_gb' => 10]]]);
    }

    protected function member(Shop $shop, string $role = 'owner'): Member
    {
        return Tenant::for($shop, fn () => $role === 'owner' ? Member::where('role', 'owner')->first() : Member::create(['branch_id' => Tenant::branch()->id, 'name' => ucfirst($role), 'role' => $role, 'pin' => Hash::make('1234')]));
    }

    /** A call to the API as this person. @param array<string, mixed> $data */
    protected function by(Member $member, string $method, string $path, array $data = []): TestResponse
    {
        $this->keys[$member->id] ??= Tenant::for(Shop::find($member->shop_id), fn () => app(Doors::class)->open($member, Request::create('/')))[1];
        $answer = $this->withHeaders(['X-Gadget' => '1', 'Accept' => 'application/json', 'Authorization' => 'Bearer '.$this->keys[$member->id]])->json($method, "/api/$path", $data);
        $this->flushHeaders();
        Tenant::use(null);

        return $answer;
    }

    /** Sends one act and gives its answer. @param array<string, mixed> $data @param array<string, mixed> $more @return array<string, mixed> */
    protected function send(Member $by, string $type, array $data, array $more = []): array
    {
        return $this->by($by, 'POST', 'acts', ['acts' => [$more + ['uuid' => self::id(), 'type' => $type, 'data' => $data, 'at' => now()->toIso8601String()]]])->assertOk()->json('results.0');
    }

    /** One act that has to work. @param array<string, mixed> $data @return array<string, mixed> */
    protected function act(Member $by, string $type, array $data): array
    {
        $r = $this->send($by, $type, $data);
        $this->assertTrue($r['ok'], $type.': '.json_encode($r['error'] ?? null, JSON_UNESCAPED_UNICODE));

        return $r['result'] ?? [];
    }

    /** One act that has to be refused for this reason. @param array<string, mixed> $data */
    protected function refused(string $code, Member $by, string $type, array $data): void
    {
        $r = $this->send($by, $type, $data);
        $this->assertSame([false, $code], [$r['ok'], $r['error']['code'] ?? null], json_encode($r, JSON_UNESCAPED_UNICODE));
    }

    protected static function id(): string
    {
        return (string) Str::uuid();
    }

    /** A right IMEI, another for every number. */
    protected static function imei(int $n): string
    {
        $base = '35693803'.str_pad((string) $n, 6, '0', STR_PAD_LEFT);
        foreach (range(0, 9) as $last) {
            if (Imei::valid($base.$last)) {
                return $base.$last;
            }
        }
        throw new \LogicException;
    }

    /** @param array<string, mixed> $more */
    protected function model(Member $by, string $category = 'phone', array $more = []): string
    {
        $this->act($by, 'product.save', $more + ['uuid' => $id = self::id(), 'category' => $category, 'track' => in_array($category, ['charger', 'cover', 'glass', 'part'], true) ? 'count' : 'serial', 'brand' => 'Demo', 'model' => ucfirst($category).' '.Str::random(4), 'price' => 2500000]);

        return $id;
    }

    /** One phone in the stock, paid in cash. */
    protected function phone(Member $by, string $product, int $n, int $cost = 2000000): string
    {
        $this->act($by, 'stock.in', ['uuid' => self::id(), 'lines' => [['product' => $product, 'cost' => $cost, 'units' => [['uuid' => $id = self::id(), 'imei1' => self::imei($n)]]]], 'payments' => [['account' => 'cash', 'amount' => $cost]]]);

        return $id;
    }

    /** @param array<string, mixed> $more @return array<string, mixed> what the app sends for one phone */
    protected static function bill(string $product, string $unit, int $price = 2500000, array $more = []): array
    {
        return $more + ['uuid' => self::id(), 'no' => 'A-'.random_int(1000, 999999), 'lines' => [['uuid' => self::id(), 'product' => $product, 'unit' => $unit, 'qty' => 1, 'price' => $price]], 'payments' => [['account' => 'cash', 'amount' => $price]]];
    }

    protected function unit(Shop $shop, string $uuid): Unit
    {
        return Tenant::for($shop, fn () => Unit::need($uuid));
    }

    protected function item(Shop $shop, string $uuid): Product
    {
        return Tenant::for($shop, fn () => Product::need($uuid));
    }

    protected function money(Shop $shop, string $account): int
    {
        return Tenant::for($shop, fn () => Book::balance($account));
    }
}
