<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Branch;
use App\Models\Count;
use App\Models\Party;
use App\Models\Product;
use App\Models\Purchase;
use App\Models\Stock;
use App\Models\Transfer;
use App\Models\Unit;
use App\Services\Book;
use App\Services\Pieces;
use App\Support\Audits;
use App\Support\Counter;
use App\Support\Defaults;
use App\Support\Imei;
use App\Support\In;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** What is in the shop: models, pieces, accessories, the count of the stock and the way between branches. */
class Goods
{
    private const PRODUCT = ['uuid' => 'required|uuid', 'track' => 'required|in:serial,count', 'brand' => 'nullable|string|max:60', 'model' => 'required|string|max:120', 'ram' => 'nullable|string|max:12', 'rom' => 'nullable|string|max:12', 'color' => 'nullable|string|max:40', 'code' => 'nullable|string|max:60',
        'price' => 'nullable|integer|min:0', 'min_price' => 'nullable|integer|min:0', 'low_at' => 'nullable|integer|between:0,100000', 'warranties' => 'nullable|array|max:12', 'warranties.*.kind' => 'required|in:replacement,brand,shop,part', 'warranties.*.name' => 'nullable|string|max:80',
        'warranties.*.months' => 'nullable|integer|between:0,240', 'warranties.*.days' => 'nullable|integer|between:0,3650', 'fits' => 'nullable|array|max:200', 'fits.*' => 'string|max:120', 'is_public' => 'nullable|boolean', 'is_active' => 'nullable|boolean'];

    public const UNIT = ['imei1' => 'nullable|string|max:40', 'imei2' => 'nullable|string|max:40', 'serial' => 'nullable|string|max:60', 'tag' => 'nullable|in:official,unofficial,used,refurbished', 'grade' => 'nullable|in:A+,A,B,C,D', 'price' => 'nullable|integer|min:0', 'note' => 'nullable|string|max:300',
        'condition' => 'nullable|array|max:20'];

    /** @param array<string, mixed> $d */
    public function product(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, self::PRODUCT + ['category' => 'required|in:'.implode(',', Defaults::CATEGORIES)]);
        foreach (['brand', 'model', 'ram', 'rom', 'color', 'code'] as $key) {
            $in[$key] = blank($in[$key]) ? null : trim($in[$key]);
        }
        $in['price'] ??= 0;
        $in['is_public'] ??= true;
        $in['is_active'] ??= true;
        if ($in['min_price'] !== null && $in['min_price'] > $in['price'] && $in['price'] > 0) {
            throw new Refused('MIN_PRICE', 'সর্বনিম্ন দাম বিক্রির দামের চেয়ে বেশি হতে পারে না।', 'The lowest price cannot be above the selling price.');
        }
        if ($in['code'] !== null && Product::where('code', $in['code'])->where('uuid', '!=', $in['uuid'])->exists()) {
            throw new Refused('CODE', 'এই বারকোড অন্য পণ্যে আছে।', 'Another product has this barcode.');
        }
        $product = Product::byUuid($in['uuid']);
        if ($product === null) {
            $same = Product::where('track', $in['track'])->where('model', $in['model'])->where('is_active', true)->get()->first(fn (Product $p): bool => [$p->brand, $p->ram, $p->rom, $p->color] === [$in['brand'], $in['ram'], $in['rom'], $in['color']]);
            if ($same) {
                throw new Refused('EXISTS', 'এই মডেল আগেই আছে।', 'This model is there already.', details: ['product' => $same->uuid]);
            }

            return ['product' => Product::create($in)->uuid];
        }
        if ($product->track !== $in['track'] && (Unit::where('product_id', $product->id)->exists() || Stock::where('product_id', $product->id)->where('qty', '!=', 0)->exists())) {
            throw new Refused('TRACK', 'স্টক থাকা অবস্থায় হিসাবের ধরন বদলানো যায় না।', 'The way of counting cannot change while there is stock.');
        }
        $was = $product->only('price', 'min_price');
        $product->update($in);
        $was !== $product->only('price', 'min_price') && Audits::note('product.price', $product->title(), ['was' => $was, 'now' => $product->only('price', 'min_price')]);

        return ['product' => $product->uuid];
    }

    /** Goods from a dealer: pieces with their numbers, accessories by count, and what was paid. @param array<string, mixed> $d */
    public function in(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'dealer' => 'nullable|uuid', 'no' => 'nullable|string|max:40', 'day' => 'nullable|date_format:Y-m-d|before_or_equal:today', 'note' => 'nullable|string|max:300', 'opening' => 'nullable|boolean', 'lines' => 'required|array|min:1|max:100', 'lines.*.product' => 'required|uuid',
            'lines.*.cost' => 'required|integer|min:0', 'lines.*.qty' => 'nullable|integer|between:1,100000', 'lines.*.again' => 'nullable|boolean', 'lines.*.units' => 'nullable|array|max:500', 'lines.*.units.*.uuid' => 'required|uuid', 'lines.*.units.*.neir' => 'nullable|string|max:20', 'lines.*.units.*.neir_on' => 'nullable|date_format:Y-m-d']
            + collect(self::UNIT)->mapWithKeys(fn (string $rule, string $key): array => ["lines.*.units.*.$key" => $rule])->all() + In::payments());
        $day = $in['day'] ? CarbonImmutable::parse($in['day'])->setTimeFrom($at) : $at;
        $dealer = Pieces::dealer($in['dealer']);
        $paid = In::sum($in['payments']);
        $total = array_sum(array_map(fn (array $l): int => $l['cost'] * (isset($l['units']) ? count($l['units']) : (int) ($l['qty'] ?? 0)), $in['lines']));
        // What stood in the shop before it had this software was paid long ago.
        $opening = (bool) $in['opening'];
        if (! $opening && $dealer === null && $paid !== $total) {
            throw new Refused('PAID', 'ডিলার না বাছলে পুরো টাকা দেওয়া থাকতে হবে।', 'Without a dealer everything has to be paid.');
        }
        if ($paid > $total) {
            throw new Refused('TOO_MUCH', 'মোট দামের চেয়ে বেশি টাকা দেওয়া হয়েছে।', 'More was paid than the total.');
        }
        $purchase = Purchase::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'party_id' => $dealer?->id, 'no' => $in['no'], 'day' => $day, 'total' => $total, 'paid' => $paid, 'note' => $in['note']]);
        $names = [];
        foreach ($in['lines'] as $line) {
            $product = Product::need($line['product']);
            $names[] = $product->title();
            if ($product->track === 'serial') {
                $units = $line['units'] ?? [];
                $units ?: throw new Refused('NUMBER', "{$product->title()}: IMEI বা সিরিয়াল দিন।", "{$product->title()}: enter the numbers.");
                foreach ($units as $u) {
                    Pieces::take($product, array_intersect_key($u, self::UNIT + ['uuid' => 1, 'neir_on' => 1]) + ['neir' => $this->status($u['neir'] ?? null), 'cost' => $line['cost'], 'dealer_id' => $dealer?->id, 'purchase_id' => $purchase->id, 'origin' => $opening ? 'opening' : 'dealer', 'tag' => 'official'],
                        $day, (bool) ($line['again'] ?? false), 'bought', $dealer?->name, "purchase:$purchase->uuid");
                }
                $qty = count($units);
            } else {
                $qty = $line['qty'] ?? throw new Refused('QTY', 'কয়টি তা লিখুন।', 'Enter how many.');
                Pieces::buy($product, $qty, $line['cost']);
            }
            DB::table('purchase_lines')->insert(['shop_id' => Tenant::id(), 'purchase_id' => $purchase->id, 'product_id' => $product->id, 'qty' => $qty, 'cost' => $line['cost'], 'created_at' => now(), 'updated_at' => now()]);
        }
        if (! $opening) {
            $words = ['party' => $dealer, 'ref' => "purchase:$purchase->uuid", 'text' => mb_substr(implode(', ', array_unique($names)), 0, 280), 'batch' => $purchase->uuid];
            $dealer && Book::write('purchase', $words + ['owed' => -$total], $day);
            Book::pay('purchase', $in['payments'], -1, $words, $day);
        }

        return ['purchase' => $purchase->uuid];
    }

    /** A status of NEIR that the super admin has on the list. */
    private function status(?string $key): string
    {
        return in_array($key, array_column(Platform::neir()['statuses'], 'key'), true) ? $key : 'unknown';
    }

    /** @param array<string, mixed> $d */
    public function fix(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['product' => 'required|uuid', 'by' => 'required|integer|not_in:0', 'reason' => 'required|string|max:200']);
        $product = Product::need($in['product']);
        $product->track === 'count' || throw new Refused('TRACK', 'IMEI-র পণ্য একটি একটি করে হিসাব হয়।', 'Pieces with numbers are counted one by one.');
        Pieces::shift($product, $in['by']);
        Audits::note('stock.fix', $product->title(), ['by' => $in['by'], 'reason' => $in['reason']]);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function unit(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['unit' => 'required|uuid'] + self::UNIT);
        $unit = Unit::need($in['unit']);
        $new = array_intersect_key($d, self::UNIT);
        foreach (['imei1', 'imei2'] as $key) {
            array_key_exists($key, $new) && $new[$key] = Imei::need($new[$key]);
        }
        array_key_exists('serial', $new) && $new['serial'] = Imei::clean($new['serial']);
        $was = $unit->numbers();
        $unit->fill($new);
        $now = $unit->numbers();
        if ($was !== $now) {
            // A number was typed wrong. After the sale it stands on the paper of a customer.
            $unit->getOriginal('status') === 'in_stock' || throw new Refused('FIXED', 'বিক্রির পর IMEI বদলানো যায় না।', 'The numbers cannot change after the sale.');
            $now ?: throw new Refused('NUMBER', 'IMEI বা সিরিয়াল দিন।', 'Enter a number.');
            count(array_unique($now)) === count($now) || throw new Refused('SAME_NUMBER', 'দুই ঘরে একই নম্বর।', 'The same number stands in two fields.');
            foreach ($now as $number) {
                $other = Pieces::find($number);
                $other && $other->id !== $unit->id && throw new Refused('DUPLICATE', "এই নম্বর আগে থেকেই দোকানে আছে: $number", "This number is in the shop already: $number", details: ['unit' => $other->uuid]);
            }
            DB::table('imeis')->where('unit_id', $unit->id)->delete();
            DB::table('imeis')->insert(array_map(fn (string $n): array => ['shop_id' => Tenant::id(), 'number' => $n, 'unit_id' => $unit->id], $now));
            Audits::note('unit.numbers', $unit->product_id.'', ['was' => $was, 'now' => $now]);
        }
        $unit->save();

        return ['ok' => true];
    }

    /** A repair or a part that went into a piece in stock makes it dearer. @param array<string, mixed> $d */
    public function cost(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['unit' => 'required|uuid', 'text' => 'required|string|max:200', 'amount' => 'nullable|integer|min:1', 'account' => 'nullable|in:'.implode(',', Defaults::ACCOUNTS), 'product' => 'nullable|uuid', 'qty' => 'nullable|integer|between:1,100']);
        $unit = Unit::need($in['unit']);
        $unit->status === 'in_stock' || $unit->status === 'returned' || throw new Refused('FIXED', 'শুধু স্টকের ফোনে খরচ যোগ করা যায়।', 'Costs are added only to a piece in stock.');
        $amount = (int) $in['amount'];
        if ($in['product']) {
            $part = Product::need($in['product']);
            Pieces::shift($part, -($in['qty'] ?? 1));
            $amount = $part->avg_cost * ($in['qty'] ?? 1);
        } else {
            $amount > 0 && $in['account'] || throw new Refused('AMOUNT', 'টাকা ও কোথা থেকে দিলেন তা লিখুন।', 'Enter the amount and where it came from.');
            Book::write('unit_cost', ['account' => $in['account'], 'money' => -$amount, 'ref' => "unit:$unit->uuid", 'text' => $in['text']], $at);
        }
        $unit->update(['extra_cost' => $unit->extra_cost + $amount]);
        Pieces::note($unit, 'cost', $at, $in['text']);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function neir(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['unit' => 'required|uuid', 'status' => 'required|string|max:20', 'on' => 'nullable|date_format:Y-m-d|before_or_equal:today', 'note' => 'nullable|string|max:300']);
        $unit = Unit::need($in['unit']);
        $status = $this->status($in['status']);
        $unit->update(['neir' => $status, 'neir_on' => $in['on'] ?? $at->format('Y-m-d'), 'neir_note' => $in['note']]);
        Pieces::note($unit, 'neir', $at, collect(Platform::neir()['statuses'])->firstWhere('key', $status)['bn'] ?? $status);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function dereg(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['unit' => 'required|uuid', 'done' => 'present|array|max:30', 'done.*' => 'string|max:300']);
        Unit::need($in['unit'])->update(['dereg' => ['done' => $in['done'], 'on' => $at->format('Y-m-d')]]);

        return ['ok' => true];
    }

    /** A returned piece goes on sale again, as a new entry with the history of the old one. @param array<string, mixed> $d */
    public function restock(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['unit' => 'required|uuid', 'uuid' => 'required|uuid', 'tag' => 'nullable|in:official,unofficial,used,refurbished', 'price' => 'nullable|integer|min:0']);
        $old = Unit::need($in['unit']);
        $old->status === 'returned' || throw new Refused('STATE', 'শুধু ফেরত আসা পণ্য আবার স্টকে তোলা যায়।', 'Only a returned piece can go back into stock.');

        return ['unit' => self::again($old, $at, ['uuid' => $in['uuid']] + array_filter(['tag' => $in['tag'], 'price' => $in['price']], fn ($v) => $v !== null))->uuid];
    }

    /** @param array<string, mixed> $more */
    public static function again(Unit $old, CarbonImmutable $at, array $more = []): Unit
    {
        return Pieces::take(Product::findOrFail($old->product_id), $more + $old->only('imei1', 'imei2', 'serial', 'tag', 'grade', 'condition', 'price', 'dealer_id', 'purchase_id', 'neir', 'neir_note') + ['neir_on' => $old->neir_on, 'cost' => $old->realCost(), 'origin' => 'return'], $at, true, 'restocked');
    }

    // ------------------------------------------------------------------ the count

    /** What was scanned against what should be here. Nothing is written off: what is missing gets a mark and cannot be sold before it is found. @param array<string, mixed> $d */
    public function count(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'numbers' => 'present|array|max:5000', 'numbers.*' => 'string|max:60', 'items' => 'nullable|array|max:2000', 'items.*.product' => 'required|uuid', 'items.*.qty' => 'required|integer|between:0,100000', 'only' => 'nullable|array', 'only.*' => 'string|max:20']);
        $branch = Tenant::branch()->id;
        $here = Unit::where('branch_id', $branch)->where('status', 'in_stock')->when($in['only'], fn ($q, $only) => $q->whereIn('product_id', Product::whereIn('category', $only)->select('id')))->get()->keyBy('id');
        [$found, $strange] = [[], []];
        foreach (array_unique(array_filter(array_map(Imei::clean(...), $in['numbers']))) as $number) {
            $unit = Pieces::find($number);
            $unit && isset($here[$unit->id]) ? $found[$unit->id] = true : $strange[] = ['number' => $number, 'unit' => $unit?->uuid, 'status' => $unit?->status];
        }
        $missing = $here->reject(fn (Unit $u): bool => isset($found[$u->id]));
        foreach ($here as $unit) {
            $gone = ! isset($found[$unit->id]);
            if ($gone !== ($unit->missing_at !== null)) {
                $unit->update(['missing_at' => $gone ? $at : null]);
                Pieces::note($unit, $gone ? 'missing' : 'found', $at);
            }
        }
        $differences = [];
        foreach ($in['items'] ?? [] as $item) {
            $product = Product::need($item['product']);
            $had = Pieces::qty($product, $branch);
            if ($had !== $item['qty']) {
                $differences[] = ['product' => $product->uuid, 'had' => $had, 'counted' => $item['qty']];
                // Somebody who may correct the stock does it with the count. Otherwise the difference waits in the list for them.
                Tenant::member()?->can('stock') !== false && Pieces::shift($product, $item['qty'] - $had, $branch, false);
            }
        }
        $count = Count::create(['uuid' => $in['uuid'], 'branch_id' => $branch, 'member_id' => Tenant::member()?->id, 'expected' => $here->count(), 'found' => count($found), 'missing' => $missing->pluck('uuid')->values()->all(), 'strange' => $strange, 'differences' => $differences]);

        return ['count' => $count->uuid, 'expected' => $count->expected, 'found' => $count->found, 'missing' => $count->missing, 'strange' => $strange, 'differences' => $differences];
    }

    /** @param array<string, mixed> $d */
    public function found(array $d, CarbonImmutable $at): array
    {
        $unit = Unit::need($d['unit'] ?? null);
        $unit->update(['missing_at' => null]);
        Pieces::note($unit, 'found', $at);

        return ['ok' => true];
    }

    // ------------------------------------------------------------------ between branches

    /** @param array<string, mixed> $d */
    public function send(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'to' => 'required|uuid', 'units' => 'nullable|array|max:500', 'units.*' => 'uuid', 'items' => 'nullable|array|max:200', 'items.*.product' => 'required|uuid', 'items.*.qty' => 'required|integer|between:1,100000', 'note' => 'nullable|string|max:300']);
        $to = Branch::where('is_active', true)->where('uuid', $in['to'])->firstOrFail();
        $from = Tenant::branch();
        $to->id === $from->id && throw new Refused('SAME_BRANCH', 'অন্য শাখা বাছুন।', 'Choose another branch.');
        ($in['units'] || $in['items']) || throw new Refused('EMPTY', 'কিছু বাছা হয়নি।', 'Nothing was chosen.');
        $units = [];
        foreach (array_unique($in['units'] ?? []) as $uuid) {
            $unit = Unit::need($uuid);
            Pieces::sellable($unit);
            $unit->update(['status' => 'transfer']);
            Pieces::note($unit, 'transfer', $at, "$from->name > $to->name");
            $units[] = $unit->uuid;
        }
        foreach ($in['items'] ?? [] as $item) {
            Pieces::shift(Product::need($item['product']), -$item['qty']);
        }
        $transfer = Transfer::create(['uuid' => $in['uuid'], 'from_id' => $from->id, 'to_id' => $to->id, 'member_id' => Tenant::member()?->id, 'no' => 'T-'.Counter::next('transfer'), 'units' => $units, 'items' => $in['items'] ?? [], 'note' => $in['note']]);

        return ['transfer' => $transfer->uuid];
    }

    /** @param array<string, mixed> $d */
    public function receive(array $d, CarbonImmutable $at): array
    {
        $transfer = Transfer::need($d['transfer'] ?? null);
        $transfer->state === 'transit' || throw new Refused('STATE', 'এটি আগেই বুঝে নেওয়া হয়েছে।', 'It was received already.');
        $me = Tenant::member();
        $me && $me->role !== 'owner' && $me->branch_id !== $transfer->to_id && throw new Refused('BRANCH', 'যে শাখায় পাঠানো হয়েছে সেখান থেকে বুঝে নিতে হবে।', 'The branch it was sent to has to receive it.');
        $name = Branch::findOrFail($transfer->to_id)->name;
        foreach ($transfer->units as $uuid) {
            $unit = Unit::need($uuid);
            $unit->update(['status' => 'in_stock', 'branch_id' => $transfer->to_id]);
            Pieces::note($unit, 'received', $at, $name);
        }
        foreach ($transfer->items as $item) {
            Pieces::shift(Product::need($item['product']), $item['qty'], $transfer->to_id);
        }
        $transfer->update(['state' => 'received', 'received_at' => $at, 'received_by' => $me?->id]);

        return ['ok' => true];
    }
}
