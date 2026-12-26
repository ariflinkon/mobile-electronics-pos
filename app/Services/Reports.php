<?php

namespace App\Services;

use App\Exceptions\Refused;
use App\Models\Product;
use App\Models\Unit;
use App\Support\Defaults;
use App\Support\Platform;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** The reports as tables: the app shows them, and makes the PDF and the Excel file of them. A column of money that tells buying prices is left out for who may not see it. */
class Reports
{
    /** name => [Bangla, English, who else than those with the right to buying prices] */
    public const ALL = [
        'daily' => ['দিনের বিক্রি', 'Sales by day'], 'monthly' => ['মাসের বিক্রি', 'Sales by month'], 'profit' => ['নিট লাভ', 'Net profit'], 'cash' => ['ক্যাশ ফ্লো', 'Cash flow'], 'expenses' => ['খরচ', 'Expenses'], 'models' => ['কোন মডেল বেশি চলে', 'Best selling models'],
        'claims' => ['কোন মডেলে ক্লেইম বেশি', 'Claims by model'], 'dealers' => ['ডিলারের তুলনা', 'Dealers compared'], 'prices' => ['একই মডেলে ডিলারের দাম', 'Dealer prices by model'], 'staff' => ['কে কত বিক্রি করল', 'Sales by person'], 'technicians' => ['টেকনিশিয়ানের কাজ', 'Work of technicians'], 'dead' => ['ডেড স্টক', 'Dead stock'],
        'stock' => ['স্টকের মূল্য', 'Value of the stock'], 'dues' => ['কার কাছে কত বাকি', 'Open accounts'], 'loans' => ['কিস্তির বকেয়া', 'Overdue instalments'], 'pending' => ['NEIR যাচাই বাকি', 'NEIR not verified'], 'neir' => ['BTRC/ডিলার রিপোর্ট', 'Report for BTRC or dealers'], 'vat' => ['ভ্যাট', 'VAT'],
    ];

    private const NEEDS_COST = ['profit', 'dealers', 'prices'];

    private CarbonImmutable $from;

    private CarbonImmutable $to;

    private ?int $branch;

    /** @return list<string> */
    public static function names(): array
    {
        $cost = Tenant::member()->can('cost');

        return array_values(array_filter(array_keys(self::ALL), fn (string $name): bool => $cost || ! in_array($name, self::NEEDS_COST, true)));
    }

    /** @return array<string, mixed> */
    public function make(string $name, string $from, string $to, ?int $branch): array
    {
        in_array($name, self::names(), true) || throw new Refused('NOT_ALLOWED', 'এই রিপোর্ট দেখার অনুমতি নেই।', 'You may not see this report.', 403);
        [$this->from, $this->to, $this->branch] = [CarbonImmutable::parse($from)->startOfDay(), CarbonImmutable::parse($to)->endOfDay(), $branch];
        [$columns, $rows] = $this->$name();
        $cost = Tenant::member()->can('cost');
        $columns = array_values(array_filter($columns, fn (array $c): bool => $cost || ! ($c[4] ?? false)));
        $keys = array_column($columns, 0);
        $rows = array_map(fn ($row): array => array_map(fn (string $key) => ((array) $row)[$key] ?? null, $keys), collect($rows)->values()->all());
        // Sums stand under money and numbers, not under names and days.
        $sums = array_map(fn (array $c, int $i) => in_array($c[3], ['money', 'number'], true) ? array_sum(array_column($rows, $i)) : null, $columns, array_keys($columns));

        return ['name' => $name, 'bn' => self::ALL[$name][0], 'en' => self::ALL[$name][1], 'from' => $this->from->format('Y-m-d'), 'to' => $this->to->format('Y-m-d'), 'columns' => array_map(fn (array $c): array => ['key' => $c[0], 'bn' => $c[1], 'en' => $c[2], 'type' => $c[3]], $columns), 'rows' => $rows, 'sums' => $sums];
    }

    private function table(string $table, ?string $day = null): Builder
    {
        return DB::table($table)->where("$table.shop_id", Tenant::id())->when($day, fn ($q) => $q->whereBetween("$table.$day", $day === 'day' ? [$this->from->format('Y-m-d'), $this->to->format('Y-m-d 23:59:59')] : [$this->from, $this->to]));
    }

    private function here(Builder $q, string $table): Builder
    {
        return $q->when($this->branch, fn ($q) => $q->where("$table.branch_id", $this->branch));
    }

    private function salesBy(int $letters): array
    {
        $rows = $this->here($this->table('sales', 'at'), 'sales')->groupByRaw("substr(at, 1, $letters)")->orderByRaw("substr(at, 1, $letters)")
            ->selectRaw("substr(at, 1, $letters) as day, count(*) as bills, sum(subtotal - discount) as net, sum(vat) as vat, sum(refunded) as refunded, sum(due) as due, sum(profit) as profit")->get();

        return [[['day', $letters === 10 ? 'তারিখ' : 'মাস', $letters === 10 ? 'Day' : 'Month', 'date'], ['bills', 'মেমো', 'Bills', 'number'], ['net', 'বিক্রি', 'Sales', 'money'], ['vat', 'ভ্যাট', 'VAT', 'money'], ['refunded', 'ফেরত', 'Returned', 'money'], ['due', 'বাকি বা কিস্তি', 'On credit', 'money'], ['profit', 'লাভ', 'Profit', 'money', true]], $rows];
    }

    private function daily(): array
    {
        return $this->salesBy(10);
    }

    private function monthly(): array
    {
        return $this->salesBy(7);
    }

    /** @return array<string, int> */
    private function book(string $column = 'money'): array
    {
        return $this->here($this->table('entries', 'day'), 'entries')->groupBy('kind')->selectRaw("kind, sum($column) as total")->pluck('total', 'kind')->map(fn ($sum): int => (int) $sum)->all();
    }

    private function profit(): array
    {
        $sales = $this->here($this->table('sales', 'at'), 'sales');
        $repairs = $this->here($this->table('repairs', 'moved_at'), 'repairs')->where('state', 'delivered')->selectRaw('sum(service + parts_price - discount - parts_cost) as net, sum(commission) as share')->first();
        $book = $this->book();
        $charge = $this->book('owed')['loan_charge'] ?? 0;
        $rows = [
            ['what' => 'বিক্রির লাভ', 'amount' => (int) (clone $sales)->sum('profit')], ['what' => 'রিপেয়ারের লাভ', 'amount' => (int) $repairs->net], ['what' => 'কিস্তির সার্ভিস চার্জ', 'amount' => $charge], ['what' => 'বিলম্ব ফি', 'amount' => $book['late_fee'] ?? 0],
            ['what' => 'ডিলার ও ব্র্যান্ডের ইনসেনটিভ', 'amount' => (int) $this->table('dealer_claims')->where('state', 'received')->whereBetween('updated_at', [$this->from, $this->to])->sum('amount')],
            ['what' => 'দোকান খরচ', 'amount' => $book['expense'] ?? 0], ['what' => 'বেতন ও কমিশন দেওয়া', 'amount' => $book['salary'] ?? 0], ['what' => 'ক্যাশ কম-বেশি', 'amount' => $book['over_short'] ?? 0],
        ];

        return [[['what', 'খাত', 'Item', 'text'], ['amount', 'টাকা', 'Amount', 'money']], $rows];
    }

    private const KINDS = ['sale' => 'বিক্রি', 'return' => 'বিক্রি ফেরত', 'instalment' => 'কিস্তি আদায়', 'late_fee' => 'বিলম্ব ফি', 'collect' => 'বাকি আদায়', 'repair' => 'রিপেয়ার', 'purchase' => 'মাল কেনা', 'used_buy' => 'পুরোনো ফোন কেনা', 'unit_cost' => 'ফোনের মেরামত', 'pay' => 'ডিলারকে দেওয়া', 'expense' => 'দোকান খরচ', 'salary' => 'বেতন',
        'owner' => 'মালিকের টাকা', 'opening' => 'শুরুর টাকা', 'over_short' => 'ক্যাশ কম-বেশি', 'dealer_claim' => 'ডিলারের পাওনা আদায়'];

    private function cash(): array
    {
        $rows = $this->here($this->table('entries', 'day'), 'entries')->whereNotNull('account')->where('kind', '!=', 'move')->when(! Tenant::member()->can('cost'), fn ($q) => $q->whereNotIn('kind', Feed::COST_KINDS))->groupBy('kind')
            ->selectRaw('kind, sum(case when money > 0 then money else 0 end) as came, sum(case when money < 0 then -money else 0 end) as went, sum(money) as net')->get()->map(fn (object $r): array => ['what' => self::KINDS[$r->kind] ?? $r->kind] + (array) $r);

        return [[['what', 'খাত', 'Item', 'text'], ['came', 'ঢুকেছে', 'In', 'money'], ['went', 'বেরিয়েছে', 'Out', 'money'], ['net', 'রইল', 'Net', 'money']], $rows];
    }

    private function expenses(): array
    {
        $names = ['rent' => 'ভাড়া', 'power' => 'বিদ্যুৎ', 'food' => 'নাস্তা', 'transport' => 'যাতায়াত', 'repair' => 'মেরামত', 'packing' => 'প্যাকিং', 'ads' => 'প্রচার', 'net' => 'ইন্টারনেট ও ফোন', 'tax' => 'ট্যাক্স ও লাইসেন্স', 'other' => 'অন্যান্য'];
        $rows = $this->here($this->table('entries', 'day'), 'entries')->where('kind', 'expense')->orderBy('day')->get()->map(fn (object $e): array => ['day' => substr($e->day, 0, 10), 'what' => $names[substr((string) $e->ref, 8)] ?? '-', 'text' => $e->text, 'amount' => -$e->money]);

        return [[['day', 'তারিখ', 'Day', 'date'], ['what', 'খাত', 'Item', 'text'], ['text', 'বিবরণ', 'Note', 'text'], ['amount', 'টাকা', 'Amount', 'money']], $rows];
    }

    private function sold(): Builder
    {
        return $this->here($this->table('sales', 'at'), 'sales')->join('sale_items as i', 'i.sale_id', '=', 'sales.id')->join('products as p', 'p.id', '=', 'i.product_id');
    }

    private static function title(object $p): string
    {
        return trim(implode(' ', array_filter([$p->brand, $p->model, $p->ram && $p->rom ? "$p->ram/$p->rom" : ($p->rom ?? $p->ram)])));
    }

    private function models(): array
    {
        // Prices of the lines, less their share of the discount of the bill.
        $rows = $this->sold()->groupBy('p.brand', 'p.model', 'p.ram', 'p.rom')->selectRaw('p.brand, p.model, p.ram, p.rom, sum(i.qty - i.returned) as pieces, sum(case when sales.subtotal > 0 then (i.price * (i.qty - i.returned)) * (sales.subtotal - sales.discount) * 1.0 / sales.subtotal else 0 end) as net, sum(i.cost * (i.qty - i.returned) * 1.0 / i.qty) as cost')
            ->orderByDesc('pieces')->limit(500)->get()->filter(fn (object $r): bool => $r->pieces > 0)->map(fn (object $r): array => ['model' => self::title($r), 'pieces' => (int) $r->pieces, 'net' => (int) round($r->net), 'profit' => (int) round($r->net - $r->cost), 'each' => (int) round(($r->net - $r->cost) / $r->pieces)]);

        return [[['model', 'মডেল', 'Model', 'text'], ['pieces', 'কয়টি', 'Pieces', 'number'], ['net', 'বিক্রি', 'Sales', 'money'], ['profit', 'লাভ', 'Profit', 'money', true], ['each', 'প্রতিটিতে লাভ', 'Profit each', 'rate', true]], $rows];
    }

    private function claims(): array
    {
        $claims = $this->table('claims', 'created_at')->join('products as p', 'p.id', '=', 'claims.product_id')->groupBy('p.brand', 'p.model')->selectRaw('p.brand, p.model, count(*) as claims')->get();
        $sold = $this->table('sale_items', 'created_at')->join('products as p', 'p.id', '=', 'sale_items.product_id')->groupBy('p.brand', 'p.model')->selectRaw('p.brand, p.model, sum(sale_items.qty) as pieces')->get()->keyBy(fn (object $r): string => "$r->brand|$r->model");
        $rows = $claims->map(fn (object $r): array => ['brand' => $r->brand, 'model' => $r->model, 'claims' => (int) $r->claims, 'pieces' => $n = (int) ($sold["$r->brand|$r->model"]->pieces ?? 0), 'share' => $n > 0 ? round($r->claims * 100 / $n, 1) : null])->sortByDesc('claims');

        return [[['brand', 'ব্র্যান্ড', 'Brand', 'text'], ['model', 'মডেল', 'Model', 'text'], ['claims', 'ক্লেইম', 'Claims', 'number'], ['pieces', 'বিক্রি', 'Sold', 'number'], ['share', 'হার', 'Share', 'percent']], $rows];
    }

    private function dealers(): array
    {
        $claims = $this->table('claims', 'created_at')->whereNotNull('dealer_id')->groupBy('dealer_id')->selectRaw('dealer_id, count(*) as n')->pluck('n', 'dealer_id');
        $waits = $this->table('dealer_claims')->where('state', 'waiting')->groupBy('party_id')->selectRaw('party_id, sum(amount) as total')->pluck('total', 'party_id');
        $pieces = $this->table('purchase_lines')->join('purchases as b', 'b.id', '=', 'purchase_lines.purchase_id')->whereBetween('b.day', [$this->from->format('Y-m-d'), $this->to->format('Y-m-d 23:59:59')])->groupBy('b.party_id')->selectRaw('b.party_id, sum(purchase_lines.qty) as n')->pluck('n', 'party_id');
        $bought = $this->table('purchases', 'day')->groupBy('party_id')->selectRaw('party_id, sum(total) as total')->pluck('total', 'party_id');
        $rows = $this->table('parties')->where('kind', 'dealer')->orderBy('name')->get()->map(fn (object $p): array => ['name' => $p->name, 'bought' => (int) ($bought[$p->id] ?? 0), 'pieces' => $n = (int) ($pieces[$p->id] ?? 0), 'claims' => $c = (int) ($claims[$p->id] ?? 0), 'share' => $n > 0 ? round($c * 100 / $n, 1) : null, 'owed' => -$p->due, 'waits' => (int) ($waits[$p->id] ?? 0)])
            ->filter(fn (array $r): bool => $r['bought'] || $r['owed'] || $r['waits'] || $r['claims']);

        return [[['name', 'ডিলার', 'Dealer', 'text'], ['bought', 'কেনা', 'Bought', 'money'], ['pieces', 'কয়টি', 'Pieces', 'number'], ['claims', 'ক্লেইম', 'Claims', 'number'], ['share', 'ক্লেইমের হার', 'Claim rate', 'percent'], ['owed', 'ডিলার পাবে', 'We owe', 'money'], ['waits', 'ডিলারের কাছে পাওনা', 'They owe', 'money']], $rows];
    }

    private function prices(): array
    {
        $rows = $this->table('purchase_lines')->join('purchases as b', 'b.id', '=', 'purchase_lines.purchase_id')->join('products as p', 'p.id', '=', 'purchase_lines.product_id')->join('parties as d', 'd.id', '=', 'b.party_id')->whereBetween('b.day', [$this->from->format('Y-m-d'), $this->to->format('Y-m-d 23:59:59')])
            ->groupBy('p.brand', 'p.model', 'p.ram', 'p.rom', 'd.name')->selectRaw('p.brand, p.model, p.ram, p.rom, d.name as dealer, sum(purchase_lines.qty) as pieces, min(purchase_lines.cost) as least, sum(purchase_lines.cost * purchase_lines.qty) * 1.0 / sum(purchase_lines.qty) as average, max(b.day) as last')->get()
            ->map(fn (object $r): array => ['model' => self::title($r), 'dealer' => $r->dealer, 'pieces' => (int) $r->pieces, 'least' => (int) $r->least, 'average' => (int) round($r->average), 'last' => substr($r->last, 0, 10)])->sortBy([['model', 'asc'], ['average', 'asc']]);

        return [[['model', 'মডেল', 'Model', 'text'], ['dealer', 'ডিলার', 'Dealer', 'text'], ['pieces', 'কয়টি', 'Pieces', 'number'], ['least', 'সবচেয়ে কম', 'Lowest', 'rate'], ['average', 'গড় দাম', 'Average', 'rate'], ['last', 'শেষ কেনা', 'Last bought', 'date']], $rows];
    }

    private function staff(): array
    {
        $rows = $this->here($this->table('sales', 'at'), 'sales')->leftJoin('members as m', 'm.id', '=', 'sales.member_id')->groupBy('m.id', 'm.name')->selectRaw('m.name, count(*) as bills, sum(subtotal - discount - refunded) as net, sum(profit) as profit, sum(commission) as commission')->orderByDesc('net')->get();

        return [[['name', 'নাম', 'Name', 'text'], ['bills', 'মেমো', 'Bills', 'number'], ['net', 'বিক্রি', 'Sales', 'money'], ['profit', 'লাভ', 'Profit', 'money', true], ['commission', 'কমিশন', 'Commission', 'money']], $rows];
    }

    private function technicians(): array
    {
        $rows = $this->here($this->table('repairs', 'moved_at'), 'repairs')->where('repairs.state', 'delivered')->leftJoin('members as m', 'm.id', '=', 'repairs.technician_id')->groupBy('m.id', 'm.name')
            ->selectRaw('m.name, count(*) as jobs, sum(service + parts_price - discount) as bill, sum(service + parts_price - discount - parts_cost - commission) as profit, sum(commission) as commission')->get()->map(fn (object $r): array => ['name' => $r->name ?? 'ঠিক করা নেই'] + (array) $r);

        return [[['name', 'টেকনিশিয়ান', 'Technician', 'text'], ['jobs', 'কাজ', 'Jobs', 'number'], ['bill', 'বিল', 'Bill', 'money'], ['profit', 'নিট লাভ', 'Net profit', 'money', true], ['commission', 'কমিশন', 'Commission', 'money']], $rows];
    }

    /** @return Collection<int, Unit> */
    private function inStock(): Collection
    {
        return Unit::where('status', 'in_stock')->when($this->branch, fn ($q) => $q->where('branch_id', $this->branch))->orderBy('came_on')->get();
    }

    private function dead(): array
    {
        $names = Product::get()->keyBy('id');
        $rows = $this->inStock()->map(fn (Unit $u): array => ['model' => $names[$u->product_id]->title(), 'number' => $u->numbers()[0] ?? '', 'came' => $u->came_on->format('Y-m-d'), 'days' => (int) $u->came_on->diffInDays(today()), 'price' => $u->price ?? $names[$u->product_id]->price, 'cost' => $u->realCost()])->filter(fn (array $r): bool => $r['days'] >= 30);

        return [[['model', 'মডেল', 'Model', 'text'], ['number', 'IMEI/সিরিয়াল', 'IMEI/serial', 'code'], ['came', 'এসেছে', 'Came', 'date'], ['days', 'কত দিন', 'Days', 'count'], ['price', 'বিক্রির দাম', 'Price', 'money'], ['cost', 'আটকে আছে', 'Tied up', 'money', true]], $rows];
    }

    private function stock(): array
    {
        $units = $this->inStock()->groupBy('product_id');
        $counts = DB::table('stocks')->where('shop_id', Tenant::id())->when($this->branch, fn ($q) => $q->where('branch_id', $this->branch))->groupBy('product_id')->selectRaw('product_id, sum(qty) as n')->pluck('n', 'product_id');
        $rows = Product::orderBy('brand')->orderBy('model')->get()->map(function (Product $p) use ($units, $counts): array {
            $of = $units[$p->id] ?? collect();
            $n = $p->track === 'serial' ? $of->count() : (int) ($counts[$p->id] ?? 0);

            return ['model' => $p->title(), 'pieces' => $n, 'cost' => $p->track === 'serial' ? $of->sum(fn (Unit $u): int => $u->realCost()) : $n * $p->avg_cost, 'worth' => $p->track === 'serial' ? $of->sum(fn (Unit $u): int => $u->price ?? $p->price) : $n * $p->price];
        })->filter(fn (array $r): bool => $r['pieces'] !== 0);

        return [[['model', 'পণ্য', 'Goods', 'text'], ['pieces', 'কয়টি', 'Pieces', 'number'], ['cost', 'কেনা দাম', 'Cost', 'money', true], ['worth', 'বিক্রির দাম', 'Selling value', 'money']], $rows];
    }

    private function dues(): array
    {
        $rows = $this->table('parties')->where('due', '!=', 0)->when(! Tenant::member()->can('cost'), fn ($q) => $q->where('kind', 'customer'))->orderByDesc('due')->get()->map(fn (object $p): array => ['name' => $p->name, 'phone' => $p->phone, 'kind' => $p->kind === 'dealer' ? 'ডিলার' : 'কাস্টমার', 'due' => $p->due, 'on' => $p->promised_on ? substr($p->promised_on, 0, 10) : null]);

        return [[['name', 'নাম', 'Name', 'text'], ['phone', 'ফোন', 'Phone', 'code'], ['kind', 'কে', 'Kind', 'text'], ['due', 'পাওনা (বিয়োগ মানে দেনা)', 'Owed (minus: we owe)', 'money'], ['on', 'দেওয়ার কথা', 'Promised', 'date']], $rows];
    }

    private function loans(): array
    {
        $rows = $this->table('instalments')->join('loans as l', 'l.id', '=', 'instalments.loan_id')->where('l.state', 'open')->where('instalments.due_on', '<', today()->format('Y-m-d'))->whereColumn('instalments.paid', '<', 'instalments.amount')->orderBy('instalments.due_on')
            ->select('l.no', 'l.buyer', 'instalments.n', 'instalments.due_on', 'instalments.amount', 'instalments.paid')->get()->map(fn (object $r): array => ['no' => $r->no, 'name' => json_decode($r->buyer)->name, 'phone' => json_decode($r->buyer)->phone, 'n' => $r->n, 'on' => $day = substr($r->due_on, 0, 10), 'days' => (int) CarbonImmutable::parse($day)->diffInDays(today()), 'left' => $r->amount - $r->paid]);

        return [[['no', 'চুক্তি', 'Contract', 'code'], ['name', 'ক্রেতা', 'Buyer', 'text'], ['phone', 'ফোন', 'Phone', 'code'], ['n', 'কিস্তি', 'No.', 'count'], ['on', 'তারিখ', 'Due', 'date'], ['days', 'কত দিন দেরি', 'Days late', 'count'], ['left', 'বাকি', 'Open', 'money']], $rows];
    }

    /** @param Collection<int, Unit> $units */
    private function register(Collection $units): array
    {
        $cell = $this->words();

        return $units->values()->map(fn (Unit $u, int $n): array => array_map(fn (array $c) => $cell[$c['key']]($u, $n), array_column($this->columns(), null, 'key')))->all();
    }

    /** @return list<array{key: string, name: string}> the columns the super admin wrote down, without those this product does not know */
    private function columns(): array
    {
        return array_values(array_filter(Platform::neir()['columns'], fn (array $c): bool => isset($this->words()[$c['key']])));
    }

    /** @var array<string, callable>|null */
    private ?array $words = null;

    /** @return array<string, callable> */
    private function words(): array
    {
        $products = $this->words === null ? Product::get()->keyBy('id') : collect();
        $statuses = array_column(Platform::neir()['statuses'], 'bn', 'key');
        $dealers = $this->words === null ? DB::table('parties')->where('shop_id', Tenant::id())->where('kind', 'dealer')->pluck('name', 'id') : collect();
        $sold = $this->words === null ? DB::table('sale_items')->join('sales', 'sales.id', '=', 'sale_items.sale_id')->where('sales.shop_id', Tenant::id())->whereNotNull('sale_items.unit_id')->pluck('sales.at', 'sale_items.unit_id') : collect();

        return $this->words ??= [
            'no' => fn (Unit $u, int $n) => $n + 1, 'model' => fn (Unit $u) => $products[$u->product_id]->title(), 'brand' => fn (Unit $u) => $products[$u->product_id]->brand, 'imei1' => fn (Unit $u) => $u->imei1, 'imei2' => fn (Unit $u) => $u->imei2, 'serial' => fn (Unit $u) => $u->serial,
            'tag' => fn (Unit $u) => ['official' => 'অফিশিয়াল', 'unofficial' => 'আনঅফিশিয়াল', 'used' => 'ব্যবহৃত', 'refurbished' => 'রিফার্বিশড'][$u->tag], 'neir' => fn (Unit $u) => $statuses[$u->neir] ?? $u->neir, 'neir_on' => fn (Unit $u) => $u->neir_on?->format('Y-m-d'),
            'status' => fn (Unit $u) => ['in_stock' => 'স্টকে', 'sold' => 'বিক্রি হয়েছে', 'returned' => 'ফেরত', 'claim' => 'ক্লেইমে', 'transfer' => 'শাখার পথে', 'blacklisted' => 'ব্ল্যাকলিস্টে'][$u->status], 'dealer' => fn (Unit $u) => $dealers[$u->dealer_id] ?? null, 'came_on' => fn (Unit $u) => $u->came_on->format('Y-m-d'),
            'sold_on' => fn (Unit $u) => isset($sold[$u->id]) ? substr($sold[$u->id], 0, 10) : null, 'shop' => fn (Unit $u) => Tenant::shop()->name, 'color' => fn (Unit $u) => $products[$u->product_id]->color,
        ];
    }

    private function phones(): Collection
    {
        return Unit::whereIn('product_id', Product::whereIn('category', Defaults::PHONES)->select('id'))->when($this->branch, fn ($q) => $q->where('branch_id', $this->branch))->orderBy('id')->get();
    }

    private function neir(): array
    {
        $types = ['no' => 'count', 'imei1' => 'code', 'imei2' => 'code', 'serial' => 'code', 'neir_on' => 'date', 'came_on' => 'date', 'sold_on' => 'date'];

        return [array_map(fn (array $c): array => [$c['key'], $c['name'], $c['name'], $types[$c['key']] ?? 'text'], $this->columns()), $this->register($this->phones()->filter(fn (Unit $u): bool => $u->came_on->betweenIncluded($this->from, $this->to)))];
    }

    private function pending(): array
    {
        $names = Product::get()->keyBy('id');
        $rows = $this->phones()->filter(fn (Unit $u): bool => $u->status === 'in_stock' && ! Platform::neirGood($u->neir))->map(fn (Unit $u): array => ['model' => $names[$u->product_id]->title(), 'imei1' => $u->imei1, 'imei2' => $u->imei2, 'neir' => ($this->words()['neir'])($u), 'came' => $u->came_on->format('Y-m-d'), 'days' => (int) $u->came_on->diffInDays(today())]);

        return [[['model', 'মডেল', 'Model', 'text'], ['imei1', 'IMEI 1', 'IMEI 1', 'code'], ['imei2', 'IMEI 2', 'IMEI 2', 'code'], ['neir', 'অবস্থা', 'Status', 'text'], ['came', 'এসেছে', 'Came', 'date'], ['days', 'কত দিন', 'Days', 'count']], $rows];
    }

    private function vat(): array
    {
        $rows = $this->here($this->table('sales', 'at'), 'sales')->where('vat', '>', 0)->orderBy('at')->get()->map(fn (object $s): array => ['day' => substr($s->at, 0, 10), 'no' => $s->no, 'net' => $s->subtotal - $s->discount, 'rate' => (float) $s->vat_rate, 'vat' => $s->vat]);

        return [[['day', 'তারিখ', 'Day', 'date'], ['no', 'মেমো', 'Bill', 'code'], ['net', 'ভ্যাট ছাড়া মূল্য', 'Without VAT', 'money'], ['rate', 'হার', 'Rate', 'percent'], ['vat', 'ভ্যাট', 'VAT', 'money']], $rows];
    }
}
