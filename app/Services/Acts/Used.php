<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Banned;
use App\Models\Deed;
use App\Models\File;
use App\Models\Objection;
use App\Models\Party;
use App\Models\Product;
use App\Models\Report;
use App\Models\Sale;
use App\Models\Unit;
use App\Services\Book;
use App\Services\Pieces;
use App\Support\Audits;
use App\Support\Counter;
use App\Support\Imei;
use App\Support\In;
use App\Support\Money;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/** Old phones: bought from a person with a deed, and the numbers nobody should touch. */
class Used
{
    /** @param array<string, mixed> $d */
    public function buy(array $d, CarbonImmutable $at, ?Sale $sale = null, ?Party $party = null): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'unit' => 'required|uuid', 'product' => 'required|uuid', 'name' => 'required|string|max:120', 'phone' => 'required|string|max:20', 'address' => 'nullable|string|max:300', 'nid_no' => 'nullable|string|max:20|regex:/^[0-9০-৯ -]+$/u', 'price' => 'required|integer|min:0',
            'checks' => 'required|array|max:30', 'agreed' => 'accepted', 'neir' => 'nullable|string|max:20', 'neir_on' => 'nullable|date_format:Y-m-d', 'sell_price' => 'nullable|integer|min:0'] + array_diff_key(Goods::UNIT, ['price' => 1]) + In::payments());
        $product = Product::need($in['product']);
        $in['phone'] = In::phone($in['phone']);
        $party ??= Accounts::person(['name' => $in['name'], 'phone' => $in['phone'], 'address' => $in['address']], 'customer');
        $paid = In::sum($in['payments']);
        $paid <= $in['price'] || throw new Refused('TOO_MUCH', 'দামের চেয়ে বেশি টাকা লেখা হয়েছে।', 'More was paid than the price.');
        $unit = Pieces::take($product, ['uuid' => $in['unit'], 'imei1' => $in['imei1'], 'imei2' => $in['imei2'], 'serial' => $in['serial'], 'tag' => $in['tag'] ?? 'used', 'grade' => $in['grade'], 'condition' => $in['condition'], 'note' => $in['note'], 'cost' => $in['price'], 'price' => $in['sell_price'], 'origin' => 'used',
            'neir' => in_array($in['neir'], array_column(Platform::neir()['statuses'], 'key'), true) ? $in['neir'] : 'unknown', 'neir_on' => $in['neir_on']], $at, true, 'used_bought', $in['name'], "deed:$in[uuid]");
        $words = ['{name}' => $in['name'], '{phone}' => Money::digits($in['phone']), '{address}' => $in['address'] ?? '-', '{model}' => $product->title(), '{imei}' => implode(', ', $unit->numbers()), '{price}' => Money::taka($in['price']), '{shop}' => Tenant::shop()->name];
        $deed = Deed::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'unit_id' => $unit->id, 'party_id' => $party->id, 'sale_id' => $sale?->id, 'no' => 'A-'.Counter::next('deed'), 'name' => $in['name'], 'phone' => $in['phone'], 'address' => $in['address'], 'nid_no' => $in['nid_no'],
            'price' => $in['price'], 'checks' => $in['checks'], 'consent' => strtr((string) Platform::rule('deed_text'), $words), 'at' => $at]);
        if ($sale === null) {
            $line = ['party' => $party, 'ref' => "deed:$deed->uuid", 'text' => "পুরোনো ফোন কেনা, {$product->title()}", 'batch' => (string) Str::uuid()];
            Book::write('used_buy', $line + ['owed' => -$in['price']], $at);
            Book::pay('used_buy', $in['payments'], -1, $line, $at);
        }

        return ['deed' => $deed->uuid, 'no' => $deed->no];
    }

    // ------------------------------------------------------------------ the list of the shop

    /** @param array<string, mixed> $d */
    public function ban(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'number' => 'required|string|max:60', 'reason' => 'required|string|max:300']);
        $number = Imei::clean($in['number']);
        Banned::where('number', $number)->where('is_active', true)->exists() && throw new Refused('EXISTS', 'এটি আগে থেকেই ব্ল্যাকলিস্টে আছে।', 'It is on the blacklist already.');
        Banned::create(['uuid' => $in['uuid'], 'number' => $number, 'reason' => $in['reason'], 'is_active' => true]);
        $unit = Pieces::find($number);
        if ($unit && in_array($unit->status, ['in_stock', 'returned'], true)) {
            $unit->update(['status' => 'blacklisted']);
            Pieces::note($unit, 'blacklisted', $at, $in['reason']);
        }
        Audits::note('blacklist.add', $number, ['reason' => $in['reason']]);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function unban(array $d, CarbonImmutable $at): array
    {
        $banned = Banned::need($d['banned'] ?? null);
        $banned->update(['is_active' => false]);
        $unit = Pieces::find($banned->number);
        if ($unit?->status === 'blacklisted' && ! Banned::whereIn('number', $unit->numbers())->where('is_active', true)->exists()) {
            $unit->update(['status' => 'in_stock']);
            Pieces::note($unit, 'cleared', $at);
        }
        Audits::note('blacklist.remove', $banned->number);

        return ['ok' => true];
    }

    // ------------------------------------------------------------------ the list of all shops

    /** Nobody sees a report before GeckoX has looked at the GD. The copy has to be here first. @param array<string, mixed> $d */
    public function report(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'number' => 'required|string|max:60', 'gd_no' => 'required|string|max:80', 'gd_on' => 'required|date_format:Y-m-d|before_or_equal:today', 'note' => 'nullable|string|max:300']);
        $in['number'] = Imei::need($in['number']);
        File::where(['subject' => 'report', 'subject_uuid' => $in['uuid']])->exists() || throw new Refused('GD_COPY', 'GD-র কপির ছবি দিন।', 'Add a picture of the GD.');
        Report::where('number', $in['number'])->where('shop_id', Tenant::id())->whereIn('state', ['waiting', 'approved'])->exists() && throw new Refused('EXISTS', 'এই IMEI-র রিপোর্ট আগেই পাঠানো হয়েছে।', 'This number was reported already.');
        Report::create($in + ['shop_id' => Tenant::id(), 'state' => 'waiting']);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function withdraw(array $d, CarbonImmutable $at): array
    {
        $report = Report::where('shop_id', Tenant::id())->where('uuid', (string) ($d['report'] ?? ''))->firstOrFail();
        $report->update(['state' => 'withdrawn', 'decided_at' => now()]);
        Audits::note('report.withdraw', $report->number);

        return ['ok' => true];
    }

    /** Anybody who holds the phone can say that the report is wrong. A super admin decides. @param array<string, mixed> $d */
    public function object(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['number' => 'required|string|max:60', 'text' => 'required|string|min:10|max:500']);
        $report = Report::where('number', Imei::clean($in['number']))->where('state', 'approved')->firstOrFail();
        Objection::where(['report_id' => $report->id, 'shop_id' => Tenant::id(), 'state' => 'waiting'])->exists() && throw new Refused('EXISTS', 'আপনার আপত্তি আগেই জমা হয়েছে।', 'Your objection was received already.');
        Objection::create(['report_id' => $report->id, 'shop_id' => Tenant::id(), 'text' => $in['text'], 'state' => 'waiting']);

        return ['ok' => true];
    }
}
