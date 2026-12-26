<?php

namespace Tests\Feature;

use App\Models\Conflict;
use App\Models\Sale;
use App\Support\Tenant;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Several phones without internet, and what nobody else may see. */
class SyncTest extends TestCase
{
    public function test_an_offline_sale_arrives_once_and_a_double_one_waits_for_the_owner(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $seller = $this->member($shop, 'seller');
        $model = $this->model($owner);
        [$a, $b] = [$this->phone($owner, $model, 1), $this->phone($owner, $model, 2)];
        // The first browser of the owner becomes a device, and its memos get a letter of their own.
        $this->by($owner, 'POST', 'session/device', ['name' => 'Counter'])->assertOk();
        $this->by($owner, 'GET', 'feed')->assertOk()->assertJsonPath('boot.device.prefix', 'A');
        $mark = $this->by($owner, 'GET', 'feed')->assertOk()->json('feed');

        $act = ['uuid' => self::id(), 'type' => 'sale.make', 'data' => self::bill($model, $a), 'at' => '2026-12-23T10:00:00+06:00', 'offline' => true];
        foreach ([1, 2, 3] as $n) {
            $this->assertTrue($this->by($owner, 'POST', 'acts', ['acts' => [$act]])->assertOk()->json('results.0.ok'));
        }
        $this->assertSame([1, '2026-12-23'], Tenant::for($shop, fn () => [Sale::count(), Sale::first()->at->format('Y-m-d')]));
        // The other phone gets only what is new.
        $news = $this->by($owner, 'GET', "feed?since=$mark[rev]&stamp=$mark[stamp]")->json('feed');
        $this->assertFalse($news['fresh']);
        $this->assertSame([1, 1], [count($news['tables']['sales']), count($news['tables']['units'])]);

        // The second phone sold the same piece meanwhile.
        $double = self::bill($model, $a);
        $r = $this->send($seller, 'sale.make', $double, ['offline' => true]);
        $this->assertTrue($r['ok']);
        $this->assertSame([1, 'SOLD'], Tenant::for($shop, fn () => [Sale::count(), Conflict::sole()->reason]));
        $this->assertCount(1, $this->by($owner, 'GET', 'feed')->json('feed.tables.conflicts'));
        // It was the other one in truth.
        $this->act($owner, 'conflict.fix', ['conflict' => $r['result']['conflict'], 'how' => 'again', 'from' => $a, 'to' => $b]);
        $this->assertSame([2, 'fixed', $seller->id], Tenant::for($shop, fn () => [Sale::count(), Conflict::sole()->state, Sale::need($double['uuid'])->member_id]));
        $this->assertSame('sold', $this->unit($shop, $b)->status);
    }

    public function test_a_shop_never_sees_another_and_staff_never_the_cost(): void
    {
        [$one, $two] = [$this->shop(1), $this->shop(2)];
        [$owner, $stranger] = [$this->member($one), $this->member($two)];
        $seller = $this->member($one, 'seller');
        $model = $this->model($owner);
        $a = $this->phone($owner, $model, 1, 1987654);
        $this->act($owner, 'sale.make', $bill = self::bill($model, $this->phone($owner, $model, 2, 1987654)));

        $feed = $this->by($stranger, 'GET', 'feed')->assertOk();
        $this->assertStringNotContainsString(self::imei(1), $feed->getContent());
        $this->assertArrayNotHasKey('units', $feed->json('feed.tables'));
        foreach (["unit/$a", "sale/$bill[uuid]"] as $path) {
            $this->by($stranger, 'GET', $path)->assertNotFound();
        }
        $this->refused('NOT_FOUND', $stranger, 'sale.make', self::bill($model, $a));
        // The same IMEI may stand in the stock of another shop.
        $this->phone($stranger, $this->model($stranger), 1);

        $this->assertStringContainsString('1987654', $this->by($owner, 'GET', 'feed')->getContent());
        foreach (['feed', "unit/$a", "sale/$bill[uuid]", 'find?q='.self::imei(1)] as $path) {
            $text = $this->by($seller, 'GET', $path)->assertOk()->getContent();
            $this->assertStringNotContainsString('1987654', $text, $path);
            $this->assertStringNotContainsString((string) (2500000 - 1987654), $text, $path);
            $this->assertStringNotContainsString('"avg_cost"', $text, $path);
        }
        $this->by($seller, 'GET', 'report/profit?from=2026-12-01&to=2026-12-31')->assertForbidden();
        $this->by($seller, 'GET', 'devices')->assertForbidden();
        $this->refused('NOT_ALLOWED', $seller, 'member.save', ['uuid' => $seller->uuid, 'name' => 'Me', 'role' => 'owner']);
        $this->getJson('/api/feed')->assertUnauthorized();
    }

    public function test_an_identity_card_is_locked_away_stamped_and_logged(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $seller = $this->member($shop, 'seller');
        $model = $this->model($owner);
        $this->act($owner, 'used.buy', ['uuid' => $deed = self::id(), 'unit' => self::id(), 'product' => $model, 'imei1' => self::imei(3), 'name' => 'Salam', 'phone' => '01812345678', 'price' => 900000, 'checks' => ['box' => true], 'agreed' => true, 'payments' => [['account' => 'cash', 'amount' => 900000]]]);
        $this->by($owner, 'POST', 'files', ['uuid' => $file = self::id(), 'subject' => 'deed', 'of' => $deed, 'kind' => 'nid_front', 'picture' => UploadedFile::fake()->image('nid.jpg', 600, 400)])->assertOk();
        $kept = Storage::disk('local')->allFiles();
        $this->assertCount(1, $kept);
        $this->assertFalse(@imagecreatefromstring(Storage::disk('local')->get($kept[0])));
        $this->assertSame([], Storage::disk('public')->allFiles());

        $this->getJson("/api/files/$file?why=look")->assertUnauthorized();
        $this->by($seller, 'GET', "files/$file?why=I want to see")->assertForbidden();
        $this->by($this->member($this->shop(2)), 'GET', "files/$file?why=I want to see")->assertNotFound();
        $this->by($owner, 'GET', "files/$file")->assertUnprocessable();
        $this->by($owner, 'GET', "files/$file?why=Police asked")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->assertSame([['nid_front', 'Police asked', $owner->id]], DB::table('file_views')->get()->map(fn ($v) => [$v->what, $v->why, $v->member_id])->all());
    }

    public function test_the_price_list_shows_neither_cost_nor_numbers(): void
    {
        $shop = $this->shop(1, [], ['catalog' => ['on' => true, 'prices' => true, 'text' => null]]);
        $owner = $this->member($shop);
        $model = $this->model($owner, 'phone', ['is_public' => true]);
        $this->phone($owner, $model, 1, 1987654);
        $list = $this->getJson("/api/public/c/$shop->slug")->assertOk();
        $this->assertSame(2500000, $list->json('items.0.price'));
        $this->assertStringNotContainsString('1987654', $list->getContent());
        $this->assertStringNotContainsString(self::imei(1), $list->getContent());
        $this->getJson('/api/public/c/'.$this->shop(2)->slug)->assertNotFound();
    }

    public function test_transfer_count_import_and_every_report(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $model = $this->model($owner);
        [$a, $b] = [$this->phone($owner, $model, 1), $this->phone($owner, $model, 2)];
        $this->act($owner, 'branch.save', ['uuid' => $branch = self::id(), 'name' => 'Second']);
        $this->act($owner, 'transfer.send', ['uuid' => $transfer = self::id(), 'to' => $branch, 'units' => [$a]]);
        $this->refused('TRANSFER', $owner, 'sale.make', self::bill($model, $a));
        $this->withHeaders(['X-Branch' => $branch]);
        $this->act($owner, 'transfer.receive', ['transfer' => $transfer]);
        $this->assertSame('in_stock', $this->unit($shop, $a)->status);

        // Nobody scanned the second one.
        $this->act($owner, 'count.save', ['uuid' => self::id(), 'numbers' => []]);
        $this->assertNotNull($this->unit($shop, $b)->missing_at);
        $r = $this->act($owner, 'import.rows', ['kind' => 'customers', 'rows' => [['name' => 'Good', 'phone' => '01712345678', 'due' => '500'], ['name' => 'Bad', 'phone' => '123']]]);
        $this->assertSame(1, count($r['bad'] ?? $r['errors'] ?? []), json_encode($r));

        $names = array_column($this->by($owner, 'GET', 'feed')->json('boot.reports'), 0);
        $this->assertGreaterThan(8, count($names));
        foreach ($names as $name) {
            $this->by($owner, 'GET', "report/$name?from=2026-12-01&to=2026-12-31")->assertOk();
        }
    }
}
