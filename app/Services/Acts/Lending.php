<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Instalment;
use App\Models\Loan;
use App\Models\Member;
use App\Models\Party;
use App\Models\Sale;
use App\Services\Book;
use App\Services\Messenger;
use App\Support\Audits;
use App\Support\Counter;
use App\Support\Defaults;
use App\Support\In;
use App\Support\Money;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;

/** Selling in instalments. All parts are whole taka and the last one takes what is left over, so together they are exactly the contract. */
class Lending
{
    public function __construct(private readonly Messenger $messenger) {}

    /** @return list<int> */
    public static function split(int $total, int $count): array
    {
        $part = intdiv(intdiv($total, $count), 100) * 100;

        return [...array_fill(0, $count - 1, $part), $total - $part * ($count - 1)];
    }

    /** @param array<string, mixed> $d */
    public function open(array $d, Sale $sale, Party $party, CarbonImmutable $at): Loan
    {
        $who = ['name' => 'required|string|max:120', 'phone' => 'required|string|max:20', 'address' => 'nullable|string|max:300'];
        $in = In::read($d, ['uuid' => 'required|uuid', 'charge' => 'nullable|integer|min:0', 'count' => 'required|integer|between:1,120', 'every' => 'required|in:week,month', 'first_on' => 'required|date_format:Y-m-d', 'fee_day' => 'nullable|integer|min:0', 'fee_max' => 'nullable|integer|min:0', 'collector' => 'nullable|uuid',
            'buyer_nid' => 'nullable|string|max:20', 'guarantor' => 'required|array', 'guarantor_nid' => 'nullable|string|max:20', 'lock' => 'nullable|array', 'lock.name' => 'required_with:lock|string|max:80', 'lock.ref' => 'nullable|string|max:80'] + collect($who)->mapWithKeys(fn ($rule, $key) => ["guarantor.$key" => $rule])->all());
        $charge = (int) $in['charge'];
        $total = $sale->due + $charge;
        $sale->due > 0 || throw new Refused('PAID', 'সব টাকা দেওয়া হয়েছে, কিস্তির কিছু বাকি নেই।', 'Everything is paid; nothing is left for instalments.');
        $total >= $in['count'] * 100 || throw new Refused('COUNT', 'কিস্তির সংখ্যা বেশি হয়ে গেছে।', 'There are too many instalments.');
        $in['lock'] && ! (Platform::rule('lock_on') && Tenant::shop()->setting('lock_service')['on']) && throw new Refused('LOCK', 'ফোন লক সেবা চালু নেই।', 'The lock service is not on.');
        $in['guarantor']['phone'] = In::phone($in['guarantor']['phone']);
        $loan = Loan::create(['uuid' => $in['uuid'], 'branch_id' => $sale->branch_id, 'member_id' => $sale->member_id, 'party_id' => $party->id, 'sale_id' => $sale->id, 'collector_id' => $in['collector'] ? Member::need($in['collector'])->id : null, 'no' => 'K-'.Counter::next('loan'),
            'price' => $sale->total, 'down' => $sale->total - $sale->due, 'charge' => $charge, 'total' => $total, 'count' => $in['count'], 'every' => $in['every'], 'fee_day' => (int) $in['fee_day'], 'fee_max' => (int) $in['fee_max'],
            'buyer' => ['name' => $party->name, 'phone' => $party->phone, 'address' => $party->address], 'guarantor' => $in['guarantor'], 'nids' => array_filter(['buyer' => $in['buyer_nid'], 'guarantor' => $in['guarantor_nid']]) ?: null,
            'lock' => $in['lock'] ? $in['lock'] + ['agreed_at' => $at->toIso8601String(), 'unlocked_at' => null] : null]);
        $first = CarbonImmutable::parse($in['first_on']);
        foreach (self::split($total, $in['count']) as $n => $amount) {
            Instalment::create(['loan_id' => $loan->id, 'n' => $n + 1, 'due_on' => $in['every'] === 'week' ? $first->addWeeks($n) : $first->addMonthsNoOverflow($n), 'amount' => $amount]);
        }
        $charge > 0 && Book::write('loan_charge', ['party' => $party, 'owed' => $charge, 'ref' => "loan:$loan->uuid", 'text' => "সার্ভিস চার্জ, কিস্তি $loan->no"], $at);

        return $loan;
    }

    /** Part of an instalment, one, or several ahead: the oldest is filled first. The late fee is apart and never grows over its limit. @param array<string, mixed> $d */
    public function pay(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'loan' => 'required|uuid', 'amount' => 'required|integer|min:0', 'fee' => 'nullable|integer|min:0', 'waive' => 'nullable|boolean', 'account' => 'required|in:'.implode(',', Defaults::ACCOUNTS), 'no' => 'nullable|string|max:24', 'promised_on' => 'nullable|date_format:Y-m-d']);
        $loan = Loan::need($in['loan']);
        $me = Tenant::member();
        $me?->role === 'collector' && $loan->collector_id !== $me->id && throw new Refused('NOT_ALLOWED', 'এই কিস্তি আপনার তালিকায় নেই।', 'This loan is not on your list.', 403);
        $loan->state === 'open' || throw new Refused('STATE', 'এই কিস্তি শোধ হয়ে গেছে।', 'This loan is paid.');
        $party = Party::findOrFail($loan->party_id);
        $parts = Instalment::where('loan_id', $loan->id)->orderBy('n')->get();
        $left = $parts->sum(fn (Instalment $i): int => $i->amount - $i->paid);
        [$amount, $fee] = [$in['amount'], (int) $in['fee']];
        $amount + $fee > 0 || throw new Refused('AMOUNT', 'টাকার পরিমাণ লিখুন।', 'Enter the amount.');
        $amount <= $left || throw new Refused('TOO_MUCH', 'বাকি আছে '.Money::taka($left), 'Only '.($left / 100).' is left.');
        $fees = $parts->mapWithKeys(fn (Instalment $i): array => [$i->id => $i->fee($loan, $at->format('Y-m-d'))]);
        $fee <= $fees->sum() || throw new Refused('FEE', 'বিলম্ব ফি বাকি আছে '.Money::taka((int) $fees->sum()), 'The late fee is '.($fees->sum() / 100));
        [$rest, $restFee] = [$amount, $fee];
        $filled = [];
        foreach ($parts as $i) {
            $f = min($restFee, $fees[$i->id]);
            $restFee -= $f;
            $take = min($rest, $i->amount - $i->paid);
            $rest -= $take;
            $waive = $in['waive'] && $me?->can('money') !== false ? $fees[$i->id] - $f : 0;
            if ($take > 0 || $f > 0 || $waive > 0) {
                $done = $i->paid + $take >= $i->amount;
                $i->update(['paid' => $i->paid + $take, 'fee_paid' => $i->fee_paid + $f, 'fee_waived' => $i->fee_waived + $waive, 'paid_on' => $done ? ($i->paid_on ?? $at) : null]);
                $take > 0 && $filled[] = $i->n;
            }
        }
        $no = $in['no'] ?? 'R-'.Counter::next('receipt');
        $words = ['party' => $party, 'batch' => $in['uuid'], 'ref' => "loan:$loan->uuid", 'account' => $in['account']];
        $amount > 0 && Book::write('instalment', $words + ['money' => $amount, 'owed' => -$amount, 'text' => "কিস্তি $loan->no, রসিদ $no"], $at);
        // The fee is income of its own; it was never part of what the customer owed.
        $fee > 0 && Book::write('late_fee', $words + ['money' => $fee, 'text' => "বিলম্ব ফি, কিস্তি $loan->no"], $at);
        $amount === $left && $loan->update(['state' => 'closed']);
        $party->promised_on && $party->update(['promised_on' => null]);
        $this->messenger->auto('loan_paid', $party->phone, ['amount' => Money::taka($amount + $fee), 'no' => $no, 'left' => Money::taka($left - $amount)], "loan:$loan->uuid");

        return ['no' => $no, 'left' => $left - $amount, 'filled' => $filled];
    }

    /** The goods came back: what is not paid yet is not owed any more. The charge falls with it. */
    public function drop(Loan $loan, ?Party $party, CarbonImmutable $at): void
    {
        $loan->update(['state' => 'closed']);
        $loan->charge > 0 && Book::write('loan_charge', ['party' => $party, 'owed' => -$loan->charge, 'ref' => "loan:$loan->uuid", 'text' => "সার্ভিস চার্জ বাদ, কিস্তি $loan->no"], $at);
    }

    /** @param array<string, mixed> $d */
    public function assign(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['loans' => 'required|array|min:1|max:500', 'loans.*' => 'uuid', 'collector' => 'nullable|uuid']);
        $who = $in['collector'] ? Member::need($in['collector'])->id : null;
        foreach ($in['loans'] as $uuid) {
            Loan::need($uuid)->update(['collector_id' => $who]);
        }

        return ['ok' => true];
    }

    /** The lock belongs to a service of somebody else. Here is only what was agreed and when the phone was opened again. @param array<string, mixed> $d */
    public function lock(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['loan' => 'required|uuid', 'what' => 'required|in:locked,unlocked', 'note' => 'nullable|string|max:200']);
        $loan = Loan::need($in['loan']);
        $loan->lock || throw new Refused('LOCK', 'এই কিস্তিতে লক সেবার সম্মতি নেই।', 'There is no consent to a lock in this loan.');
        $loan->update(['lock' => [$in['what'].'_at' => $at->toIso8601String(), 'log' => [...($loan->lock['log'] ?? []), ['what' => $in['what'], 'at' => $at->toIso8601String(), 'note' => $in['note'], 'by' => Tenant::member()?->name]]] + $loan->lock]);
        Audits::note("loan.$in[what]", $loan->no, ['note' => $in['note']]);

        return ['ok' => true];
    }
}
