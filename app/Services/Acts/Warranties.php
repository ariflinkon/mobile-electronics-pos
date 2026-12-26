<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Center;
use App\Models\Claim;
use App\Models\DealerClaim;
use App\Models\Party;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Unit;
use App\Models\Warranty;
use App\Services\Messenger;
use App\Services\Pieces;
use App\Support\In;
use App\Support\Tenant;
use Carbon\CarbonImmutable;

/** A claim on its way: shop, dealer or service centre, ready, back with the customer. */
class Warranties
{
    public function __construct(private readonly Messenger $messenger) {}

    /** @param array<string, mixed> $d */
    public function open(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'no' => 'required|string|max:24', 'unit' => 'nullable|uuid', 'product' => 'required_without:unit|nullable|uuid', 'sale' => 'nullable|uuid', 'warranty' => 'nullable|uuid', 'party' => 'nullable|array', 'problem' => 'required|string|max:500', 'received' => 'nullable|array|max:20', 'received.*' => 'string|max:60',
            'void_checks' => 'nullable|array|max:20', 'void_checks.*' => 'string|max:60']);
        $unit = $in['unit'] ? Unit::need($in['unit']) : null;
        $unit && ! in_array($unit->status, ['sold', 'in_stock'], true) && throw new Refused('STATE', $unit->status === 'claim' ? 'এটি আগে থেকেই ক্লেইমে আছে।' : 'এই অবস্থায় ক্লেইম নেওয়া যায় না।', $unit->status === 'claim' ? 'It is in a claim already.' : 'No claim can be taken in this state.');
        $sale = $in['sale'] ? Sale::need($in['sale']) : ($unit ? Sale::whereIn('id', SaleItem::where('unit_id', $unit->id)->select('sale_id'))->latest('id')->first() : null);
        $party = Accounts::person($d['party'] ?? null, 'customer') ?? ($sale?->party_id ? Party::find($sale->party_id) : null);
        $product = $unit ? Product::findOrFail($unit->product_id) : Product::need($in['product']);
        $claim = Claim::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'party_id' => $party?->id, 'unit_id' => $unit?->id, 'product_id' => $product->id, 'sale_id' => $sale?->id, 'warranty_id' => $in['warranty'] ? Warranty::need($in['warranty'])->id : null, 'no' => $in['no'],
            'problem' => $in['problem'], 'received' => $in['received'] ?? [], 'void_checks' => $in['void_checks'], 'state' => 'shop', 'moved_at' => $at, 'dealer_id' => $unit?->dealer_id, 'log' => [$this->line('shop', $at, null)]]);
        if ($unit) {
            $unit->update(['status' => 'claim']);
            Pieces::note($unit, 'claim', $at, $in['problem'], "claim:$claim->uuid");
        }
        $this->tell('claim_open', $claim, $party, $product);

        return ['claim' => $claim->uuid];
    }

    /** @return array<string, mixed> */
    private function line(string $state, CarbonImmutable $at, ?string $note): array
    {
        return ['state' => $state, 'at' => $at->toIso8601String(), 'note' => $note, 'by' => Tenant::member()?->name];
    }

    private function tell(string $event, Claim $claim, ?Party $party, Product $product): void
    {
        $this->messenger->auto($event, $party?->phone, ['no' => $claim->no, 'model' => $product->title()], "claim:$claim->uuid");
    }

    /** @param array<string, mixed> $d */
    public function move(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['claim' => 'required|uuid', 'state' => 'required|in:shop,sent,ready', 'sent_to' => 'nullable|string|max:160', 'dealer' => 'nullable|uuid', 'note' => 'nullable|string|max:300']);
        $claim = Claim::need($in['claim']);
        $claim->state !== 'returned' || throw new Refused('STATE', 'এই ক্লেইম শেষ হয়ে গেছে।', 'This claim has ended.');
        $to = $in['sent_to'] ?? ($in['dealer'] ? Party::need($in['dealer'])->name : null);
        $claim->update(['state' => $in['state'], 'moved_at' => $at, 'log' => [...$claim->log, $this->line($in['state'], $at, trim(implode(', ', array_filter([$to, $in['note']]))) ?: null)]] + ($in['state'] === 'sent' ? ['sent_to' => $to, 'dealer_id' => $in['dealer'] ? Party::need($in['dealer'])->id : $claim->dealer_id] : []));
        $claim->unit_id && $in['state'] === 'sent' && Pieces::note(Unit::findOrFail($claim->unit_id), 'claim_sent', $at, $to, "claim:$claim->uuid");
        in_array($in['state'], ['sent', 'ready'], true) && $this->tell("claim_$in[state]", $claim, $claim->party_id ? Party::find($claim->party_id) : null, Product::findOrFail($claim->product_id));

        return ['ok' => true];
    }

    /**
     * The end of a claim. A replacement comes out of the stock, or is the new piece the dealer sent, whose numbers are written here; it takes the place
     * of the old one on the memo and in the warranty.
     *
     * @param  array<string, mixed>  $d
     */
    public function finish(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['claim' => 'required|uuid', 'result' => 'required|in:repaired,replaced,refunded,refused', 'unit' => 'nullable|uuid', 'new' => 'nullable|array', 'new.uuid' => 'required_with:new|uuid', 'new.imei1' => 'nullable|string|max:40', 'new.imei2' => 'nullable|string|max:40', 'new.serial' => 'nullable|string|max:60',
            'note' => 'nullable|string|max:300', 'dealer_owes' => 'nullable|integer|min:0', 'refund' => 'nullable|array']);
        $claim = Claim::need($in['claim']);
        $claim->state !== 'returned' || throw new Refused('STATE', 'এই ক্লেইম শেষ হয়ে গেছে।', 'This claim has ended.');
        $unit = $claim->unit_id ? Unit::findOrFail($claim->unit_id) : null;
        $sale = $claim->sale_id ? Sale::findOrFail($claim->sale_id) : null;
        $item = $sale && $unit ? SaleItem::where('sale_id', $sale->id)->where('unit_id', $unit->id)->first() : null;
        $new = null;
        if ($in['result'] === 'replaced' && $unit) {
            if ($in['unit']) {
                $new = Unit::need($in['unit']);
                Pieces::sellable($new);
            } else {
                $in['new'] ?: throw new Refused('NUMBER', 'নতুন ফোনের IMEI দিন।', 'Enter the number of the new piece.');
                // The dealer changed it one for one, so the new piece has the cost of the old one.
                $new = Pieces::take(Product::findOrFail($unit->product_id), $in['new'] + $unit->only('tag', 'dealer_id', 'price') + ['cost' => $unit->realCost(), 'origin' => 'replacement'], $at, false, 'bought', 'ওয়ারেন্টির বদলি', "claim:$claim->uuid");
                $unit->update(['cost' => 0, 'extra_cost' => 0]);
            }
            $item ? Selling::swap($sale, $item, $unit, $new, $at, "ক্লেইম $claim->no") : $unit->update(['status' => 'returned']);
        } elseif ($in['result'] === 'refunded' && $unit) {
            $item ?? throw new Refused('SALE', 'এই ক্লেইমের বিক্রি পাওয়া যায়নি।', 'The sale of this claim was not found.');
            app(Selling::class)->return(['sale' => $sale->uuid, 'lines' => [['item' => $item->uuid, 'qty' => 1, 'number' => $unit->numbers()[0]]], 'refund' => $in['refund'] ?? [], 'reason' => "ক্লেইম $claim->no"], $at);
        } elseif ($unit) {
            $unit->update(['status' => $item ? 'sold' : 'in_stock']);
            Pieces::note($unit, 'claim_done', $at, $in['note'], "claim:$claim->uuid");
        }
        if ($in['dealer_owes'] && $claim->dealer_id) {
            DealerClaim::create(['party_id' => $claim->dealer_id, 'kind' => 'warranty', 'text' => "ক্লেইম $claim->no: ".Product::findOrFail($claim->product_id)->title(), 'amount' => $in['dealer_owes'], 'claim_id' => $claim->id, 'day' => $at]);
        }
        $claim->update(['state' => 'returned', 'result' => $in['result'], 'new_unit_id' => $new?->id, 'moved_at' => $at, 'log' => [...$claim->log, $this->line('returned', $at, $in['note'])]]);

        return ['unit' => $new?->uuid];
    }

    /** @param array<string, mixed> $d */
    public function center(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'brand' => 'required|string|max:60', 'name' => 'required|string|max:120', 'address' => 'nullable|string|max:300', 'phone' => 'nullable|string|max:60', 'is_active' => 'nullable|boolean']);
        $in['is_active'] ??= true;
        Center::updateOrCreate(['uuid' => $in['uuid']], $in);

        return ['ok' => true];
    }
}
