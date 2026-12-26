<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Loan;
use App\Models\Member;
use App\Models\Party;
use App\Models\Product;
use App\Models\Quote;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Unit;
use App\Models\Warranty;
use App\Services\Book;
use App\Services\Messenger;
use App\Services\Pieces;
use App\Support\Audits;
use App\Support\Defaults;
use App\Support\Imei;
use App\Support\In;
use App\Support\Money;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/** The counter: a sale with phones, accessories, gifts and an old phone in exchange; returns, replacements and quotations. */
class Selling
{
    public function __construct(private readonly Messenger $messenger) {}

    /** @param array<string, mixed> $d */
    public function make(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'no' => 'required|string|max:24', 'party' => 'nullable|array', 'lines' => 'required|array|min:1|max:200', 'lines.*.uuid' => 'required|uuid', 'lines.*.product' => 'required|uuid', 'lines.*.unit' => 'nullable|uuid', 'lines.*.qty' => 'required|integer|between:1,100000',
            'lines.*.price' => 'required|integer|min:0|max:10000000000', 'lines.*.gift' => 'nullable|boolean', 'discount' => 'nullable|integer|min:0', 'neir_agreed' => 'nullable|boolean', 'note' => 'nullable|string|max:300', 'token' => 'nullable|string|regex:/^[a-zA-Z0-9]{32}$/', 'delivery' => 'nullable|array', 'quote' => 'nullable|uuid',
            'exchange' => 'nullable|array', 'loan' => 'nullable|array', 'pin' => 'nullable|string|max:6'] + In::payments());
        $shop = Tenant::shop();
        $me = Tenant::member();
        $party = Accounts::person($d['party'] ?? null, 'customer');

        // ---------------------------------------------------------------- the goods
        [$subtotal, $least, $cost, $phones, $extras] = [0, 0, 0, 0, 0];
        $lines = [];
        foreach ($in['lines'] as $l) {
            $product = Product::need($l['product']);
            $gift = (bool) ($l['gift'] ?? false);
            $price = $gift ? 0 : $l['price'];
            $unit = null;
            if ($product->track === 'serial') {
                $unit = Unit::need($l['unit'] ?? null);
                $unit->product_id === $product->id && $l['qty'] === 1 || throw new Refused('MISMATCH', 'IMEI ও মডেল মিলছে না।', 'The number does not belong to this model.');
                Pieces::sellable($unit);
                $phone = in_array($product->category, Defaults::PHONES, true);
                if ($phone && $shop->setting('neir_block') && ! Platform::neirGood($unit->neir)) {
                    throw new Refused('NEIR', 'NEIR যাচাই ছাড়া এই ফোন বিক্রি বন্ধ রাখা আছে: '.$unit->imei1, 'Phones are not sold before they are verified with NEIR: '.$unit->imei1, details: ['unit' => $unit->uuid]);
                }
                $cost += $unit->realCost();
                $phones++;
            } else {
                $cost += $product->avg_cost * $l['qty'];
                $extras += $price * $l['qty'];
            }
            $subtotal += $price * $l['qty'];
            $least += $gift ? 0 : ($product->min_price ?? 0) * $l['qty'];
            $lines[] = [$l, $product, $unit, $price, $gift];
        }
        $discount = (int) $in['discount'];
        $discount <= $subtotal || throw new Refused('DISCOUNT', 'ছাড় বিলের চেয়ে বেশি।', 'The discount is more than the bill.');
        $under = $subtotal - $discount < $least || collect($lines)->contains(fn (array $x): bool => ! $x[4] && $x[1]->min_price !== null && $x[3] < $x[1]->min_price);
        if ($under && ! $me?->can('below_min') && $me !== null) {
            $this->ownerSaid($in['pin']);
        }
        $rate = $shop->setting('vat_on') ? (float) $shop->setting('vat_rate') : 0.0;
        $net = $subtotal - $discount;
        $vat = (int) round($net * $rate / 100);

        // ---------------------------------------------------------------- the money
        $exchange = $d['exchange'] ?? null;
        $worth = $exchange ? (int) ($exchange['price'] ?? 0) : 0;
        $worth <= $net + $vat || throw new Refused('EXCHANGE', 'পুরোনো ফোনের দাম বিলের চেয়ে বেশি। আলাদা করে ফোনটি কিনুন।', 'The old phone is worth more than the bill. Buy it separately.');
        $total = $net + $vat - $worth;
        $paid = In::sum($in['payments']);
        $paid <= $total || throw new Refused('TOO_MUCH', 'বিলের চেয়ে বেশি টাকা লেখা হয়েছে।', 'More was paid than the bill.');
        $due = $total - $paid;
        ($due > 0 || $exchange || isset($d['loan'])) && $party === null && throw new Refused('WHO', 'বাকি, কিস্তি বা এক্সচেঞ্জে কাস্টমারের নাম ও ফোন লাগবে।', 'A sale on credit, in instalments or with an exchange needs the customer.');

        $no = $in['no'];
        for ($n = 2; Sale::where('no', $no)->exists(); $n++) {
            $no = "$in[no]-$n";                                     // two devices with the same letter; both papers stay findable
        }
        $rule = $me?->pay ?? [];
        $sale = Sale::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => $me?->id, 'party_id' => $party?->id, 'no' => $no, 'at' => $at, 'subtotal' => $subtotal, 'discount' => $discount, 'vat' => $vat, 'vat_rate' => $rate, 'exchange' => $worth, 'total' => $total,
            'payments' => $in['payments'] ?? [], 'due' => $due, 'cost' => $cost, 'profit' => $net - $cost, 'commission' => $phones * (int) ($rule['phone'] ?? 0) + (int) round($extras * (float) ($rule['extras'] ?? 0) / 100), 'neir_agreed' => (bool) $in['neir_agreed'],
            'delivery' => isset($d['delivery']) ? $this->plan($d['delivery']) : null, 'token' => $in['token'] ?? Str::random(32), 'note' => $in['note']]);
        $names = [];
        foreach ($lines as [$l, $product, $unit, $price, $gift]) {
            $item = SaleItem::create(['uuid' => $l['uuid'], 'sale_id' => $sale->id, 'product_id' => $product->id, 'unit_id' => $unit?->id, 'name' => $product->title(), 'qty' => $l['qty'], 'price' => $price, 'cost' => $unit ? $unit->realCost() : $product->avg_cost * $l['qty'], 'is_gift' => $gift]);
            $names[] = $item->name;
            if ($unit) {
                $unit->update(['status' => 'sold', 'missing_at' => null]);
                Pieces::note($unit, 'sold', $at, $party?->name ?? null, "sale:$sale->uuid");
            } else {
                Pieces::shift($product, -$l['qty']);
            }
            self::cover($product, $sale, $unit, $at);
        }
        $words = ['party' => $party, 'ref' => "sale:$sale->uuid", 'text' => "মেমো $no, ".mb_substr(implode(', ', $names), 0, 240), 'batch' => $sale->uuid];
        Book::write('sale', $words + ['owed' => $net + $vat], $at);
        Book::pay('sale', $in['payments'], 1, $words, $at);
        if ($exchange) {
            app(Used::class)->buy(['payments' => []] + $exchange + ['name' => $party->name, 'phone' => $party->phone, 'address' => $party->address], $at, $sale, $party);
            Book::write('exchange', $words + ['owed' => -$worth], $at);
        }
        if (isset($d['loan'])) {
            app(Lending::class)->open($d['loan'], $sale, $party, $at);
        }
        if ($in['quote'] && ($quote = Quote::byUuid($in['quote']))) {
            $quote->update(['sale_id' => $sale->id]);
        }
        $under && Audits::note('sale.under_min', $no, ['least' => $least, 'sold' => $net]);
        $this->messenger->auto('memo', $party?->phone, ['no' => $no, 'total' => Money::taka($total), 'link' => url("w/$sale->token")], "sale:$sale->uuid");

        return ['sale' => $sale->uuid, 'no' => $no];
    }

    /** The PIN of an owner lets one sale go under the lowest price. */
    private function ownerSaid(?string $pin): void
    {
        $owner = Member::where('role', 'owner')->whereNotNull('pin')->first();
        if ($owner === null || blank($pin)) {
            throw new Refused('BELOW_MIN', $owner ? 'সর্বনিম্ন দামের নিচে। মালিকের পিন লাগবে।' : 'সর্বনিম্ন দামের নিচে বিক্রি করা যাবে না। মালিক সেটিংসে পিন দিলে পিন দিয়ে অনুমতি দেওয়া যায়।', $owner ? 'Below the lowest price. The PIN of the owner is needed.' : 'Below the lowest price. The owner can allow it with a PIN after setting one.');
        }
        if ($owner->pin_locked_until?->isFuture()) {
            throw new Refused('PIN_LOCKED', 'অনেকবার ভুল পিন। ১০ মিনিট পরে চেষ্টা করুন।', 'Too many wrong PINs. Try again in 10 minutes.');
        }
        if (! Hash::check($pin, $owner->pin)) {
            throw new Refused('BELOW_MIN', 'মালিকের পিন মেলেনি।', 'The PIN of the owner is not right.', details: ['missed' => $owner->id]);
        }
    }

    /** The warranties a model comes with begin on the day of the sale. */
    public static function cover(Product $product, Sale $sale, ?Unit $unit, CarbonImmutable $at): void
    {
        foreach ($product->warranties ?? [] as $w) {
            $from = $at->startOfDay();
            $end = $from->addMonthsNoOverflow((int) ($w['months'] ?? 0))->addDays((int) ($w['days'] ?? 0));
            $end->gt($from) && Warranty::create(['sale_id' => $sale->id, 'unit_id' => $unit?->id, 'product_id' => $product->id, 'kind' => $w['kind'], 'name' => $w['name'] ?? null, 'starts_on' => $from, 'ends_on' => $end]);
        }
    }

    /** @param array<string, mixed> $d @return array<string, mixed> */
    private function plan(array $d): array
    {
        return In::read($d, ['on' => 'nullable|date_format:Y-m-d', 'address' => 'nullable|string|max:300', 'install_on' => 'nullable|date_format:Y-m-d', 'state' => 'nullable|in:waiting,delivered,installed']) + ['state' => 'waiting'];
    }

    /** @param array<string, mixed> $d */
    public function delivery(array $d, CarbonImmutable $at): array
    {
        $plan = $this->plan($d);
        $plan['state'] ??= 'waiting';
        Sale::need($d['sale'] ?? null)->update(['delivery' => $plan]);

        return ['ok' => true];
    }

    // ------------------------------------------------------------------ back over the counter

    /** Goods come back. A piece only when the number on it is the number that was sold. @param array<string, mixed> $d */
    public function return(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['sale' => 'required|uuid', 'lines' => 'required|array|min:1|max:200', 'lines.*.item' => 'required|uuid', 'lines.*.qty' => 'required|integer|min:1', 'lines.*.number' => 'nullable|string|max:60', 'lines.*.resale' => 'nullable|boolean', 'reason' => 'required|string|max:200'] + In::payments('refund'));
        $sale = Sale::need($in['sale']);
        $party = $sale->party_id ? Party::find($sale->party_id) : null;
        [$value, $cost] = [0, 0];
        foreach ($in['lines'] as $l) {
            $item = SaleItem::where('sale_id', $sale->id)->where('uuid', $l['item'])->firstOrFail();
            $l['qty'] <= $item->qty - $item->returned || throw new Refused('QTY', 'যত বিক্রি হয়েছে তার বেশি ফেরত নেওয়া যায় না।', 'More comes back than was sold.');
            // The discount and the VAT of the bill belong to every line in proportion.
            $value += $sale->subtotal > 0 ? intdiv($item->price * $l['qty'] * ($sale->subtotal - $sale->discount + $sale->vat), $sale->subtotal) : 0;
            $cost += intdiv($item->cost * $l['qty'], $item->qty);
            $product = Product::findOrFail($item->product_id);
            if ($item->unit_id) {
                $unit = Unit::findOrFail($item->unit_id);
                in_array($unit->status, ['sold', 'claim'], true) || throw new Refused('STATE', 'এই ফোন কাস্টমারের কাছে নেই।', 'This piece is not with the customer.');
                in_array(Imei::clean($l['number'] ?? null), $unit->numbers(), true) || throw new Refused('IMEI_MISMATCH', 'বিক্রি করা IMEI-র সাথে মিলছে না। ফেরত নেওয়া যাবে না।', 'The number is not the one that was sold. It cannot come back.');
                $this->comeBack($unit, $at, $in['reason'], $sale, (bool) ($l['resale'] ?? false));
                Warranty::where('sale_id', $sale->id)->where('unit_id', $unit->id)->get()->each->update(['void_reason' => 'returned']);
            } else {
                // A broken charger does not go back on the shelf.
                ($l['resale'] ?? false) && Pieces::shift($product, $l['qty']);
                ($l['resale'] ?? false) || $cost -= intdiv($item->cost * $l['qty'], $item->qty);
            }
            $item->update(['returned' => $item->returned + $l['qty']]);
        }
        $refund = In::sum($in['refund']);
        $refund <= $value || throw new Refused('TOO_MUCH', 'ফেরতের টাকা পণ্যের দামের চেয়ে বেশি।', 'The refund is more than the goods.');
        $party === null && $refund !== $value && throw new Refused('WHO', 'নাম ছাড়া বিক্রিতে পুরো টাকা ফেরত দিতে হবে: '.Money::taka($value), 'Without a customer the whole amount is given back.');
        $all = SaleItem::where('sale_id', $sale->id)->get()->every(fn (SaleItem $i): bool => $i->returned >= $i->qty);
        $vat = $sale->subtotal - $sale->discount + $sale->vat > 0 ? intdiv($value * $sale->vat, $sale->subtotal - $sale->discount + $sale->vat) : 0;
        $sale->update(['refunded' => $sale->refunded + $value, 'profit' => $sale->profit - ($value - $vat - $cost), 'commission' => $all ? 0 : $sale->commission, 'state' => $all ? 'returned' : 'done']);
        $words = ['party' => $party, 'ref' => "sale:$sale->uuid", 'text' => "ফেরত, মেমো $sale->no: $in[reason]", 'batch' => (string) Str::uuid()];
        Book::write('return', $words + ['owed' => -$value], $at);
        Book::pay('return', $in['refund'], -1, $words, $at);
        if ($all && ($loan = Loan::where('sale_id', $sale->id)->where('state', 'open')->first())) {
            app(Lending::class)->drop($loan, $party, $at);
        }
        Audits::note('sale.return', $sale->no, ['value' => $value, 'reason' => $in['reason']]);

        return ['value' => $value];
    }

    private function comeBack(Unit $unit, CarbonImmutable $at, string $why, Sale $sale, bool $resale): void
    {
        $unit->update(['status' => 'returned']);
        Pieces::note($unit, 'returned', $at, $why, "sale:$sale->uuid");
        $resale && Goods::again($unit, $at);
    }

    /** Another piece for a faulty one. What is left of the warranty goes on with the new piece. @param array<string, mixed> $d */
    public function replace(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['sale' => 'required|uuid', 'item' => 'required|uuid', 'number' => 'required|string|max:60', 'unit' => 'required|uuid', 'reason' => 'required|string|max:200', 'extra' => 'nullable|integer|min:0', 'resale' => 'nullable|boolean'] + In::payments());
        $sale = Sale::need($in['sale']);
        $item = SaleItem::where('sale_id', $sale->id)->where('uuid', $in['item'])->whereNotNull('unit_id')->firstOrFail();
        $old = Unit::findOrFail($item->unit_id);
        in_array(Imei::clean($in['number']), $old->numbers(), true) || throw new Refused('IMEI_MISMATCH', 'বিক্রি করা IMEI-র সাথে মিলছে না। বদলানো যাবে না।', 'The number is not the one that was sold. It cannot be replaced.');
        $old->status === 'sold' || throw new Refused('STATE', 'এই ফোন কাস্টমারের কাছে নেই।', 'This piece is not with the customer.');
        $new = Unit::need($in['unit']);
        Pieces::sellable($new);
        self::swap($sale, $item, $old, $new, $at, $in['reason']);
        ($in['resale'] ?? false) && Goods::again($old, $at);
        if ($in['extra']) {
            $party = $sale->party_id ? Party::find($sale->party_id) : null;
            $paid = In::sum($in['payments']);
            $paid <= $in['extra'] && ($party || $paid === $in['extra']) || throw new Refused('PAID', 'বাড়তি টাকার হিসাব মিলছে না।', 'The extra money does not add up.');
            $words = ['party' => $party, 'ref' => "sale:$sale->uuid", 'text' => "বদল, মেমো $sale->no", 'batch' => (string) Str::uuid()];
            Book::write('sale', $words + ['owed' => $in['extra']], $at);
            Book::pay('sale', $in['payments'], 1, $words, $at);
            $sale->update(['profit' => $sale->profit + $in['extra'], 'total' => $sale->total + $in['extra'], 'subtotal' => $sale->subtotal + $in['extra']]);
            $item->update(['price' => $item->price + $in['extra']]);
        }

        return ['ok' => true];
    }

    /** The new piece takes the place of the old one on the memo. Used by claims too. */
    public static function swap(Sale $sale, SaleItem $item, Unit $old, Unit $new, CarbonImmutable $at, string $why): void
    {
        $old->update(['status' => 'returned']);
        $new->update(['status' => 'sold', 'missing_at' => null, 'previous_id' => $new->previous_id ?? $old->id]);
        Pieces::note($old, 'replaced', $at, $why, "unit:$new->uuid");
        Pieces::note($new, 'replacement', $at, 'আগের IMEI '.($old->numbers()[0] ?? ''), "sale:$sale->uuid");
        Warranty::where('sale_id', $sale->id)->where('unit_id', $old->id)->whereNull('void_reason')->get()->each->update(['unit_id' => $new->id]);
        // The old piece is ours again with its cost, and the new one left with its own.
        $sale->update(['cost' => $sale->cost + $new->realCost() - $item->cost, 'profit' => $sale->profit - $new->realCost() + $item->cost]);
        $item->update(['unit_id' => $new->id, 'product_id' => $new->product_id, 'name' => Product::findOrFail($new->product_id)->title(), 'cost' => $new->realCost()]);
    }

    // ------------------------------------------------------------------ quotations

    /** @param array<string, mixed> $d */
    public function quote(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'no' => 'required|string|max:24', 'name' => 'nullable|string|max:120', 'phone' => 'nullable|string|max:20', 'items' => 'required|array|min:1|max:100', 'items.*.product' => 'required|uuid', 'items.*.name' => 'required|string|max:200', 'items.*.qty' => 'required|integer|min:1', 'items.*.price' => 'required|integer|min:0',
            'discount' => 'nullable|integer|min:0', 'until' => 'nullable|date_format:Y-m-d', 'note' => 'nullable|string|max:300']);
        $in['discount'] ??= 0;
        $in['phone'] = In::phone($in['phone']);
        $total = max(0, array_sum(array_map(fn (array $i): int => $i['qty'] * $i['price'], $in['items'])) - $in['discount']);
        $quote = Quote::byUuid($in['uuid']);
        $quote?->sale_id && throw new Refused('STATE', 'এই কোটেশন বিল হয়ে গেছে।', 'This quotation has become a bill.');
        $quote ? $quote->update($in + ['total' => $total]) : $quote = Quote::create($in + ['branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'total' => $total]);

        return ['quote' => $quote->uuid];
    }
}
