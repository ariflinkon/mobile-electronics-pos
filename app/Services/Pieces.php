<?php

namespace App\Services;

use App\Exceptions\Refused;
use App\Models\Banned;
use App\Models\Party;
use App\Models\Product;
use App\Models\Report;
use App\Models\Stock;
use App\Models\Unit;
use App\Models\UnitEvent;
use App\Support\Defaults;
use App\Support\Imei;
use App\Support\Money;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/** Pieces with a number of their own, and accessories by count. The table `imeis` lets a number stand for one piece only. */
class Pieces
{
    public static function find(?string $number): ?Unit
    {
        $number = Imei::clean($number);
        $id = $number === null ? null : DB::table('imeis')->where(['shop_id' => Tenant::id(), 'number' => $number])->value('unit_id');

        return $id ? Unit::find($id) : null;
    }

    /**
     * Takes a piece in. A number that is here already stops it. A number that was sold becomes a new entry that is tied to the one before, but only
     * when $again says that this is meant: bought back, returned or given as a replacement.
     *
     * @param  array<string, mixed>  $data  imei1, imei2, serial and the columns of a unit
     */
    public static function take(Product $product, array $data, CarbonImmutable $at, bool $again, string $event, ?string $text = null, ?string $ref = null): Unit
    {
        $phone = in_array($product->category, Defaults::PHONES, true);
        // Phones carry an IMEI that can be checked. A tablet without SIM and everything else has a serial number of its maker.
        $data['imei1'] = Imei::need($data['imei1'] ?? null);
        $data['imei2'] = Imei::need($data['imei2'] ?? null);
        $data['serial'] = Imei::clean($data['serial'] ?? null);
        $numbers = array_values(array_filter([$data['imei1'], $data['imei2'], $data['serial']]));
        if ($numbers === [] || ($phone && $product->category !== 'tablet' && $data['imei1'] === null)) {
            throw new Refused('NUMBER', $phone ? 'IMEI দিন।' : 'সিরিয়াল নম্বর দিন।', $phone ? 'Enter the IMEI.' : 'Enter the serial number.');
        }
        if (count(array_unique($numbers)) !== count($numbers)) {
            throw new Refused('SAME_NUMBER', 'দুই ঘরে একই নম্বর দেওয়া হয়েছে।', 'The same number stands in two fields.');
        }
        self::banned($numbers);
        $before = null;
        foreach ($numbers as $number) {
            $old = self::find($number);
            if ($old === null) {
                continue;
            }
            if (! in_array($old->status, ['sold', 'returned'], true)) {
                throw new Refused('DUPLICATE', "এই নম্বর আগে থেকেই দোকানে আছে: $number", "This number is in the shop already: $number", details: ['number' => $number, 'unit' => $old->uuid]);
            }
            if (! $again) {
                throw new Refused('SOLD_BEFORE', "এই IMEI আগে এই দোকান থেকে বিক্রি হয়েছে: $number", "This number was sold from this shop before: $number", details: ['number' => $number, 'unit' => $old->uuid]);
            }
            if ($before !== null && $before->id !== $old->id) {
                throw new Refused('MIXED', 'দুই IMEI দুইটি আলাদা ফোনের।', 'The two numbers belong to two different phones.');
            }
            $before = $old;
        }
        try {
            $unit = Unit::create(['product_id' => $product->id, 'branch_id' => Tenant::branch()->id, 'status' => 'in_stock', 'came_on' => $at->format('Y-m-d'), 'previous_id' => $before?->id] + $data);
            foreach ($numbers as $number) {
                DB::table('imeis')->where(['shop_id' => Tenant::id(), 'number' => $number])->delete();
                DB::table('imeis')->insert(['shop_id' => Tenant::id(), 'number' => $number, 'unit_id' => $unit->id]);
            }
        } catch (UniqueConstraintViolationException) {
            throw new Refused('DUPLICATE', 'এই নম্বর আগে থেকেই দোকানে আছে।', 'This number is in the shop already.');
        }
        self::note($unit, $event, $at, $text, $ref);
        if (! empty($data['neir_on']) && ($data['neir'] ?? 'unknown') !== 'unknown') {
            self::note($unit, 'neir', CarbonImmutable::parse($data['neir_on']), collect(Platform::neir()['statuses'])->firstWhere('key', $data['neir'])['bn'] ?? $data['neir']);
        }

        return $unit;
    }

    /** @param list<string> $numbers */
    public static function banned(array $numbers): void
    {
        if ($own = Banned::whereIn('number', $numbers)->where('is_active', true)->first()) {
            throw new Refused('BLACKLISTED', "এই নম্বর আপনার ব্ল্যাকলিস্টে আছে: $own->reason", "This number is on your blacklist: $own->reason", details: ['number' => $own->number]);
        }
        if ($report = Report::whereIn('number', $numbers)->where('state', 'approved')->first()) {
            throw new Refused('REPORTED', 'এই IMEI নিয়ে রিপোর্ট আছে, '.Money::day($report->gd_on), 'There is a report about this IMEI, '.$report->gd_on->format('d M Y'), details: ['number' => $report->number]);
        }
    }

    public static function note(Unit $unit, string $kind, CarbonImmutable $at, ?string $text = null, ?string $ref = null): void
    {
        UnitEvent::create(['unit_id' => $unit->id, 'member_id' => Tenant::member()?->id, 'kind' => $kind, 'text' => $text, 'ref' => $ref, 'at' => $at]);
    }

    /** The reason why a piece cannot be sold now, or nothing. */
    public static function sellable(Unit $unit): void
    {
        $n = $unit->numbers()[0] ?? '';
        $no = match (true) {
            $unit->status === 'sold' => ['SOLD', "এই ফোন আগেই বিক্রি হয়েছে: $n", "This piece is sold already: $n"],
            $unit->status === 'transfer' => ['TRANSFER', "এটি অন্য শাখায় পাঠানো হচ্ছে: $n", "It is on its way to another branch: $n"],
            $unit->status === 'claim' => ['CLAIM', "এটি এখন ক্লেইমে আছে: $n", "It is in a warranty claim: $n"],
            $unit->status === 'blacklisted' => ['BLACKLISTED', "এটি ব্ল্যাকলিস্টে আছে: $n", "It is on the blacklist: $n"],
            $unit->status === 'returned' => ['RETURNED', "ফেরত আসা ফোন, আগে স্টকে তুলুন: $n", "It was returned. Put it back into stock first: $n"],
            $unit->branch_id !== Tenant::branch()->id => ['BRANCH', "এটি অন্য শাখার স্টকে আছে: $n", "It is in the stock of another branch: $n"],
            $unit->missing_at !== null => ['MISSING', "স্টক মেলানোর সময় এটি পাওয়া যায়নি, আগে 'পাওয়া গেছে' চাপুন: $n", "It was missing at the last count. Mark it as found first: $n"],
            default => null,
        };
        if ($no !== null) {
            throw new Refused($no[0], $no[1], $no[2], details: ['number' => $n, 'unit' => $unit->uuid]);
        }
        self::banned($unit->numbers());
    }

    // ------------------------------------------------------------------ accessories

    public static function qty(Product $product, ?int $branch = null): int
    {
        return (int) Stock::where('product_id', $product->id)->when($branch, fn ($q) => $q->where('branch_id', $branch))->sum('qty');
    }

    public static function shift(Product $product, int $by, ?int $branch = null, bool $strict = true): void
    {
        $stock = Stock::firstOrCreate(['product_id' => $product->id, 'branch_id' => $branch ?? Tenant::branch()->id], ['qty' => 0]);
        if ($strict && $by < 0 && $stock->qty + $by < 0) {
            throw new Refused('STOCK', "{$product->title()}: স্টকে আছে ".Money::digits((string) $stock->qty).'টি', "{$product->title()}: only $stock->qty in stock", details: ['product' => $product->uuid]);
        }
        $stock->update(['qty' => $stock->qty + $by]);
    }

    /** Accessories come in: their cost is the average of what is there and what comes. */
    public static function buy(Product $product, int $qty, int $cost): void
    {
        $have = max(0, self::qty($product));
        $product->update(['avg_cost' => intdiv($have * $product->avg_cost + $qty * $cost + intdiv($have + $qty, 2), $have + $qty)]);
        self::shift($product, $qty);
    }

    public static function dealer(?string $uuid): ?Party
    {
        return $uuid ? Party::need($uuid) : null;
    }
}
