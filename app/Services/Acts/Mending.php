<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Member;
use App\Models\Party;
use App\Models\Product;
use App\Models\Repair;
use App\Models\RepairPart;
use App\Models\Warranty;
use App\Services\Book;
use App\Services\Messenger;
use App\Services\Pieces;
use App\Support\Audits;
use App\Support\Imei;
use App\Support\In;
use App\Support\Money;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/** The repair desk: taken in, worked on, ready, handed over. */
class Mending
{
    private const JOB = ['device' => 'required|string|max:160', 'imei' => 'nullable|string|max:60', 'problem' => 'required|string|max:500', 'received' => 'nullable|array|max:20', 'received.*' => 'string|max:60', 'unlock' => 'nullable|string|max:60', 'estimate' => 'nullable|integer|min:0', 'service' => 'nullable|integer|min:0',
        'discount' => 'nullable|integer|min:0', 'due_on' => 'nullable|date_format:Y-m-d', 'warranty_days' => 'nullable|integer|between:0,3650', 'technician' => 'nullable|uuid'];

    public function __construct(private readonly Messenger $messenger) {}

    /** @param array<string, mixed> $d */
    public function open(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'no' => 'required|string|max:24', 'token' => 'nullable|string|regex:/^[a-zA-Z0-9]{32}$/', 'party' => 'required|array'] + self::JOB + In::payments());
        $party = Accounts::person($d['party'], 'customer') ?? throw new Refused('WHO', 'কাস্টমারের নাম ও ফোন দিন।', 'Enter the customer.');
        $imei = Imei::clean($in['imei']);
        $imei && Pieces::banned([$imei]);
        $no = $in['no'];
        for ($n = 2; Repair::where('no', $no)->exists(); $n++) {
            $no = "$in[no]-$n";
        }
        $repair = Repair::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'party_id' => $party->id, 'no' => $no, 'token' => $in['token'] ?? Str::random(32), 'imei' => $imei, 'technician_id' => $this->technician($in['technician']),
            'device' => $in['device'], 'problem' => $in['problem'], 'received' => $in['received'], 'unlock' => $in['unlock'], 'estimate' => (int) $in['estimate'], 'service' => (int) $in['service'], 'due_on' => $in['due_on'], 'warranty_days' => (int) $in['warranty_days'], 'paid' => In::sum($in['payments']), 'state' => 'in', 'moved_at' => $at, 'log' => [$this->line('in', $at)]]);
        Book::pay('repair', $in['payments'], 1, $this->words($repair, $party, 'অ্যাডভান্স'), $at);
        $this->tell('repair_in', $repair, $party);

        return ['repair' => $repair->uuid, 'no' => $no];
    }

    private function technician(?string $uuid): ?int
    {
        return $uuid ? Member::need($uuid)->id : (Tenant::member()?->role === 'technician' ? Tenant::member()->id : null);
    }

    /** @return array<string, mixed> */
    private function words(Repair $repair, Party $party, string $what): array
    {
        return ['party' => $party, 'ref' => "repair:$repair->uuid", 'text' => "$what, রিপেয়ার $repair->no", 'batch' => (string) Str::uuid()];
    }

    /** @return array<string, mixed> */
    private function line(string $state, CarbonImmutable $at, ?string $note = null): array
    {
        return ['state' => $state, 'at' => $at->toIso8601String(), 'note' => $note, 'by' => Tenant::member()?->name];
    }

    private function tell(string $event, Repair $repair, Party $party): void
    {
        $this->messenger->auto($event, $party->phone, ['no' => $repair->no, 'device' => $repair->device, 'amount' => Money::taka($event === 'repair_ask' ? $repair->estimate : max(0, $repair->total() - $repair->paid)), 'link' => url("r/$repair->token")], "repair:$repair->uuid");
    }

    private function openOne(?string $uuid): Repair
    {
        $repair = Repair::need($uuid);
        in_array($repair->state, ['delivered', 'cancelled'], true) && throw new Refused('STATE', 'এই কাজ শেষ হয়ে গেছে।', 'This job has ended.');

        return $repair;
    }

    /** @param array<string, mixed> $d */
    public function edit(array $d, CarbonImmutable $at): array
    {
        $repair = $this->openOne($d['repair'] ?? null);
        $rules = array_map(fn (string $rule): string => str_replace('required|', 'sometimes|', $rule), self::JOB);
        $in = array_intersect_key(In::read($d, $rules), $d);
        array_key_exists('technician', $in) && $in['technician_id'] = $in['technician'] ? Member::need($in['technician'])->id : null;
        array_key_exists('imei', $in) && $in['imei'] = Imei::clean($in['imei']);
        foreach (['estimate', 'service', 'discount', 'warranty_days'] as $key) {
            array_key_exists($key, $in) && $in[$key] = (int) $in[$key];
        }
        unset($in['technician']);
        // A new amount needs a new yes.
        if (isset($in['estimate']) && $in['estimate'] !== $repair->estimate) {
            $in += ['agreed' => 'none', 'agreed_at' => null];
        }
        $repair->update($in);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function part(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'repair' => 'required|uuid', 'product' => 'required|uuid', 'qty' => 'required|integer|between:1,100', 'price' => 'required|integer|min:0']);
        $repair = $this->openOne($in['repair']);
        $product = Product::need($in['product']);
        $product->track === 'count' || throw new Refused('TRACK', 'পার্টস সংখ্যায় হিসাব হয় এমন পণ্য থেকে বাছুন।', 'Parts are goods counted by number.');
        Pieces::shift($product, -$in['qty'], $repair->branch_id);
        $part = RepairPart::create(['uuid' => $in['uuid'], 'repair_id' => $repair->id, 'product_id' => $product->id, 'qty' => $in['qty'], 'price' => $in['price'], 'cost' => $product->avg_cost]);
        $this->add($repair, $part, 1);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function unpart(array $d, CarbonImmutable $at): array
    {
        $part = RepairPart::need($d['part'] ?? null);
        $repair = Repair::findOrFail($part->repair_id);
        $this->openOne($repair->uuid);
        $part->is_removed || $this->off($repair, $part);

        return ['ok' => true];
    }

    private function off(Repair $repair, RepairPart $part): void
    {
        Pieces::shift(Product::findOrFail($part->product_id), $part->qty, $repair->branch_id);
        $part->update(['is_removed' => true]);
        $this->add($repair, $part, -1);
    }

    private function add(Repair $repair, RepairPart $part, int $way): void
    {
        $repair->update(['parts_price' => $repair->parts_price + $way * $part->qty * $part->price, 'parts_cost' => $repair->parts_cost + $way * $part->qty * $part->cost]);
    }

    /** The next step, or the question to the customer whether the cost is all right. @param array<string, mixed> $d */
    public function move(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['repair' => 'required|uuid', 'state' => 'nullable|in:in,working,ready', 'ask' => 'nullable|integer|min:1', 'agreed' => 'nullable|in:yes,no', 'note' => 'nullable|string|max:300']);
        $repair = $this->openOne($in['repair']);
        $party = Party::findOrFail($repair->party_id);
        if ($in['ask']) {
            $repair->update(['estimate' => $in['ask'], 'agreed' => 'asked', 'agreed_at' => null, 'log' => [...$repair->log, $this->line('asked', $at, Money::taka($in['ask']))]]);
            $this->tell('repair_ask', $repair, $party);
        }
        if ($in['agreed']) {   // said on the phone or in the shop
            $repair->update(['agreed' => $in['agreed'], 'agreed_at' => $at, 'log' => [...$repair->log, $this->line($in['agreed'], $at, $in['note'])]]);
        }
        if ($in['state'] && $in['state'] !== $repair->state) {
            $repair->update(['state' => $in['state'], 'moved_at' => $at, 'technician_id' => $repair->technician_id ?? $this->technician(null), 'log' => [...$repair->log, $this->line($in['state'], $at, $in['note'])]]);
            $in['state'] === 'ready' && $this->tell('repair_ready', $repair, $party);
        }

        return ['ok' => true];
    }

    /** Handed over: the bill, the warranty of the repair, the share of the technician. The lock of the phone is forgotten for good. @param array<string, mixed> $d */
    public function deliver(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['repair' => 'required|uuid', 'service' => 'nullable|integer|min:0', 'discount' => 'nullable|integer|min:0', 'warranty_days' => 'nullable|integer|between:0,3650'] + In::payments());
        $repair = $this->openOne($in['repair']);
        $repair->fill(array_filter(['service' => $in['service'], 'discount' => $in['discount'], 'warranty_days' => $in['warranty_days']], fn ($v): bool => $v !== null));
        $party = Party::findOrFail($repair->party_id);
        $paid = In::sum($in['payments']);
        $total = $repair->total();
        $paid <= max(0, $total - $repair->paid) || throw new Refused('TOO_MUCH', 'বিলের চেয়ে বেশি টাকা লেখা হয়েছে।', 'More was paid than the bill.');
        $words = $this->words($repair, $party, $repair->device);
        Book::write('repair', $words + ['owed' => $total], $at);
        Book::pay('repair', $in['payments'], 1, $words, $at);
        $share = $repair->technician_id ? (float) (Member::find($repair->technician_id)?->pay['repair'] ?? 0) : 0;
        $repair->update(['paid' => $repair->paid + $paid, 'state' => 'delivered', 'unlock' => null, 'moved_at' => $at, 'commission' => (int) round(max(0, $repair->service - $repair->discount) * $share / 100), 'log' => [...$repair->log, $this->line('delivered', $at)]]);
        $repair->warranty_days > 0 && Warranty::create(['repair_id' => $repair->id, 'kind' => 'repair', 'name' => $repair->device, 'starts_on' => $at, 'ends_on' => $at->addDays($repair->warranty_days)]);

        return ['total' => $total, 'due' => max(0, $total - $repair->paid)];
    }

    /** Given back without the work: parts go back into stock and the advance back to the customer. @param array<string, mixed> $d */
    public function cancel(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['repair' => 'required|uuid', 'reason' => 'required|string|max:200'] + In::payments('refund'));
        $repair = $this->openOne($in['repair']);
        $refund = In::sum($in['refund']);
        $refund === $repair->paid || throw new Refused('REFUND', 'অ্যাডভান্সের পুরো টাকা ফেরত দিতে হবে: '.Money::taka($repair->paid), 'The whole advance is given back.');
        foreach (RepairPart::where('repair_id', $repair->id)->where('is_removed', false)->get() as $part) {
            $this->off($repair, $part);
        }
        Book::pay('repair', $in['refund'], -1, $this->words($repair, Party::findOrFail($repair->party_id), 'অ্যাডভান্স ফেরত'), $at);
        $repair->update(['state' => 'cancelled', 'paid' => 0, 'unlock' => null, 'moved_at' => $at, 'log' => [...$repair->log, $this->line('cancelled', $at, $in['reason'])]]);
        Audits::note('repair.cancel', $repair->no, ['reason' => $in['reason']]);

        return ['ok' => true];
    }
}
