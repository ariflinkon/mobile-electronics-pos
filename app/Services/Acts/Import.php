<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Party;
use App\Models\Product;
use App\Services\Desk;
use App\Support\Defaults;
use App\Support\In;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Rows of an Excel or CSV file, read on the device. Every row stands for itself: the good ones go in and the others come back with the reason. */
class Import
{
    public function __construct(private readonly Goods $goods, private readonly Accounts $accounts) {}

    /** @param array<string, mixed> $d */
    public function rows(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['kind' => 'required|in:products,stock,customers', 'rows' => 'required|array|min:1|max:300', 'rows.*' => 'array']);
        [$good, $bad] = [0, []];
        foreach ($in['rows'] as $n => $row) {
            try {
                DB::transaction(fn () => match ($in['kind']) {
                    'products' => $this->product($row, $at),
                    'stock' => $this->stock($row, $at),
                    'customers' => $this->customer($row, $at),
                });
                $good++;
            } catch (Throwable $e) {
                $no = Desk::refusal($e) ?? throw $e;
                $bad[] = ['row' => $n, 'bn' => $no->bn, 'en' => $no->en];
            }
        }

        return ['good' => $good, 'bad' => $bad];
    }

    /** The model of a row: the one that is there, or a new one. @param array<string, mixed> $row */
    private function product(array $row, CarbonImmutable $at): Product
    {
        $text = fn (string $key): ?string => blank($row[$key] ?? null) ? null : trim((string) $row[$key]);
        $category = in_array($text('category'), Defaults::CATEGORIES, true) ? $text('category') : 'other';
        $serial = $text('imei1') || $text('serial') || (! isset($row['qty']) && in_array($category, ['phone', 'button', 'tablet', 'watch', 'laptop', 'tv', 'fridge', 'ac', 'washer'], true));
        $data = ['track' => $serial ? 'serial' : 'count', 'category' => $category] + array_map($text, array_combine($keys = ['brand', 'model', 'ram', 'rom', 'color', 'code'], $keys));
        $there = Product::where('is_active', true)->where('track', $data['track'])->where('model', $data['model'])->get()->first(fn (Product $p): bool => [$p->brand, $p->ram, $p->rom, $p->color] === [$data['brand'], $data['ram'], $data['rom'], $data['color']]);
        if ($there) {
            return $there;
        }
        $done = $this->goods->product($data + ['uuid' => (string) Str::uuid(), 'price' => (int) ($row['price'] ?? 0), 'min_price' => isset($row['min_price']) ? (int) $row['min_price'] : null, 'low_at' => isset($row['low_at']) ? (int) $row['low_at'] : null], $at);

        return Product::need($done['product']);
    }

    /** @param array<string, mixed> $row */
    private function stock(array $row, CarbonImmutable $at): void
    {
        $product = $this->product($row, $at);
        $line = ['product' => $product->uuid, 'cost' => (int) ($row['cost'] ?? 0)];
        if ($product->track === 'serial') {
            $line['units'] = [array_filter(['uuid' => (string) Str::uuid(), 'imei1' => $row['imei1'] ?? null, 'imei2' => $row['imei2'] ?? null, 'serial' => $row['serial'] ?? null, 'tag' => $row['tag'] ?? null, 'neir' => $row['neir'] ?? null])];
        } else {
            $line['qty'] = (int) ($row['qty'] ?? 0) ?: throw new Refused('QTY', 'সংখ্যা লেখা নেই।', 'The number of pieces is missing.');
        }
        $this->goods->in(['uuid' => (string) Str::uuid(), 'opening' => true, 'lines' => [$line]], $at);
    }

    /** @param array<string, mixed> $row */
    private function customer(array $row, CarbonImmutable $at): void
    {
        $done = $this->accounts->party(['uuid' => (string) Str::uuid(), 'kind' => 'customer', 'name' => $row['name'] ?? null, 'phone' => isset($row['phone']) ? (string) $row['phone'] : null, 'address' => $row['address'] ?? null], $at);
        $due = (int) ($row['due'] ?? 0);
        $due !== 0 && $this->accounts->opening(['uuid' => (string) Str::uuid(), 'party' => Party::need($done['party'])->uuid, 'amount' => $due], $at);
    }
}
