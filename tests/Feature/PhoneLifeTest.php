<?php

namespace Tests\Feature;

use App\Models\Entry;
use App\Models\Sale;
use App\Models\Unit;
use App\Models\Warranty;
use App\Support\Tenant;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** One phone from the dealer to the customer and back. */
class PhoneLifeTest extends TestCase
{
    public function test_a_phone_from_stock_to_replacement(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $model = $this->model($owner, 'phone', ['warranties' => [['kind' => 'replacement', 'days' => 7], ['kind' => 'brand', 'months' => 12]]]);
        $this->act($owner, 'party.save', ['uuid' => $dealer = self::id(), 'kind' => 'dealer', 'name' => 'Demo Distribution', 'phone' => '01711000001']);
        $this->act($owner, 'stock.in', ['uuid' => self::id(), 'dealer' => $dealer, 'lines' => [['product' => $model, 'cost' => 2000000, 'units' => [['uuid' => $a = self::id(), 'imei1' => self::imei(1), 'imei2' => self::imei(2)], ['uuid' => $b = self::id(), 'imei1' => self::imei(3)]]]], 'payments' => [['account' => 'bank', 'amount' => 1000000]]]);
        $this->act($owner, 'unit.neir', ['unit' => $a, 'status' => 'valid', 'on' => '2026-12-24']);
        $this->assertSame('valid', $this->unit($shop, $a)->neir);

        $bill = self::bill($model, $a, 2500000, ['token' => $token = str_repeat('a', 32), 'party' => ['name' => 'Karim', 'phone' => '01712345678'], 'neir_agreed' => true]);
        $this->act($owner, 'sale.make', $bill);
        $this->assertSame('sold', $this->unit($shop, $a)->status);
        [$sale, $cards] = Tenant::for($shop, fn () => [Sale::need($bill['uuid']), Warranty::orderBy('ends_on')->get()]);
        $this->assertSame([500000, true], [$sale->profit, $sale->neir_agreed]);
        $this->assertSame(['2026-12-31', '2027-12-24'], $cards->map(fn ($w) => $w->ends_on->format('Y-m-d'))->all());

        // The card of the customer: days that are left, but neither the phone number nor the whole IMEI.
        $card = $this->getJson("/api/public/w/$token")->assertOk();
        $this->assertStringNotContainsString(self::imei(1), $card->getContent());
        $this->assertStringNotContainsString('01712345678', $card->getContent());
        $this->assertCount(2, $card->json('items.0.warranties'));
        $this->getJson('/api/public/w/'.str_repeat('b', 32))->assertNotFound();

        $this->refused('SOLD', $owner, 'sale.make', self::bill($model, $a));
        $this->refused('SOLD_BEFORE', $owner, 'stock.in', ['uuid' => self::id(), 'opening' => true, 'lines' => [['product' => $model, 'cost' => 1, 'units' => [['uuid' => self::id(), 'imei1' => self::imei(2)]]]]]);

        $this->act($owner, 'claim.open', ['uuid' => $claim = self::id(), 'no' => 'C-1', 'unit' => $a, 'problem' => 'No sound', 'received' => ['box']]);
        $this->refused('STATE', $owner, 'claim.open', ['uuid' => self::id(), 'no' => 'C-2', 'unit' => $a, 'problem' => 'Again']);
        $this->act($owner, 'claim.move', ['claim' => $claim, 'state' => 'sent', 'dealer' => $dealer]);
        $this->act($owner, 'claim.move', ['claim' => $claim, 'state' => 'ready']);
        $this->act($owner, 'claim.finish', ['claim' => $claim, 'result' => 'replaced', 'unit' => $b, 'dealer_owes' => 2000000]);
        [$old, $new] = [$this->unit($shop, $a), $this->unit($shop, $b)];
        $this->assertSame(['returned', 'sold', $old->id], [$old->status, $new->status, $new->previous_id]);
        // What was left of the warranty belongs to the new phone, and the memo names it.
        Tenant::for($shop, function () use ($new, $bill): void {
            $this->assertSame([$new->id, $new->id], Warranty::pluck('unit_id')->all());
            $this->assertSame(500000, Sale::need($bill['uuid'])->profit);
        });
        $history = $this->by($owner, 'GET', "unit/$b")->assertOk()->json('tables.unit_events');
        $this->assertGreaterThanOrEqual(5, count($history));
        $this->assertStringContainsString(substr(self::imei(3), -4), $this->getJson("/api/public/w/$token")->json('items.0.number'));
    }

    public function test_wrong_and_double_numbers_are_stopped_and_a_phone_can_come_back(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $model = $this->model($owner);
        $in = fn (array $units, array $more = []) => ['uuid' => self::id(), 'opening' => true, 'lines' => [['product' => $model, 'cost' => 1500000, 'units' => $units] + $more]];
        $this->refused('IMEI', $owner, 'stock.in', $in([['uuid' => self::id(), 'imei1' => '356938035643800']]));
        $a = $this->phone($owner, $model, 10);
        $this->refused('DUPLICATE', $owner, 'stock.in', $in([['uuid' => self::id(), 'imei1' => self::imei(10)]]));
        $this->refused('SAME_NUMBER', $owner, 'stock.in', $in([['uuid' => self::id(), 'imei1' => self::imei(11), 'imei2' => self::imei(11)]]));
        // Nothing of a refused act stays.
        $this->assertSame(1, Tenant::for($shop, fn () => Unit::count()));

        $this->act($owner, 'sale.make', $bill = self::bill($model, $a));
        $line = $bill['lines'][0]['uuid'];
        $this->refused('IMEI_MISMATCH', $owner, 'sale.return', ['sale' => $bill['uuid'], 'lines' => [['item' => $line, 'qty' => 1, 'number' => self::imei(12)]], 'reason' => 'x', 'refund' => [['account' => 'cash', 'amount' => 2500000]]]);
        $this->act($owner, 'sale.return', ['sale' => $bill['uuid'], 'lines' => [['item' => $line, 'qty' => 1, 'number' => self::imei(10), 'resale' => true]], 'reason' => 'Changed mind', 'refund' => [['account' => 'cash', 'amount' => 2500000]]]);
        $all = Tenant::for($shop, fn () => Unit::orderBy('id')->get());
        $this->assertSame(['returned', 'in_stock'], $all->pluck('status')->all());
        $this->assertSame($all[0]->id, $all[1]->previous_id);
        $this->assertSame([0, 'returned'], Tenant::for($shop, fn () => [Sale::need($bill['uuid'])->profit, Sale::need($bill['uuid'])->state]));

        // One number stands for one piece only: the database itself sees to it.
        $this->expectException(UniqueConstraintViolationException::class);
        DB::table('imeis')->insert(['shop_id' => $shop->id, 'number' => self::imei(10), 'unit_id' => $all[0]->id]);
    }

    public function test_a_used_phone_with_its_deed_and_an_exchange(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $model = $this->model($owner);
        $buy = fn (int $n, array $more = []) => $more + ['uuid' => self::id(), 'unit' => self::id(), 'product' => $model, 'imei1' => self::imei($n), 'name' => 'Salam', 'phone' => '01812345678', 'nid_no' => '1990123456789', 'price' => 900000, 'checks' => ['box' => true], 'agreed' => true, 'grade' => 'B', 'payments' => [['account' => 'cash', 'amount' => 900000]]];
        $this->refused('INVALID', $owner, 'used.buy', $buy(20, ['agreed' => false]));
        $deed = $buy(20);
        $this->act($owner, 'used.buy', $deed);
        $phone = $this->unit($shop, $deed['unit']);
        $this->assertSame(['used', 'in_stock', 900000], [$phone->tag, $phone->status, $phone->cost]);
        $this->assertStringNotContainsString('1990123456789', json_encode(DB::table('deeds')->get()));
        $this->assertStringNotContainsString('1990123456789', $this->by($owner, 'GET', 'feed')->getContent());

        // The repair before the sale belongs to its price.
        $this->act($owner, 'unit.cost', ['unit' => $deed['unit'], 'text' => 'New display', 'amount' => 100000, 'account' => 'cash']);
        $bill = self::bill($model, $deed['unit'], 1300000);
        $this->act($owner, 'sale.make', $bill);
        $this->assertSame(300000, Tenant::for($shop, fn () => Sale::need($bill['uuid'])->profit));
        // The same phone is bought back from the customer: a new entry with the old history.
        $again = $buy(20, ['price' => 1000000, 'payments' => [['account' => 'cash', 'amount' => 1000000]]]);
        $this->act($owner, 'used.buy', $again);
        $this->assertSame($phone->id, $this->unit($shop, $again['unit'])->previous_id);

        // An old phone as part of the price.
        $new = $this->phone($owner, $model, 21);
        $cash = $this->money($shop, 'cash');
        $bill = self::bill($model, $new, 2500000, ['party' => ['name' => 'Jamal', 'phone' => '01912345678'], 'exchange' => ['uuid' => self::id(), 'unit' => $old = self::id(), 'product' => $model, 'imei1' => self::imei(22), 'price' => 800000, 'checks' => ['box' => false], 'agreed' => true], 'payments' => [['account' => 'cash', 'amount' => 1700000]]]);
        $this->act($owner, 'sale.make', $bill);
        $this->assertSame(['in_stock', 800000], [$this->unit($shop, $old)->status, $this->unit($shop, $old)->cost]);
        $this->assertSame($cash + 1700000, $this->money($shop, 'cash'));
        Tenant::for($shop, function () use ($bill): void {
            $sale = Sale::need($bill['uuid']);
            $this->assertSame([1700000, 0, 500000], [$sale->total, $sale->due, $sale->profit]);
            $this->assertSame(0, (int) Entry::where('party_id', $sale->party_id)->sum('owed'));
        });

        $this->act($owner, 'blacklist.add', ['uuid' => self::id(), 'number' => self::imei(30), 'reason' => 'Stolen']);
        $this->refused('BLACKLISTED', $owner, 'used.buy', $buy(30));
    }

    public function test_the_owner_can_forbid_sales_without_neir_and_under_the_lowest_price(): void
    {
        $shop = $this->shop(1, [], ['neir_block' => true]);
        $owner = $this->member($shop);
        $seller = $this->member($shop, 'seller');
        $model = $this->model($owner, 'phone', ['min_price' => 2400000]);
        $a = $this->phone($owner, $model, 40);
        $this->refused('NEIR', $owner, 'sale.make', self::bill($model, $a));
        $this->act($owner, 'unit.neir', ['unit' => $a, 'status' => 'valid']);
        $this->refused('BELOW_MIN', $seller, 'sale.make', self::bill($model, $a, 2300000));
        $this->act($owner, 'member.save', ['uuid' => $owner->uuid, 'name' => 'Owner', 'role' => 'owner', 'pin' => '4321']);
        $this->refused('BELOW_MIN', $seller, 'sale.make', self::bill($model, $a, 2300000, ['pin' => '1111']));
        $this->act($seller, 'sale.make', self::bill($model, $a, 2300000, ['pin' => '4321']));
    }
}
