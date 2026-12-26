<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\Refused;
use App\Http\Controllers\Controller;
use App\Models\File;
use App\Models\Member;
use App\Models\Product;
use App\Models\Repair;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Shop;
use App\Models\Stock;
use App\Models\Unit;
use App\Models\Warranty;
use App\Support\Picture;
use App\Support\Platform;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Pages for customers, opened with a link nobody can guess. No name, no phone of a buyer, no whole IMEI, no buying price ever stands here. */
class PublicController extends Controller
{
    /** @return array<string, mixed> */
    private function face(): array
    {
        $shop = Tenant::shop();
        $prefs = Member::where('role', 'owner')->first()?->prefs ?? [];
        $brand = Platform::brand();

        return ['brand' => $brand, 'look' => ['body' => $prefs['body'] ?? $brand['letters']['body'], 'heading' => $prefs['heading'] ?? $prefs['body'] ?? $brand['letters']['heading']] + ['language' => $shop->setting('language')], 'shop' => ['name' => $shop->name, 'phone' => $shop->phone, 'address' => $shop->address, 'logo' => $shop->logoUrl()]];
    }

    private function by(string $model, string $token): Sale|Repair
    {
        $row = $model::withoutGlobalScopes()->where('token', $token)->first() ?? throw new Refused('NOT_FOUND', 'এই লিংকে কিছু পাওয়া যায়নি।', 'There is nothing at this link.', 404);
        Tenant::use(Shop::findOrFail($row->shop_id));

        return $row;
    }

    private static function masked(?Unit $unit): ?string
    {
        $number = $unit?->numbers()[0] ?? null;

        return $number === null ? null : str_repeat('•', max(0, mb_strlen($number) - 4)).mb_substr($number, -4);
    }

    /** The warranty card. */
    public function warranty(string $token): JsonResponse
    {
        $sale = $this->by(Sale::class, $token);
        $cards = Warranty::where('sale_id', $sale->id)->orderBy('ends_on')->get();

        return response()->json($this->face() + ['no' => $sale->no, 'on' => $sale->at->format('Y-m-d'), 'terms' => Tenant::shop()->setting('memo_terms'), 'items' => SaleItem::where('sale_id', $sale->id)->get()->filter(fn (SaleItem $i): bool => $i->qty > $i->returned)->map(fn (SaleItem $i): array => [
            'name' => $i->name, 'number' => self::masked($i->unit_id ? Unit::find($i->unit_id) : null), 'warranties' => $cards->filter(fn (Warranty $w): bool => $w->unit_id === $i->unit_id && $w->product_id === $i->product_id || ($i->unit_id !== null && $w->unit_id === $i->unit_id))
                ->map(fn (Warranty $w): array => $w->only('kind', 'name') + ['from' => $w->starts_on->format('Y-m-d'), 'to' => $w->ends_on->format('Y-m-d'), 'void' => $w->void_reason !== null])->values()])->values()]);
    }

    /** A repair: where it is, and the question whether the cost is all right. */
    public function repair(string $token): JsonResponse
    {
        $r = $this->by(Repair::class, $token);
        $card = Warranty::where('repair_id', $r->id)->first();

        return response()->json($this->face() + ['no' => $r->no, 'device' => $r->device, 'problem' => $r->problem, 'state' => $r->state, 'due_on' => $r->due_on?->format('Y-m-d'), 'estimate' => $r->estimate, 'agreed' => $r->agreed, 'agreed_at' => $r->agreed_at?->toIso8601String(), 'left' => $r->state === 'ready' ? max(0, $r->total() - $r->paid) : null,
            'log' => array_map(fn (array $l): array => ['state' => $l['state'], 'at' => $l['at']], array_values(array_filter($r->log, fn (array $l): bool => in_array($l['state'], ['in', 'working', 'ready', 'delivered', 'cancelled'], true)))), 'warranty' => $card ? ['from' => $card->starts_on->format('Y-m-d'), 'to' => $card->ends_on->format('Y-m-d')] : null]);
    }

    public function agree(Request $request, string $token): JsonResponse
    {
        $yes = $request->validate(['yes' => 'required|boolean'])['yes'];
        $id = $this->by(Repair::class, $token)->id;
        Tenant::change(function () use ($id, $yes): void {
            $r = Repair::findOrFail($id);
            $r->agreed === 'asked' || throw new Refused('STATE', 'উত্তর আগেই দেওয়া হয়েছে।', 'This was answered already.');
            $r->update(['agreed' => $yes ? 'yes' : 'no', 'agreed_at' => now(), 'log' => [...$r->log, ['state' => $yes ? 'yes' : 'no', 'at' => now()->toIso8601String(), 'note' => 'কাস্টমার লিংক থেকে', 'by' => null]]]);
        });

        return $this->repair($token);
    }

    /** The price list of a shop, as the stock is now. */
    public function catalogue(string $slug): JsonResponse
    {
        $shop = Shop::where('slug', $slug)->first();
        ($shop?->setting('catalog')['on'] ?? false) && $shop->isRunning() || throw new Refused('NOT_FOUND', 'এই দোকানের ক্যাটালগ চালু নেই।', 'The price list of this shop is not open.', 404);
        Tenant::use($shop);
        $rules = $shop->setting('catalog');
        $units = Unit::where('status', 'in_stock')->whereNull('missing_at')->get()->groupBy('product_id');
        $counts = Stock::where('qty', '>', 0)->pluck('product_id')->flip();
        $products = Product::where('is_public', true)->where('is_active', true)->orderBy('category')->orderBy('brand')->orderBy('model')->get()->filter(fn (Product $p): bool => isset($units[$p->id]) || isset($counts[$p->id]));
        $photos = File::where(['subject' => 'product', 'kind' => 'photo'])->whereIn('subject_uuid', $products->pluck('uuid'))->orderBy('id')->pluck('uuid', 'subject_uuid');

        return response()->json($this->face() + ['text' => $rules['text'] ?? null, 'items' => $products->map(function (Product $p) use ($units, $rules, $photos): array {
            $prices = collect($units[$p->id] ?? [])->map(fn (Unit $u): int => $u->price ?? $p->price)->unique();

            return $p->only('category', 'brand', 'model', 'ram', 'rom', 'color') + ['price' => ($rules['prices'] ?? true) ? ((int) ($prices->min() ?? $p->price) ?: null) : null, 'tags' => collect($units[$p->id] ?? [])->pluck('tag')->unique()->values(), 'photo' => $photos[$p->uuid] ?? null];
        })->values()]);
    }

    /** Only the pictures of goods that stand in an open price list. */
    public function photo(string $slug, string $uuid): Response
    {
        $shop = Shop::where('slug', $slug)->firstOrFail();
        abort_unless((bool) ($shop->setting('catalog')['on'] ?? false), 404);
        Tenant::use($shop);
        $file = File::where(['uuid' => $uuid, 'subject' => 'product', 'kind' => 'photo'])->firstOrFail();
        abort_unless(Product::where('uuid', $file->subject_uuid)->where('is_public', true)->exists(), 404);

        return response(Picture::unlock($file->path()), 200, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff']);
    }
}
