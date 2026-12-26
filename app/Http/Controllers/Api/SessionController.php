<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\Refused;
use App\Http\Controllers\Controller;
use App\Models\Device;
use App\Models\Shop;
use App\Models\SourcedList;
use App\Services\Doors;
use App\Services\Drive;
use App\Services\Hub;
use App\Services\Reports;
use App\Support\Defaults;
use App\Support\Look;
use App\Support\Platform;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Who is here, what the app needs to start, and the PIN door. */
class SessionController extends Controller
{
    public function __construct(private readonly Doors $doors, private readonly Hub $hub) {}

    /** For the door: the brand, and the people of this device when it is known. */
    public function door(Request $request): JsonResponse
    {
        $device = $this->doors->device($request);

        return response()->json(['brand' => Platform::brand(), 'device' => $device ? $this->face($device) : null]);
    }

    /** @return array<string, mixed> */
    private function face(Device $device): array
    {
        return ['name' => $device->name, 'shop' => Tenant::shop()->name, 'logo' => Tenant::shop()->logoUrl(), 'people' => Doors::people($device)->map(fn ($m): array => ['id' => $m->uuid, 'name' => $m->name, 'role' => $m->role])];
    }

    /** Lets this device in with the code the owner made. */
    public function join(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => 'required|string|max:40']);
        $device = Device::withoutGlobalScopes()->where('join_code', Doors::hash(strtoupper(trim($data['code']))))->where('join_until', '>', now())->first()
            ?? throw new Refused('JOIN', 'কোডটি ঠিক নেই বা মেয়াদ শেষ। মালিকের কাছ থেকে নতুন কোড নিন।', 'The code is wrong or too old. Ask the owner for a new one.');
        Tenant::use(Shop::findOrFail($device->shop_id));
        $key = Str::random(48);
        $device->update(['token' => Doors::hash($key), 'join_code' => null, 'join_until' => null, 'seen_at' => now()]);

        return $this->withKey($request, Doors::DEVICE, $key, 60 * 24 * 365, ['device' => $this->face($device)]);
    }

    public function pin(Request $request): JsonResponse
    {
        $device = $this->doors->device($request) ?? throw new Refused('DEVICE', 'এই ডিভাইস এখনো যুক্ত করা হয়নি।', 'This device has not been let in yet.', 401);
        $data = $request->validate(['member' => 'required|uuid', 'pin' => 'required|digits_between:4,6']);
        [, $key] = $this->doors->open($this->doors->pin($device, $data['member'], $data['pin']), $request, $device, true);

        return $this->withKey($request, Doors::KEY, $key, 60 * 24 * 30, ['ok' => true]);
    }

    /** The phone app comes back from the browser with its code. Only the app gets keys this way, never a browser. */
    public function enter(Request $request): JsonResponse
    {
        abort_unless($request->header('X-Gadget-App') === '1', 404);
        $data = $request->validate(['code' => 'required|string|size:48', 'secret' => 'required|string|between:43,128']);
        [, $key] = $this->doors->open($this->doors->redeem($data['code'], $data['secret']), $request);

        return $this->withKey($request, Doors::KEY, $key, 60 * 24 * 60, ['ok' => true]);
    }

    /** The phone or browser of the owner becomes a device of the shop, once. */
    public function device(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => 'required|string|max:80']);
        if ($request->attributes->get('device')) {
            return response()->json(['ok' => true]);
        }
        Tenant::member()->role === 'owner' || throw new Refused('DEVICE', 'মালিকের কাছ থেকে কোড নিয়ে এই ডিভাইস যুক্ত করুন।', 'Let this device in with a code of the owner.', 403);
        [$device, $key] = DB::transaction(fn (): array => $this->doors->enrol($data['name'], null));
        $request->attributes->get('login')->update(['device_id' => $device->id]);

        return $this->withKey($request, Doors::DEVICE, $key, 60 * 24 * 365, ['ok' => true]);
    }

    public function leave(Request $request): JsonResponse
    {
        $login = $request->attributes->get('login');
        $member = Tenant::member();
        $login->delete();
        Cookie::queue(Cookie::forget(Doors::KEY, $this->path()));

        // Somebody who came from the shop's sign-in is signed out there too, or one click would open the shop again.
        return response()->json(['next' => $member->hub_user_id && $this->hub->ready() && ! $login->by_pin ? $this->hub->closeUrl($member->hub_user_id) : null]);
    }

    /** What the app has to know besides the rows of the shop. It is part of every feed when it changed. @return array<string, mixed> */
    public static function boot(Request $request): array
    {
        [$shop, $me, $device] = [Tenant::shop(), Tenant::member(), $request->attributes->get('device')];
        $access = $shop->access ?? [];
        $may = array_values(array_filter(array_keys($me::RIGHTS), $me->can(...)));
        $settings = array_replace(Defaults::SETTINGS, array_intersect_key($shop->settings ?? [], Defaults::SETTINGS));
        $allowed = Platform::allowed($shop);
        $rules = Platform::rules();
        $lock = $rules['lock_on'] && in_array($me->role, ['owner', 'manager'], true);
        // Letters: what this person chose, or the owner, or the admin.
        $owner = $me->role === 'owner' ? $me : $me->newQuery()->where('role', 'owner')->first();
        $prefs = array_replace($owner?->prefs ?? [], $me->prefs ?? []);
        $brand = Platform::brand();

        return [
            'me' => ['id' => $me->uuid, 'name' => $me->name, 'role' => $me->role, 'branch' => $me->branch->uuid, 'may' => $may, 'has_pin' => $me->pin !== null, 'by_pin' => $request->attributes->get('login')->by_pin],
            'device' => $device?->only('name', 'prefix'), 'brand' => $brand, 'base' => rtrim(url('/'), '/'),
            'look' => ['body' => $prefs['body'] ?? $brand['letters']['body'], 'heading' => $prefs['heading'] ?? $prefs['body'] ?? $brand['letters']['heading'], 'size' => $me->prefs['size'] ?? 'normal', 'language' => $me->prefs['language'] ?? $settings['language'], 'own' => (bool) array_intersect_key($me->prefs ?? [], ['body' => 1, 'heading' => 1])],
            'fonts' => array_map(fn (array $f): array => ['name' => $f['name'], 'heading' => $f['heading'] ?? false], Look::fonts()),
            'shop' => ['name' => $shop->name, 'phone' => $shop->phone, 'address' => $shop->address, 'logo' => $shop->logoUrl(), 'slug' => $shop->slug, 'settings' => $settings],
            'running' => $shop->isRunning(), 'suspended' => $shop->suspended_reason !== null, 'web' => $shop->runsOn('web'), 'app' => $shop->runsOn('android'),
            'package' => ['name' => $access['plan_name'] ?? null, 'trial' => $access['trial'] ?? false, 'status' => $access['status'] ?? null, 'ends_at' => isset($access['ends_at']) ? date('c', $access['ends_at']) : null, 'url' => app(Hub::class)->page('plans')],
            'neir' => Platform::neir(), 'words' => ['deed' => $rules['deed_text'], 'loan' => $rules['loan_text'], 'lock' => $lock ? $rules['lock_text'] : null, 'messages' => array_replace(Defaults::TEXTS, array_filter($settings['texts']))], 'texts' => Defaults::TEXTS, 'lock' => (bool) $lock,
            'centers' => SourcedList::whereNotNull('approved_at')->whereNull('withdrawn_at')->where('starts_on', '<=', today()->format('Y-m-d 23:59:59'))->orderByDesc('version')->get()->unique('code')->flatMap(fn (SourcedList $l): array => $l->rows)->values()->all(),
            'share' => isset($allowed['share']), 'auto' => array_values(array_diff(array_keys($allowed), ['share'])), 'support' => $rules['support_whatsapp'], 'reports' => $me->can('reports') ? array_map(fn (string $n): array => [$n, ...Reports::ALL[$n]], Reports::names()) : [],
            'backup_at' => $shop->backup_at?->toIso8601String(), 'drive' => $me->role === 'owner' && Drive::ready() ? ['on' => $shop->drive !== null, 'last' => $shop->drive['last'] ?? null, 'problem' => $shop->drive['problem'] ?? null] : null,
        ];
    }

    /** A phone app keeps the key itself; a browser gets a cookie that scripts cannot read. @param array<string, mixed> $body */
    private function withKey(Request $request, string $name, string $key, int $minutes, array $body): JsonResponse
    {
        if ($request->header('X-Gadget-App') === '1') {
            return response()->json($body + ['key' => $key]);
        }

        return response()->json($body)->withCookie(cookie($name, $key, $minutes, $this->path(), null, null, true, false, 'lax'));
    }

    private function path(): string
    {
        return parse_url((string) config('app.url'), PHP_URL_PATH) ?: '/';
    }
}
