<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Closing;
use App\Models\DealerClaim;
use App\Models\Instalment;
use App\Models\Loan;
use App\Models\Member;
use App\Models\Party;
use App\Models\Target;
use App\Services\Book;
use App\Support\Audits;
use App\Support\Defaults;
use App\Support\In;
use App\Support\Money;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/** Customers, dealers and the money of the shop. */
class Accounts
{
    /** The customer of a sale: chosen from the list, known by the phone number, or new. @param array<string, mixed>|null $d */
    public static function person(?array $d, string $kind): ?Party
    {
        if (blank($d['name'] ?? null) && blank($d['uuid'] ?? null)) {
            return null;
        }
        $in = In::read($d, ['uuid' => 'nullable|uuid', 'name' => 'required_without:uuid|nullable|string|max:120', 'phone' => 'nullable|string|max:20', 'address' => 'nullable|string|max:300']);
        $phone = In::phone($in['phone']);
        $party = Party::byUuid($in['uuid']) ?? ($phone ? Party::where(['kind' => $kind, 'phone' => $phone])->first() : null);
        if ($party) {
            $party->update(array_filter(['address' => $party->address ? null : $in['address'], 'phone' => $party->phone ? null : $phone]));

            return $party;
        }

        return Party::create(['kind' => $kind, 'name' => trim((string) $in['name']) ?: throw new Refused('WHO', 'নাম লিখুন।', 'Enter the name.'), 'phone' => $phone, 'address' => $in['address']] + ($in['uuid'] ? ['uuid' => $in['uuid']] : []));
    }

    /** @param array<string, mixed> $d */
    public function party(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'kind' => 'required|in:customer,dealer', 'name' => 'required|string|max:120', 'phone' => 'nullable|string|max:20', 'address' => 'nullable|string|max:300', 'note' => 'nullable|string|max:300', 'promised_on' => 'nullable|date_format:Y-m-d', 'is_active' => 'nullable|boolean']);
        $in['is_active'] ??= true;
        $in['phone'] = In::phone($in['phone']);
        $in['phone'] && Party::where(['kind' => $in['kind'], 'phone' => $in['phone']])->where('uuid', '!=', $in['uuid'])->exists() && throw new Refused('EXISTS', 'এই ফোন নম্বর আগেই আছে।', 'This phone number is there already.');
        $party = Party::byUuid($in['uuid']);
        $party && ! $in['is_active'] && $party->due !== 0 && throw new Refused('DUE', 'হিসাব বাকি থাকতে বন্ধ করা যায় না।', 'It cannot be closed while money is open.');
        $party ? $party->update($in) : $party = Party::create($in);

        return ['party' => $party->uuid];
    }

    private const MONEY = ['account' => 'required|in:cash,bkash,nagad,rocket,bank', 'amount' => 'required|integer|min:1|max:10000000000', 'text' => 'nullable|string|max:200'];

    /** A customer pays what is open. What belongs to instalments is paid there. @param array<string, mixed> $d */
    public function collect(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'party' => 'required|uuid', 'promised_on' => 'nullable|date_format:Y-m-d'] + self::MONEY);
        $party = Party::need($in['party']);
        $loans = Instalment::whereIn('loan_id', Loan::where('party_id', $party->id)->where('state', 'open')->select('id'))->get()->sum(fn (Instalment $i): int => $i->amount - $i->paid);
        $open = $party->due - $loans;
        $in['amount'] <= $open || throw new Refused('TOO_MUCH', 'কিস্তি ছাড়া বাকি আছে '.Money::taka(max(0, $open)), 'Open besides instalments: '.(max(0, $open) / 100));
        Book::write('collect', ['batch' => $in['uuid'], 'party' => $party, 'account' => $in['account'], 'money' => $in['amount'], 'owed' => -$in['amount'], 'text' => $in['text'] ?? 'বাকি আদায়'], $at);
        $party->update(['promised_on' => $in['promised_on']]);

        return ['due' => $party->due];
    }

    /** Money to a dealer, or back to a customer. @param array<string, mixed> $d */
    public function pay(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'party' => 'required|uuid'] + self::MONEY);
        $party = Party::need($in['party']);
        Book::write('pay', ['batch' => $in['uuid'], 'party' => $party, 'account' => $in['account'], 'money' => -$in['amount'], 'owed' => $in['amount'], 'text' => $in['text'] ?? 'টাকা দেওয়া'], $at);

        return ['due' => $party->due];
    }

    /** What was there on the first day: in an account, or open with somebody. @param array<string, mixed> $d */
    public function opening(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'party' => 'nullable|uuid', 'account' => 'required_without:party|nullable|in:'.implode(',', Defaults::ACCOUNTS), 'amount' => 'required|integer|not_in:0|between:-10000000000,10000000000']);
        $party = $in['party'] ? Party::need($in['party']) : null;
        Book::write('opening', ['batch' => $in['uuid'], 'text' => 'শুরুর হিসাব'] + ($party ? ['party' => $party, 'owed' => $in['amount']] : ['account' => $in['account'], 'money' => $in['amount']]), $at);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function expense(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'category' => 'required|in:rent,power,food,transport,repair,packing,ads,net,tax,other'] + self::MONEY);
        Book::write('expense', ['batch' => $in['uuid'], 'account' => $in['account'], 'money' => -$in['amount'], 'ref' => "expense:$in[category]", 'text' => $in['text']], $at);

        return ['ok' => true];
    }

    /** From the drawer to bKash, or to the bank. @param array<string, mixed> $d */
    public function move(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'to' => 'required|different:account|in:'.implode(',', Defaults::ACCOUNTS)] + self::MONEY);
        foreach ([$in['account'] => -$in['amount'], $in['to'] => $in['amount']] as $account => $money) {
            Book::write('move', ['batch' => $in['uuid'], 'account' => $account, 'money' => $money, 'text' => $in['text']], $at);
        }

        return ['ok' => true];
    }

    /** The owner puts money in or takes it out. @param array<string, mixed> $d */
    public function owner(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'out' => 'nullable|boolean'] + self::MONEY);
        Book::write('owner', ['batch' => $in['uuid'], 'account' => $in['account'], 'money' => $in['out'] ? -$in['amount'] : $in['amount'], 'text' => $in['text']], $at);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function salary(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'member' => 'required|uuid'] + self::MONEY);
        $member = Member::need($in['member']);
        Book::write('salary', ['batch' => $in['uuid'], 'account' => $in['account'], 'money' => -$in['amount'], 'ref' => "member:$member->uuid", 'text' => trim("$member->name, $in[text]", ', ')], $at);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function undo(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['batch' => 'required|uuid']);
        Book::undo($in['batch'], $at);
        Audits::note('money.undo', null, ['batch' => $in['batch']]);

        return ['ok' => true];
    }

    /** The drawer is counted at the end of the day. What is over or short gets a line of its own, so the book and the drawer are the same again. @param array<string, mixed> $d */
    public function close(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'counted' => 'required|integer|min:0', 'note' => 'nullable|string|max:300']);
        $expected = Book::balance('cash', Tenant::branch()->id);
        $closing = Closing::create(['uuid' => $in['uuid'], 'branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'day' => $at, 'expected' => $expected, 'counted' => $in['counted'], 'note' => $in['note']]);
        $gap = $in['counted'] - $expected;
        $gap !== 0 && Book::write('over_short', ['batch' => (string) Str::uuid(), 'account' => 'cash', 'money' => $gap, 'ref' => "closing:$closing->uuid", 'text' => $gap > 0 ? 'ক্যাশ বেশি পাওয়া গেছে' : 'ক্যাশ কম পাওয়া গেছে'], $at);

        return ['expected' => $expected, 'gap' => $gap];
    }

    // ------------------------------------------------------------------ what brands and dealers promise

    /** @param array<string, mixed> $d */
    public function target(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'brand' => 'required|string|max:60', 'month' => 'required|date_format:Y-m', 'pieces' => 'nullable|integer|min:0', 'amount' => 'nullable|integer|min:0', 'incentive' => 'nullable|integer|min:0']);
        foreach (['pieces', 'amount', 'incentive'] as $key) {
            $in[$key] = (int) $in[$key];
        }
        Target::updateOrCreate(['uuid' => $in['uuid']], $in);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function dealerClaim(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'dealer' => 'required|uuid', 'kind' => 'required|in:incentive,price,warranty', 'text' => 'required|string|max:300', 'amount' => 'required|integer|min:1', 'day' => 'nullable|date_format:Y-m-d']);
        DealerClaim::create(['uuid' => $in['uuid'], 'party_id' => Party::need($in['dealer'])->id, 'kind' => $in['kind'], 'text' => $in['text'], 'amount' => $in['amount'], 'day' => $in['day'] ?? $at]);

        return ['ok' => true];
    }

    /** The dealer paid it, took it off the bill, or said no. @param array<string, mixed> $d */
    public function settle(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['claim' => 'required|uuid', 'state' => 'required|in:received,refused', 'account' => 'nullable|in:'.implode(',', Defaults::ACCOUNTS)]);
        $claim = DealerClaim::need($in['claim']);
        $claim->state === 'waiting' || throw new Refused('STATE', 'এটির হিসাব হয়ে গেছে।', 'This is settled already.');
        $claim->update(['state' => $in['state']]);
        if ($in['state'] === 'received') {
            Book::write('dealer_claim', ['ref' => "dealer_claim:$claim->uuid", 'text' => $claim->text, 'party' => Party::findOrFail($claim->party_id)] + ($in['account'] ? ['account' => $in['account'], 'money' => $claim->amount] : ['owed' => $claim->amount]), $at);
        }

        return ['ok' => true];
    }
}
