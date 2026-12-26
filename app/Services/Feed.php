<?php

namespace App\Services;

use App\Models\Banned;
use App\Models\Branch;
use App\Models\Center;
use App\Models\Claim;
use App\Models\Closing;
use App\Models\Conflict;
use App\Models\Count;
use App\Models\DealerClaim;
use App\Models\Deed;
use App\Models\Entry;
use App\Models\Instalment;
use App\Models\Loan;
use App\Models\Member;
use App\Models\Party;
use App\Models\Product;
use App\Models\Purchase;
use App\Models\Quote;
use App\Models\Repair;
use App\Models\RepairPart;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Sent;
use App\Models\Shop;
use App\Models\Stock;
use App\Models\Target;
use App\Models\Transfer;
use App\Models\Unit;
use App\Models\UnitEvent;
use App\Models\Warranty;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * What a device keeps of the shop. It asks for everything that changed after the number it has. Rows leave the server without the columns this person
 * may not see: buying prices and profit are not in the answer at all when the right is missing, and sealed columns never are.
 */
class Feed
{
    /** Raise it when the rows get another form; every device then loads them anew. */
    private const FORM = 1;

    private const MOST = 2500;

    /** What is older is read when somebody asks for it. */
    private const DAYS = 120;

    private const TABLES = [
        'branches' => Branch::class, 'members' => Member::class, 'parties' => Party::class, 'products' => Product::class, 'stocks' => Stock::class, 'units' => Unit::class, 'unit_events' => UnitEvent::class, 'purchases' => Purchase::class,
        'sales' => Sale::class, 'sale_items' => SaleItem::class, 'quotes' => Quote::class, 'warranties' => Warranty::class, 'claims' => Claim::class, 'centers' => Center::class, 'deeds' => Deed::class, 'blacklist' => Banned::class, 'loans' => Loan::class, 'instalments' => Instalment::class,
        'repairs' => Repair::class, 'repair_parts' => RepairPart::class, 'transfers' => Transfer::class, 'counts' => Count::class, 'closings' => Closing::class, 'targets' => Target::class, 'dealer_claims' => DealerClaim::class, 'entries' => Entry::class, 'sent' => Sent::class, 'conflicts' => Conflict::class,
    ];

    /** The table a number of another row leads to. */
    private const LEADS = [
        'branch_id' => 'branches', 'from_id' => 'branches', 'to_id' => 'branches', 'member_id' => 'members', 'collector_id' => 'members', 'technician_id' => 'members', 'received_by' => 'members', 'party_id' => 'parties', 'dealer_id' => 'parties', 'product_id' => 'products', 'unit_id' => 'units', 'previous_id' => 'units',
        'new_unit_id' => 'units', 'purchase_id' => 'purchases', 'sale_id' => 'sales', 'warranty_id' => 'warranties', 'loan_id' => 'loans', 'repair_id' => 'repairs', 'claim_id' => 'claims', 'undoes_id' => 'entries',
    ];

    /** Nobody without the right to buying prices gets these. */
    private const COST = ['products' => ['avg_cost'], 'units' => ['cost', 'extra_cost'], 'sales' => ['cost', 'profit'], 'sale_items' => ['cost'], 'repairs' => ['parts_cost'], 'repair_parts' => ['cost'], 'deeds' => ['price'], 'targets' => ['incentive']];

    private const COST_TABLES = ['purchases', 'dealer_claims'];

    /** Lines of the book that tell what goods have cost. */
    public const COST_KINDS = ['purchase', 'used_buy', 'exchange', 'unit_cost', 'dealer_claim'];

    private const BENCH = ['branches', 'members', 'parties', 'products', 'stocks', 'units', 'claims', 'centers', 'blacklist', 'repairs', 'repair_parts', 'warranties', 'sent'];

    private const ROAD = ['branches', 'members', 'parties', 'loans', 'instalments', 'sent'];

    /** It changes when this person may see something else than before. The device then throws its copy away. */
    public static function stamp(): string
    {
        $me = Tenant::member();
        $may = array_map(fn (string $right): bool => $me->can($right), array_combine(array_keys(Member::RIGHTS), array_keys(Member::RIGHTS)));

        return substr(hash('sha256', json_encode([self::FORM, Tenant::shop()->uuid, $me->uuid, $me->role, $may, $me->branch_id])), 0, 16);
    }

    /** @return array<string, mixed> */
    public function since(int $since, ?string $stamp): array
    {
        $now = (int) Shop::query()->whereKey(Tenant::id())->value('rev');
        $own = self::stamp();
        $fresh = $stamp !== $own || $since > $now;
        $since = $fresh ? 0 : $since;
        $role = Tenant::member()->role;
        // The list of a collector changes with the loans he is given, so it is small and always whole.
        if ($role === 'collector') {
            return ['rev' => $now, 'stamp' => $own, 'fresh' => true, 'more' => false, 'tables' => $fresh || $since < $now ? $this->road() : null];
        }
        $upTo = $now;
        $queries = [];
        foreach ($this->tables() as $table) {
            $q = $this->allowed($table)->where('rev', '>', $since);
            $since === 0 && $this->recent($table, $q);
            $cut = (clone $q)->toBase()->orderBy('rev')->offset(self::MOST)->limit(1)->value('rev');
            // A change is never cut in two.
            $cut !== null && $upTo = min($upTo, max((int) $cut, $since + 1));
            $queries[$table] = $q;
        }
        $tables = [];
        foreach ($queries as $table => $q) {
            $rows = $this->rows($table, $q->where('rev', '<=', $upTo));
            $rows && $tables[$table] = $rows;
        }

        return ['rev' => $upTo, 'stamp' => $own, 'fresh' => $fresh, 'more' => $upTo < $now, 'tables' => $tables] + ($upTo === $now && Tenant::member()->can('money') ? ['balances' => $this->balances()] : []);
    }

    /** @return list<string> */
    private function tables(): array
    {
        $me = Tenant::member();
        $all = $me->role === 'technician' ? self::BENCH : array_keys(self::TABLES);

        return array_values(array_diff($all, $me->can('cost') ? [] : self::COST_TABLES, $me->can('money') ? [] : ['closings'], $me->hasRole('owner', 'manager') ? [] : ['conflicts']));
    }

    /** The rows of a table this person may see. */
    private function allowed(string $table): Builder
    {
        $me = Tenant::member();
        $q = self::TABLES[$table]::query();
        if ($table === 'entries') {
            $me->can('cost') || $q->whereNotIn('kind', self::COST_KINDS);
            // Who does not keep the money sees only the accounts of customers.
            $me->can('money') || $q->whereIn('party_id', Party::where('kind', 'customer')->select('id'));
            $me->role === 'owner' || $q->where(fn ($q) => $q->where('branch_id', $me->branch_id)->orWhereNotNull('party_id'));
        }
        $table === 'closings' && $me->role !== 'owner' && $q->where('branch_id', $me->branch_id);
        $table === 'conflicts' && $me->role !== 'owner' && $q->where('branch_id', $me->branch_id);

        return $q;
    }

    private function recent(string $table, Builder $q): void
    {
        $from = now()->subDays(self::DAYS);
        match ($table) {
            'sales' => $q->where('at', '>=', $from),
            'sale_items', 'unit_events', 'entries', 'purchases', 'quotes', 'counts', 'sent' => $q->where('created_at', '>=', $from),
            'warranties' => $q->where('ends_on', '>=', now()->subDays(30)),
            'conflicts' => $q->where('state', 'open'),
            default => null,
        };
    }

    /** @return array<string, list<array<string, mixed>>> */
    private function road(): array
    {
        $loans = Loan::where('collector_id', Tenant::member()->id)->where(fn ($q) => $q->where('state', 'open')->orWhere('updated_at', '>=', now()->subDays(30)));
        $ids = (clone $loans)->pluck('id');

        return [
            'branches' => $this->rows('branches', Branch::query()), 'members' => $this->rows('members', Member::whereKey(Tenant::member()->id)), 'parties' => $this->rows('parties', Party::whereIn('id', (clone $loans)->select('party_id'))),
            'loans' => $this->rows('loans', $loans), 'instalments' => $this->rows('instalments', Instalment::whereIn('loan_id', $ids)), 'sent' => $this->rows('sent', Sent::where('member_id', Tenant::member()->id)->where('created_at', '>=', now()->subDays(30))),
        ];
    }

    /** @return array<string, array<string, int>> branch, account, paisa */
    private function balances(): array
    {
        $names = Branch::pluck('uuid', 'id');
        $all = [];
        foreach (Entry::whereNotNull('account')->when(Tenant::member()->role !== 'owner', fn ($q) => $q->where('branch_id', Tenant::member()->branch_id))->groupBy('branch_id', 'account')->toBase()->selectRaw('branch_id, account, sum(money) as money')->get() as $row) {
            $all[$names[$row->branch_id]][$row->account] = (int) $row->money;
        }

        return $all;
    }

    /** Rows as a device keeps them: with the uuid as `id`, and the uuids of the rows they lead to. @return list<array<string, mixed>> */
    public function rows(string $table, Builder $query): array
    {
        $rows = $query->toBase()->orderBy('id')->get();
        if ($rows->isEmpty()) {
            return [];
        }
        $me = Tenant::member();
        $casts = (new (self::TABLES[$table]))->getCasts();
        $hide = array_flip(['id', 'shop_id', 'hub_user_id', 'pin', 'pin_misses', 'pin_locked_until', 'updated_at', ...($me->can('cost') ? [] : self::COST[$table] ?? []), ...($me->role === 'owner' || $table !== 'members' ? [] : ['rights', 'pay'])]);
        $leads = [];
        foreach (array_intersect_key(self::LEADS, (array) $rows[0]) as $column => $to) {
            $leads[$column] = DB::table($to)->where('shop_id', Tenant::id())->whereIn('id', $rows->pluck($column)->filter()->unique())->pluck('uuid', 'id');
        }
        $dealers = $table === 'parties' && ! $me->can('cost');
        $data = $table === 'conflicts' && $me->can('cost');

        return $rows->map(function (object $row) use ($table, $me, $casts, $hide, $leads, $dealers, $data): array {
            $one = ['id' => $row->uuid];
            foreach ((array) $row as $key => $value) {
                if (isset($hide[$key]) || $key === 'uuid') {
                    continue;
                }
                $cast = $casts[$key] ?? ($key === 'created_at' ? 'datetime' : null);
                if (isset($leads[$key])) {
                    $one[$key === 'received_by' ? $key : substr($key, 0, -3)] = $value === null ? null : ($leads[$key][$value] ?? null);
                } elseif (str_starts_with((string) $cast, 'encrypted')) {
                    // Only that there is something. What it is has to be asked for, with a reason, and that is written down.
                    $data ? $one[$key] = array_diff_key(json_decode(decrypt($value, false), true) ?? [], ['unlock' => 1, 'nid_no' => 1, 'pin' => 1]) : $one["has_$key"] = $value !== null;
                } else {
                    $one[$key] = $value === null ? null : match (true) {
                        $cast === 'array' => json_decode($value, true),
                        $cast === 'boolean' => (bool) $value,
                        $cast === 'float' => (float) $value,
                        $cast === 'datetime' => CarbonImmutable::parse($value, config('app.timezone'))->toIso8601String(),
                        str_starts_with((string) $cast, 'date:') => substr((string) $value, 0, 10),
                        default => $value,
                    };
                }
            }
            if ($table === 'members') {
                $one['has_pin'] = $row->pin !== null;
                $row->id === $me->id || $me->role === 'owner' || $one['prefs'] = null;
            }
            // What a colleague earns is not for everybody.
            if (in_array($table, ['sales', 'repairs'], true) && ! $me->can('cost') && ($row->technician_id ?? $row->member_id) !== $me->id) {
                unset($one['commission']);
            }
            if ($dealers && $row->kind === 'dealer' || ($table === 'parties' && $me->role === 'technician')) {
                unset($one['due']);
            }

            return $one;
        })->all();
    }

    // ------------------------------------------------------------------ what is older, or asked for by number

    /** Everything around some sales. @param list<int> $ids @return array<string, mixed> */
    public function sales(array $ids): array
    {
        $items = SaleItem::whereIn('sale_id', $ids);
        $units = (clone $items)->whereNotNull('unit_id')->pluck('unit_id');

        return array_filter([
            'sales' => $this->rows('sales', Sale::whereIn('id', $ids)), 'sale_items' => $this->rows('sale_items', $items), 'units' => $this->rows('units', Unit::whereIn('id', $units)), 'products' => $this->rows('products', Product::whereIn('id', SaleItem::whereIn('sale_id', $ids)->select('product_id'))),
            'parties' => $this->rows('parties', Party::whereIn('id', Sale::whereIn('id', $ids)->select('party_id'))), 'warranties' => $this->rows('warranties', Warranty::whereIn('sale_id', $ids)), 'claims' => $this->rows('claims', Claim::whereIn('sale_id', $ids)), 'loans' => $this->rows('loans', Loan::whereIn('sale_id', $ids)),
            'instalments' => $this->rows('instalments', Instalment::whereIn('loan_id', Loan::whereIn('sale_id', $ids)->select('id'))),
        ]);
    }

    /** One piece with everything that ever happened to it, also in its lives before. @return array<string, mixed> */
    public function unit(Unit $unit): array
    {
        $ids = [];
        for ($one = $unit; $one !== null && ! in_array($one->id, $ids, true); $one = $one->previous_id ? Unit::find($one->previous_id) : null) {
            $ids[] = $one->id;
        }
        $sales = SaleItem::whereIn('unit_id', $ids)->pluck('sale_id')->unique()->values()->all();
        $tables = $this->sales($sales);
        $tables['units'] = $this->rows('units', Unit::whereIn('id', $ids));
        $tables['unit_events'] = $this->rows('unit_events', UnitEvent::whereIn('unit_id', $ids));
        $tables['claims'] = $this->rows('claims', Claim::whereIn('unit_id', $ids));
        $tables['deeds'] = $this->rows('deeds', Deed::whereIn('unit_id', $ids));

        return $tables;
    }

    /** The whole account of a customer or dealer. @return array<string, mixed> */
    public function party(Party $party): array
    {
        return ['parties' => $this->rows('parties', Party::whereKey($party->id)), 'entries' => $this->rows('entries', $this->allowed('entries')->where('party_id', $party->id))]
            + $this->sales(Sale::where('party_id', $party->id)->latest('id')->limit(100)->pluck('id')->all());
    }
}
