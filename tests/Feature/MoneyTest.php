<?php

namespace Tests\Feature;

use App\Models\Entry;
use App\Models\Instalment;
use App\Models\Loan;
use App\Models\Party;
use App\Models\Repair;
use App\Models\Sale;
use App\Services\Acts\Lending;
use App\Support\Tenant;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Every taka is where it belongs. */
class MoneyTest extends TestCase
{
    private function owes(Sale $sale): int
    {
        return (int) Entry::where('party_id', $sale->party_id)->sum('owed');
    }

    public function test_several_ways_to_pay_the_due_the_profit_and_the_drawer(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $this->act($owner, 'money.opening', ['uuid' => self::id(), 'account' => 'cash', 'amount' => 5000000]);
        $phone = $this->model($owner);
        $cover = $this->model($owner, 'cover', ['price' => 30000]);
        // Covers bought at two prices: the average counts.
        foreach ([[10, 10000], [10, 20000]] as [$qty, $cost]) {
            $this->act($owner, 'stock.in', ['uuid' => self::id(), 'lines' => [['product' => $cover, 'cost' => $cost, 'qty' => $qty]], 'payments' => [['account' => 'cash', 'amount' => $qty * $cost]]]);
        }
        $this->assertSame(15000, $this->item($shop, $cover)->avg_cost);
        $a = $this->phone($owner, $phone, 1);
        $this->assertSame(5000000 - 300000 - 2000000, $this->money($shop, 'cash'));

        $bill = self::bill($phone, $a, 2500000, ['party' => ['name' => 'Karim', 'phone' => '01712345678'], 'discount' => 60000, 'payments' => [['account' => 'cash', 'amount' => 1000000], ['account' => 'bkash', 'amount' => 500000], ['account' => 'nagad', 'amount' => 200000]]]);
        $bill['lines'][] = ['uuid' => self::id(), 'product' => $cover, 'qty' => 2, 'price' => 30000];
        $bill['lines'][] = ['uuid' => self::id(), 'product' => $cover, 'qty' => 1, 'price' => 30000, 'gift' => true];
        $this->refused('WHO', $owner, 'sale.make', ['party' => null, 'uuid' => self::id()] + $bill);
        $this->act($owner, 'sale.make', $bill);
        $sale = Tenant::for($shop, fn () => Sale::need($bill['uuid']));
        // 25,000 + 600 - 600; the phone 20,000 and three covers of 150, the gift too.
        $this->assertSame([2500000, 800000, 2500000 - 2000000 - 45000], [$sale->total, $sale->due, $sale->profit]);
        $this->assertSame([2700000 + 1000000, 500000, 200000], [$this->money($shop, 'cash'), $this->money($shop, 'bkash'), $this->money($shop, 'nagad')]);
        $this->assertSame(800000, Tenant::for($shop, fn () => $this->owes($sale)));
        $karim = Tenant::for($shop, fn () => Party::find($sale->party_id)->uuid);
        $this->act($owner, 'money.collect', ['uuid' => $batch = self::id(), 'party' => $karim, 'account' => 'cash', 'amount' => 300000]);
        $this->assertSame(500000, Tenant::for($shop, fn () => $this->owes($sale)));

        // A mistake gets a line against it; nothing is wiped out, not even by hand.
        $lines = Tenant::for($shop, fn () => Entry::count());
        $this->act($owner, 'money.undo', ['batch' => $batch]);
        $this->assertSame([$lines + 1, 800000], Tenant::for($shop, fn () => [Entry::count(), $this->owes($sale)]));
        $this->act($owner, 'money.expense', ['uuid' => self::id(), 'category' => 'rent', 'account' => 'cash', 'amount' => 100000]);
        $close = $this->act($owner, 'closing.save', ['uuid' => self::id(), 'counted' => 3590000]);
        $this->assertSame([3600000, -10000], [$close['expected'], $close['gap']]);
        $this->assertSame(3590000, $this->money($shop, 'cash'));
        foreach (['update entries set money = 1', 'delete from entries'] as $sql) {
            try {
                DB::transaction(fn () => DB::statement($sql));
                $this->fail('The book was changed.');
            } catch (QueryException) {
                $this->assertGreaterThan(5, DB::table('entries')->count());
            }
        }
    }

    public function test_instalments_add_up_to_the_contract(): void
    {
        foreach ([[1000000, 3], [1234567, 7], [100, 1], [999999, 12]] as [$total, $count]) {
            $parts = Lending::split($total, $count);
            $this->assertSame([$total, $count], [array_sum($parts), count($parts)]);
            $this->assertGreaterThanOrEqual($parts[0], end($parts));
        }
        $shop = $this->shop();
        $owner = $this->member($shop);
        $collector = $this->member($shop, 'collector');
        $other = $this->member($shop, 'collector');
        $model = $this->model($owner);
        $a = $this->phone($owner, $model, 5);
        $bill = self::bill($model, $a, 2500000, ['party' => ['name' => 'Karim', 'phone' => '01712345678'], 'payments' => [['account' => 'cash', 'amount' => 500000]],
            'loan' => ['uuid' => $loan = self::id(), 'charge' => 100000, 'count' => 4, 'every' => 'month', 'first_on' => '2027-01-31', 'fee_day' => 1000, 'fee_max' => 5000, 'collector' => $collector->uuid, 'guarantor' => ['name' => 'Rahim', 'phone' => '01512345678']]]);
        $this->act($owner, 'sale.make', $bill);
        [$parts, $row] = Tenant::for($shop, fn () => [Instalment::orderBy('n')->get(), Loan::need($loan)]);
        $this->assertSame([2100000, 2100000], [$row->total, $parts->sum('amount')]);
        $this->assertSame(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'], $parts->map(fn ($i) => $i->due_on->format('Y-m-d'))->all());

        // The collector sees his own list only, and nobody else may collect it.
        $this->assertNotNull($this->by($collector, 'GET', 'feed')->json('feed.tables.loans.0'));
        $this->assertNull($this->by($other, 'GET', 'feed')->json('feed.tables.loans.0'));
        $pay = ['uuid' => self::id(), 'loan' => $loan, 'amount' => 600000, 'account' => 'cash'];
        $this->refused('NOT_ALLOWED', $other, 'loan.pay', $pay);
        // Part of the second one ahead.
        $this->assertSame(1500000, $this->act($collector, 'loan.pay', $pay)['left']);
        $this->assertSame([525000, 75000, 0, 0], Tenant::for($shop, fn () => Instalment::orderBy('n')->pluck('paid')->all()));
        // A fee for being late stops at its limit.
        $this->on('2027-03-20 12:00:00');
        $this->refused('FEE', $owner, 'loan.pay', ['uuid' => self::id(), 'loan' => $loan, 'amount' => 0, 'fee' => 5001, 'account' => 'cash']);
        $this->act($owner, 'loan.pay', ['uuid' => self::id(), 'loan' => $loan, 'amount' => 1500000, 'fee' => 5000, 'account' => 'bkash']);
        $this->assertSame(['closed', 0], Tenant::for($shop, fn () => [Loan::need($loan)->state, (int) Entry::where('party_id', $row->party_id)->sum('owed')]));
    }

    public function test_a_repair_takes_parts_from_the_stock_and_forgets_the_lock(): void
    {
        $shop = $this->shop();
        $owner = $this->member($shop);
        $bench = $this->member($shop, 'technician');
        $part = $this->model($owner, 'part', ['price' => 80000]);
        $this->act($owner, 'stock.in', ['uuid' => self::id(), 'opening' => true, 'lines' => [['product' => $part, 'cost' => 50000, 'qty' => 5]]]);
        $this->act($bench, 'repair.open', ['uuid' => $job = self::id(), 'no' => 'J-1', 'token' => $token = str_repeat('c', 32), 'party' => ['name' => 'Karim', 'phone' => '01712345678'], 'device' => 'Demo X', 'problem' => 'Broken display', 'unlock' => '2580', 'service' => 30000, 'technician' => $bench->uuid, 'payments' => [['account' => 'cash', 'amount' => 20000]]]);
        $this->assertStringNotContainsString('2580', json_encode(DB::table('repairs')->value('unlock')));
        $this->assertStringNotContainsString('2580', json_encode($this->by($owner, 'GET', 'feed')->json('feed.tables.repairs')));
        $this->by($bench, 'GET', "secret/repair/$job?why=Testing the display")->assertOk()->assertJsonPath('value.unlock', '2580');
        $this->assertSame(1, DB::table('file_views')->count());

        $this->act($bench, 'repair.move', ['repair' => $job, 'ask' => 110000]);
        $this->assertStringNotContainsString('01712345678', $this->getJson("/api/public/r/$token")->assertOk()->getContent());
        $this->postJson("/api/public/r/$token", ['yes' => true], ['X-Gadget' => '1'])->assertOk();
        $this->assertSame('yes', Tenant::for($shop, fn () => Repair::need($job)->agreed));
        $this->act($bench, 'repair.part', ['uuid' => self::id(), 'repair' => $job, 'product' => $part, 'qty' => 1, 'price' => 80000]);
        $this->act($bench, 'repair.move', ['repair' => $job, 'state' => 'ready']);
        $this->act($bench, 'repair.deliver', ['repair' => $job, 'warranty_days' => 30, 'payments' => [['account' => 'cash', 'amount' => 90000]]]);
        Tenant::for($shop, function () use ($job): void {
            $r = Repair::need($job);
            $this->assertSame(['delivered', null, 50000], [$r->state, $r->unlock, $r->parts_cost]);
            $this->assertSame(4, (int) DB::table('stocks')->value('qty'));
            $this->assertSame(0, (int) Entry::where('party_id', $r->party_id)->sum('owed'));
        });
    }
}
