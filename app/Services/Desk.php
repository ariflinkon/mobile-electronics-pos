<?php

namespace App\Services;

use App\Exceptions\Refused;
use App\Models\Conflict;
use App\Models\Member;
use App\Models\Op;
use App\Services\Acts\Accounts;
use App\Services\Acts\Goods;
use App\Services\Acts\Import;
use App\Services\Acts\Lending;
use App\Services\Acts\Mending;
use App\Services\Acts\Selling;
use App\Services\Acts\Staff;
use App\Services\Acts\Used;
use App\Services\Acts\Warranties;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Everything that changes a shop comes through here as an act with a uuid made on the device. An act is done once, however often it is sent, and
 * wholly or not at all. One that was written without internet and cannot be done any more is not dropped: it waits in the list of conflicts.
 */
class Desk
{
    private const SELL = ['owner', 'manager', 'seller'];

    private const ALL = ['owner', 'manager', 'seller', 'technician', 'collector'];

    private const BENCH = ['owner', 'manager', 'seller', 'technician'];

    /** act => [class, method, who, right] */
    public const ACTS = [
        'product.save' => [Goods::class, 'product', self::SELL, 'stock'],
        'stock.in' => [Goods::class, 'in', self::SELL, 'stock'],
        'stock.fix' => [Goods::class, 'fix', self::SELL, 'stock'],
        'unit.save' => [Goods::class, 'unit', self::SELL, 'stock'],
        'unit.cost' => [Goods::class, 'cost', self::SELL, 'stock'],
        'unit.neir' => [Goods::class, 'neir', self::SELL, null],
        'unit.dereg' => [Goods::class, 'dereg', self::SELL, null],
        'unit.restock' => [Goods::class, 'restock', self::SELL, 'stock'],
        'unit.found' => [Goods::class, 'found', self::SELL, null],
        'count.save' => [Goods::class, 'count', self::SELL, null],
        'transfer.send' => [Goods::class, 'send', self::SELL, 'stock'],
        'transfer.receive' => [Goods::class, 'receive', self::SELL, null],
        'sale.make' => [Selling::class, 'make', self::SELL, null],
        'sale.return' => [Selling::class, 'return', self::SELL, 'returns'],
        'sale.replace' => [Selling::class, 'replace', self::SELL, 'returns'],
        'sale.delivery' => [Selling::class, 'delivery', self::SELL, null],
        'quote.save' => [Selling::class, 'quote', self::SELL, null],
        'claim.open' => [Warranties::class, 'open', self::BENCH, null],
        'claim.move' => [Warranties::class, 'move', self::BENCH, null],
        'claim.finish' => [Warranties::class, 'finish', self::SELL, null],
        'center.save' => [Warranties::class, 'center', self::SELL, null],
        'used.buy' => [Used::class, 'buy', self::SELL, null],
        'blacklist.add' => [Used::class, 'ban', self::SELL, null],
        'blacklist.remove' => [Used::class, 'unban', self::SELL, 'stock'],
        'report.send' => [Used::class, 'report', ['owner'], null],
        'report.withdraw' => [Used::class, 'withdraw', ['owner'], null],
        'report.object' => [Used::class, 'object', self::SELL, null],
        'loan.pay' => [Lending::class, 'pay', ['owner', 'manager', 'seller', 'collector'], null],
        'loan.assign' => [Lending::class, 'assign', ['owner', 'manager'], null],
        'loan.lock' => [Lending::class, 'lock', ['owner', 'manager'], null],
        'repair.open' => [Mending::class, 'open', self::BENCH, null],
        'repair.edit' => [Mending::class, 'edit', self::BENCH, null],
        'repair.part' => [Mending::class, 'part', self::BENCH, null],
        'repair.unpart' => [Mending::class, 'unpart', self::BENCH, null],
        'repair.move' => [Mending::class, 'move', self::BENCH, null],
        'repair.deliver' => [Mending::class, 'deliver', self::BENCH, null],
        'repair.cancel' => [Mending::class, 'cancel', self::SELL, null],
        'party.save' => [Accounts::class, 'party', self::SELL, null],
        'money.collect' => [Accounts::class, 'collect', self::SELL, null],
        'money.pay' => [Accounts::class, 'pay', self::SELL, 'money'],
        'money.opening' => [Accounts::class, 'opening', self::SELL, 'money'],
        'money.expense' => [Accounts::class, 'expense', self::SELL, null],
        'money.move' => [Accounts::class, 'move', self::SELL, 'money'],
        'money.owner' => [Accounts::class, 'owner', ['owner'], null],
        'money.salary' => [Accounts::class, 'salary', ['owner', 'manager'], 'money'],
        'money.undo' => [Accounts::class, 'undo', ['owner', 'manager'], 'money'],
        'closing.save' => [Accounts::class, 'close', self::SELL, null],
        'target.save' => [Accounts::class, 'target', ['owner', 'manager'], 'money'],
        'dealer_claim.save' => [Accounts::class, 'dealerClaim', ['owner', 'manager'], 'money'],
        'dealer_claim.settle' => [Accounts::class, 'settle', ['owner', 'manager'], 'money'],
        'member.save' => [Staff::class, 'member', ['owner'], null],
        'member.prefs' => [Staff::class, 'prefs', self::ALL, null],
        'branch.save' => [Staff::class, 'branch', ['owner'], null],
        'shop.save' => [Staff::class, 'shop', ['owner'], null],
        'message.sent' => [Staff::class, 'sent', self::ALL, null],
        'conflict.fix' => [Staff::class, 'conflict', ['owner', 'manager'], null],
        'import.rows' => [Import::class, 'rows', self::SELL, 'stock'],
    ];

    /** @param array{uuid: string, type: string, data: array<string, mixed>, at?: ?string, offline?: ?bool} $act @return array<string, mixed> */
    public function run(array $act): array
    {
        $done = fn (): ?array => ($op = Op::where('uuid', $act['uuid'])->first()) ? ['uuid' => $act['uuid'], 'ok' => true, 'result' => $op->result] : null;
        if ($before = $done()) {
            return $before;
        }
        $at = CarbonImmutable::parse($act['at'] ?? 'now')->setTimezone(config('app.timezone'));
        // The clock of a phone can be wrong. Nothing happens in the future, and nothing older than what a phone may have kept.
        $at = $at->isFuture() || $at->lt(now()->subDays(60)) ? CarbonImmutable::now() : $at;
        try {
            return Tenant::change(function () use ($act, $at, $done): array {
                if ($before = $done()) {
                    return $before;
                }
                $result = $this->do($act['type'], $act['data'], $at);
                Op::create(['uuid' => $act['uuid'], 'type' => $act['type'], 'result' => $result, 'member_id' => Tenant::member()?->id]);

                return ['uuid' => $act['uuid'], 'ok' => true, 'result' => $result];
            });
        } catch (Throwable $e) {
            $no = self::refusal($e) ?? throw $e;
            // Counted here, because what the act wrote is undone together with it.
            isset($no->details['missed']) && Doors::missed(Member::findOrFail($no->details['missed']));
            unset($act['data']['pin']);
            if (! ($act['offline'] ?? false)) {
                return ['uuid' => $act['uuid'], 'ok' => false, 'error' => ['code' => $no->reason, 'bn' => $no->bn, 'en' => $no->en] + $no->details];
            }

            return Tenant::change(function () use ($act, $at, $no): array {
                $c = Conflict::create(['branch_id' => Tenant::branch()->id, 'member_id' => Tenant::member()?->id, 'type' => $act['type'], 'data' => $act['data'], 'reason' => $no->reason, 'bn' => $no->bn, 'en' => $no->en, 'at' => $at]);
                $result = ['conflict' => $c->uuid];
                Op::create(['uuid' => $act['uuid'], 'type' => $act['type'], 'result' => $result, 'member_id' => Tenant::member()?->id]);

                return ['uuid' => $act['uuid'], 'ok' => true, 'result' => $result];
            });
        }
    }

    /** One act, inside a change that is open. @param array<string, mixed> $data @return array<string, mixed>|null */
    public function do(string $type, array $data, CarbonImmutable $at): ?array
    {
        [$class, $method, $roles, $right] = self::ACTS[$type] ?? throw new Refused('UNKNOWN', 'অ্যাপটি আপডেট করুন।', 'Please update the app.');
        $me = Tenant::member();
        if ($me !== null && (! $me->hasRole(...$roles) || ($right !== null && ! $me->can($right)))) {
            throw new Refused('NOT_ALLOWED', 'এই কাজের অনুমতি আপনার নেই।', 'You are not allowed to do that.', 403);
        }

        return app($class)->$method($data, $at);
    }

    public static function refusal(Throwable $e): ?Refused
    {
        return match (true) {
            $e instanceof Refused => $e,
            $e instanceof ValidationException => new Refused('INVALID', 'কিছু ঘর ঠিকভাবে পূরণ হয়নি: '.implode(', ', array_keys($e->errors())), implode(' ', array_merge(...array_values($e->errors()))), 422, ['fields' => $e->errors()]),
            $e instanceof ModelNotFoundException => new Refused('NOT_FOUND', 'যা খুঁজছেন তা পাওয়া যায়নি।', 'It was not found.', 404),
            default => null,
        };
    }
}
