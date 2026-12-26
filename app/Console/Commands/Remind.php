<?php

namespace App\Console\Commands;

use App\Models\Instalment;
use App\Models\Message;
use App\Models\Party;
use App\Models\Shop;
use App\Models\Warranty;
use App\Services\Messenger;
use App\Support\Money;
use App\Support\Platform;
use App\Support\Tenant;
use Illuminate\Console\Command;

/** Once a day, only for shops that have an automatic channel. Everybody else finds the same people in the list "messages of today" of the app. */
class Remind extends Command
{
    protected $signature = 'gadget:remind';

    protected $description = 'Writes the automatic reminders of today';

    public function handle(Messenger $messenger): int
    {
        if (! collect(Platform::channels())->except('share')->contains(fn (array $channel): bool => $channel['mode'] !== 'off')) {
            return self::SUCCESS;
        }
        foreach (Shop::cursor() as $shop) {
            if ($shop->isRunning() && array_diff(array_keys(Platform::allowed($shop)), ['share']) !== []) {
                Tenant::for($shop, fn () => $this->shop($shop, $messenger));
            }
        }

        return self::SUCCESS;
    }

    private function shop(Shop $shop, Messenger $messenger): void
    {
        $tell = function (string $event, ?string $phone, array $values, string $ref) use ($messenger): void {
            // The same reminder not again within a week.
            Message::where(['event' => $event, 'ref' => $ref])->where('created_at', '>', now()->subDays(7))->exists() || $messenger->auto($event, $phone, $values, $ref);
        };
        $parts = Instalment::join('loans as l', 'l.id', '=', 'instalments.loan_id')->where('l.state', 'open')->whereColumn('instalments.paid', '<', 'instalments.amount')->where('instalments.due_on', '<=', today()->addDay()->format('Y-m-d 23:59:59'))->select('instalments.*', 'l.buyer', 'l.uuid as loan')->orderBy('instalments.due_on')->get()->unique('loan_id');
        foreach ($parts as $i) {
            $buyer = json_decode($i->buyer, true);
            $tell($i->due_on->isBefore(today()) ? 'loan_late' : 'loan_soon', $buyer['phone'], ['name' => $buyer['name'], 'amount' => Money::taka($i->amount - $i->paid), 'day' => Money::day($i->due_on)], "loan:$i->loan");
        }
        foreach (Party::where('kind', 'customer')->where('promised_on', '<=', today()->format('Y-m-d 23:59:59'))->where('due', '>', 0)->get() as $p) {
            $tell('due', $p->phone, ['name' => $p->name, 'amount' => Money::taka($p->due)], "party:$p->uuid");
        }
        $ends = today()->addDays((int) $shop->setting('warranty_notice'))->format('Y-m-d');
        $cards = Warranty::join('sales as s', 's.id', '=', 'warranties.sale_id')->join('parties as p', 'p.id', '=', 's.party_id')->join('products as g', 'g.id', '=', 'warranties.product_id')->whereNull('void_reason')->where('ends_on', '>=', $ends)->where('ends_on', '<=', "$ends 23:59:59")
            ->select('warranties.*', 'p.name as buyer', 'p.phone', 'g.brand', 'g.model')->get();
        foreach ($cards as $w) {
            $tell('warranty', $w->phone, ['name' => $w->buyer, 'model' => trim("$w->brand $w->model"), 'kind' => ['replacement' => 'রিপ্লেসমেন্ট', 'brand' => 'ব্র্যান্ড', 'shop' => 'দোকানের', 'part' => $w->name ?? 'পার্টস'][$w->kind] ?? '', 'day' => Money::day($w->ends_on)], "warranty:$w->uuid");
        }
    }
}
