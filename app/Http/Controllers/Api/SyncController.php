<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\Refused;
use App\Http\Controllers\Controller;
use App\Models\Party;
use App\Models\Report;
use App\Models\Sale;
use App\Models\Unit;
use App\Services\Btrc;
use App\Services\Desk;
use App\Services\Feed;
use App\Services\Pieces;
use App\Services\Reports;
use App\Support\Imei;
use App\Support\Phone;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The two ways between a device and the shop: what it did, and what changed. Besides them only what is too old or too big to keep on a phone. */
class SyncController extends Controller
{
    public function __construct(private readonly Feed $feed) {}

    /** The app sends what it did, in order. An answer for each: done, or why not. */
    public function acts(Request $request, Desk $desk): JsonResponse
    {
        $data = $request->validate(['acts' => 'required|array|min:1|max:50', 'acts.*.uuid' => 'required|uuid', 'acts.*.type' => 'required|string|max:40', 'acts.*.data' => 'present|array', 'acts.*.at' => 'nullable|date', 'acts.*.offline' => 'nullable|boolean', 'since' => 'nullable|integer|min:0', 'stamp' => 'nullable|string|max:20', 'boot' => 'nullable|string|max:40']);
        // Read whole: the rules of each act look at its data.
        $results = array_map(fn (int $n): array => $desk->run(['data' => (array) $request->input("acts.$n.data")] + $data['acts'][$n]), array_keys($data['acts']));
        $request->attributes->get('device')?->forceFill(['synced_at' => now()])->saveQuietly();

        return response()->json(['results' => $results] + $this->news($request));
    }

    public function feed(Request $request): JsonResponse
    {
        $request->validate(['since' => 'nullable|integer|min:0', 'stamp' => 'nullable|string|max:20', 'boot' => 'nullable|string|max:40']);
        $device = $request->attributes->get('device');
        $device && ! $device->synced_at?->gt(now()->subMinutes(5)) && $device->forceFill(['synced_at' => now()])->saveQuietly();

        return response()->json($this->news($request));
    }

    /** @return array<string, mixed> */
    private function news(Request $request): array
    {
        Tenant::shop()->refresh();
        Tenant::member()->refresh();
        $boot = SessionController::boot($request);
        $mark = md5(json_encode($boot));

        return ['feed' => $this->feed->since((int) $request->input('since', 0), $request->input('stamp')), 'boot' => $mark === $request->input('boot') ? null : $boot + ['mark' => $mark], 'now' => now()->toIso8601String()];
    }

    /** A memo number, a phone, an IMEI or the QR of a memo that is not on the device any more. */
    public function find(Request $request): JsonResponse
    {
        $this->office();
        $text = trim($request->validate(['q' => 'required|string|min:3|max:120'])['q']);
        if ($unit = Pieces::find($text)) {
            return response()->json(['tables' => $this->feed->unit($unit), 'unit' => $unit->uuid]);
        }
        $phone = Phone::clean($text);
        $sales = Sale::query()->where(fn ($q) => $q->where('no', $text)->orWhere('token', $text)->when($phone, fn ($q) => $q->orWhereIn('party_id', Party::where('phone', $phone)->select('id'))))->latest('id')->limit(30)->pluck('id')->all();

        return response()->json(['tables' => $this->feed->sales($sales)]);
    }

    public function unit(string $uuid): JsonResponse
    {
        $this->office();

        return response()->json(['tables' => $this->feed->unit(Unit::need($uuid))]);
    }

    public function sale(string $uuid): JsonResponse
    {
        $this->office();

        return response()->json(['tables' => $this->feed->sales([Sale::need($uuid)->id])]);
    }

    public function party(string $uuid): JsonResponse
    {
        $this->office();
        $party = Party::need($uuid);
        $party->kind === 'dealer' && ! Tenant::member()->can('cost') && throw new Refused('NOT_ALLOWED', 'ডিলারের হিসাব দেখার অনুমতি নেই।', 'You may not see the account of a dealer.', 403);

        return response()->json(['tables' => $this->feed->party($party)]);
    }

    private function office(): void
    {
        Tenant::member()->hasRole('collector') && throw new Refused('NOT_ALLOWED', 'এই তথ্য দেখার অনুমতি নেই।', 'You may not see this.', 403);
    }

    /** Whether any shop reported this phone. Only the number and the day are told. */
    public function reported(string $number): JsonResponse
    {
        $report = Report::where('number', Imei::clean($number))->where('state', 'approved')->first();

        return response()->json(['reported' => $report !== null, 'on' => $report?->gd_on->format('Y-m-d')]);
    }

    /** The reports this shop sent. */
    public function reports(): JsonResponse
    {
        return response()->json(['reports' => Report::where('shop_id', Tenant::id())->latest('id')->get()->map(fn (Report $r): array => ['id' => $r->uuid] + $r->only('number', 'gd_no', 'state') + ['gd_on' => $r->gd_on->format('Y-m-d')])]);
    }

    public function neir(string $number, Btrc $btrc): JsonResponse
    {
        return response()->json($btrc->ask(Imei::need($number)));
    }

    public function report(Request $request, string $name, Reports $reports): JsonResponse
    {
        Tenant::member()->can('reports') || throw new Refused('NOT_ALLOWED', 'রিপোর্ট দেখার অনুমতি নেই।', 'You may not see reports.', 403);
        $data = $request->validate(['from' => 'required|date_format:Y-m-d', 'to' => 'required|date_format:Y-m-d|after_or_equal:from']);

        return response()->json($reports->make($name, $data['from'], $data['to'], Tenant::seen()));
    }
}
