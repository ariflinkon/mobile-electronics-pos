<?php

namespace App\Http\Controllers\Hub;

use App\Http\Controllers\Controller;
use App\Models\Device;
use App\Models\File;
use App\Models\Member;
use App\Models\Objection;
use App\Models\Report;
use App\Models\Shop;
use App\Models\SourcedList;
use App\Services\Hub;
use App\Support\Defaults;
use App\Support\Phone;
use App\Support\Picture;
use App\Support\Platform;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** The other pages of the admin of the shop: overview, customers, settings and the lists with a source. It never shows the accounts of a customer. */
class AdminController extends Controller
{
    /** Service centres of the brands. Nothing is there from the start: an address nobody has checked would send people the wrong way. */
    private const KINDS = ['center' => ['name' => 'Service centres', 'help' => 'One line for each centre. Shops find them on the page Service centres, and can add their own.', 'columns' => ['brand', 'name', 'address', 'phone'], 'must' => ['brand', 'name', 'address']]];

    private const SECRETS = ['btrc_key', 'drive_secret'];

    private static function state(Shop $b): string
    {
        return match (true) {
            $b->suspended_reason !== null => 'suspended',
            ($b->access['status'] ?? null) === 'grace' => 'grace',
            ($b->access['status'] ?? null) === 'active' => ($b->access['trial'] ?? false) ? 'trial' : 'active',
            default => 'read_only',
        };
    }

    public function overview(): JsonResponse
    {
        $all = Shop::whereNotNull('hub_user_id')->get();
        $since = today()->subDays(13);
        $of = fn (string $table, string $column) => DB::table($table)->where($column, '>=', $since)->selectRaw("date($column) as day, count(*) as n")->groupByRaw("date($column)")->pluck('n', 'day');
        [$new, $entries] = [$of('shops', 'created_at'), $of('entries', 'created_at')];
        $active = $all->filter(fn (Shop $b): bool => (bool) $b->active_at?->gt(now()->subDays(7)))->count();
        $jobs = DB::table('failed_jobs')->count();
        $failed = DB::table('messages')->where('state', 'failed')->where('created_at', '>=', now()->subDay())->count();
        $waits = SourcedList::whereNull('approved_at')->whereNull('withdrawn_at')->count();
        $reports = Report::where('state', 'waiting')->count() + Objection::where('state', 'waiting')->count();

        return response()->json(['states' => $all->countBy(fn (Shop $b): string => self::state($b)), 'facts' => [
            ['Shops', $all->count(), "$active opened it in the last 7 days", null], ['Pieces in stock', DB::table('units')->where('status', 'in_stock')->count(), null, null], ['Sales today', DB::table('sales')->where('at', '>=', today())->count(), null, null],
            ['Entries in the books today', DB::table('entries')->where('created_at', '>=', today())->count(), null, null], ['Pictures kept', round(DB::table('files')->sum('bytes') / 1048576).' MB', null, null],
        ], 'daily' => ['columns' => ['Day', 'New shops', 'Entries'], 'rows' => collect(range(13, 0))->map(fn (int $n): array => [$day = today()->subDays($n)->format('Y-m-d'), (int) ($new[$day] ?? 0), (int) ($entries[$day] ?? 0)])->all()],
            'missing' => array_values(array_filter([$reports ? "$reports reports of stolen phones or objections wait for a decision (page Phone reports)." : null, SourcedList::whereNotNull('approved_at')->whereNull('withdrawn_at')->exists() ? null : 'There is no approved list of service centres yet. Shops add their own meanwhile.', $waits ? "$waits lists wait to be approved." : null])),
            'alarms' => array_values(array_filter([$jobs ? "$jobs jobs failed." : null, $failed ? "$failed messages could not be sent since yesterday." : null]))]);
    }

    // ------------------------------------------------------------------ customers

    public function customers(Request $request): JsonResponse
    {
        $data = $request->validate(['search' => 'nullable|string|max:100', 'state' => 'nullable|in:trial,active,grace,read_only,suspended', 'page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|between:1,100']);
        $all = Shop::whereNotNull('hub_user_id')->when($data['search'] ?? null, function ($q, string $text): void {
            $like = self::like($text);
            $q->where(fn ($q) => $q->where('name', 'like', $like)->orWhere('phone', 'like', $like)->orWhere('access', 'like', $like)->when(ctype_digit($text), fn ($q) => $q->orWhere('hub_user_id', $text)));
        })->orderByDesc('id')->get()->when($data['state'] ?? null, fn ($c, $state) => $c->filter(fn (Shop $b): bool => self::state($b) === $state));

        return response()->json(['total' => $all->count(), 'items' => $all->forPage($data['page'] ?? 1, $data['per_page'] ?? 25)->map(self::one(...))->values()]);
    }

    /** @return array<string, mixed> */
    private static function one(Shop $b): array
    {
        return Tenant::for($b, function () use ($b): array {
            $used = fn (int $n, ?int $most): array => ['used' => $n, 'limit' => $most, 'warn' => $most !== null && $n >= $most * 0.8, 'full' => $most !== null && $n >= $most];
            $room = $b->allows('storage_gb');
            $ends = $b->access['ends_at'] ?? null;

            return ['id' => $b->id, 'name' => $b->name, 'owner' => ['name' => DB::table('members')->where('shop_id', $b->id)->where('role', 'owner')->value('name'), 'geckox_id' => $b->hub_user_id], 'state' => self::state($b), 'suspended_reason' => $b->suspended_reason, 'delete_requested_at' => null,
                'plan_name' => $b->access['plan_name'] ?? null, 'license' => $b->access['license'] ?? null, 'ends_at' => $ends ? date('c', $ends) : null, 'last_active_at' => $b->active_at?->toIso8601String(), 'support_until' => null,
                'usage' => ['branches' => $used(DB::table('branches')->where('shop_id', $b->id)->where('is_active', true)->count(), self::most($b, 'max_branches')), 'users' => $used(Member::where('is_active', true)->count(), self::most($b, 'max_users')), 'devices' => $used(Device::whereNotNull('token')->count(), self::most($b, 'max_devices')),
                    'storage_mb' => $used((int) round(DB::table('files')->where('shop_id', $b->id)->sum('bytes') / 1048576), $room === null ? null : (int) ($room * 1024))]];
        });
    }

    private static function most(Shop $b, string $key): ?int
    {
        $most = $b->allows($key);

        return $most === null ? null : (int) $most;
    }

    private static function find(Request $request): Shop
    {
        return Shop::findOrFail($request->validate(['company' => 'required|integer'])['company']);
    }

    public function customer(Request $request): JsonResponse
    {
        $b = self::find($request);

        return response()->json(self::one($b) + ['checked_at' => $b->access_checked_at?->toIso8601String(), 'created_at' => $b->created_at->toIso8601String(), 'devices' => Tenant::for($b, fn () => Device::with('member')->whereNotNull('token')->orderByDesc('seen_at')->get()
            ->map(fn (Device $d): array => ['id' => $d->id, 'name' => $d->name, 'platform' => $d->member_id ? 'one person' : 'shop', 'app_version' => '', 'user' => ['name' => $d->member?->name ?? 'everybody'], 'last_seen_at' => $d->seen_at?->toIso8601String()])->all())]);
    }

    public function recheck(Request $request, Hub $hub): JsonResponse
    {
        $b = self::find($request);
        $b->update(['access_checked_at' => null]);
        $hub->refresh($b);

        return response()->json(self::one($b->fresh()));
    }

    /** Everything stays readable for them; only new entries stop. */
    public function suspend(Request $request): JsonResponse
    {
        $b = self::find($request);
        $data = $request->validate(['suspend' => 'required|boolean', 'reason' => 'nullable|string|max:300']);
        $b->update(['suspended_reason' => $data['suspend'] ? ($data['reason'] ?? 'Suspended') : null]);

        return response()->json(self::one($b));
    }

    // ------------------------------------------------------------------ settings

    public function settings(): JsonResponse
    {
        $rules = Platform::rules();
        $kept = Platform::get('secrets') ?? [];

        // Of a key only whether there is one.
        return response()->json(['providers' => (object) [], 'settings' => $rules + collect(self::SECRETS)->mapWithKeys(fn (string $key): array => ["has_$key" => filled($kept[$key] ?? null)])->all()]);
    }

    /** What is sent empty goes back to what the product started with. */
    public function saveSettings(Request $request): JsonResponse
    {
        $text = 'nullable|string|max:6000';
        $data = $request->validate(['settings' => 'required|array', 'settings.support_whatsapp' => 'nullable|string|max:20', 'settings.neir_sms_number' => ['nullable', 'regex:/^\+?\d{3,15}$/'], 'settings.neir_sms_text' => 'nullable|string|max:160|regex:/\{imei\}/', 'settings.neir_portal' => 'nullable|url:https|max:300', 'settings.neir_guide' => $text,
            'settings.neir_statuses' => $text, 'settings.neir_columns' => $text, 'settings.dereg_steps' => $text, 'settings.btrc_url' => 'nullable|url:https|max:300', 'settings.btrc_field' => 'nullable|string|max:100', 'settings.btrc_map' => $text, 'settings.deed_text' => $text, 'settings.loan_text' => $text, 'settings.lock_on' => 'boolean', 'settings.lock_text' => $text,
            'settings.drive_id' => 'nullable|string|max:200', 'settings.btrc_key' => 'nullable|string|max:2000', 'settings.drive_secret' => 'nullable|string|max:500'])['settings'];
        $phone = $data['support_whatsapp'] ?? null;
        filled($phone) && Phone::clean($phone) === null && throw ValidationException::withMessages(['settings.support_whatsapp' => 'Enter a mobile number of Bangladesh with 11 digits.']);
        array_key_exists('support_whatsapp', $data) && $data['support_whatsapp'] = Phone::clean($phone);
        if (filled($data['neir_statuses'] ?? null)) {
            $keys = array_map(fn (string $line): string => trim(explode('|', $line)[0]), preg_split('/\R/', trim($data['neir_statuses'])));
            in_array('unknown', $keys, true) && collect($keys)->every(fn (string $key): bool => (bool) preg_match('/^[a-z_]{2,20}$/', $key)) || throw ValidationException::withMessages(['settings.neir_statuses' => 'Every line is "key|good, warn or bad|Bangla|English". The key has small English letters, and "unknown" has to stay.']);
        }
        $kept = Platform::get('secrets') ?? [];
        foreach (self::SECRETS as $key) {
            filled($data[$key] ?? null) && $kept[$key] = Crypt::encryptString($data[$key]);
        }
        Platform::put('secrets', $kept);
        // Kept only where it differs, so a better default of a later version reaches everybody who never changed it.
        $new = array_replace(Platform::get('settings') ?? [], array_intersect_key($data, Defaults::RULES));
        $plain = fn ($v) => is_string($v) ? str_replace("\r\n", "\n", trim($v)) : $v;
        Platform::put('settings', array_filter(array_map($plain, $new), fn ($v, string $k): bool => $v !== null && $v !== '' && $v !== Defaults::RULES[$k], ARRAY_FILTER_USE_BOTH));

        return $this->settings();
    }

    // ------------------------------------------------------------------ stolen phones

    /** What shops reported, with the GD, and who says that a report is wrong. Shops see only the number and the day, and only after a yes here. */
    public function reports(): JsonResponse
    {
        $shops = Shop::pluck('name', 'id');
        $copies = File::withoutGlobalScopes()->where(['subject' => 'report', 'kind' => 'gd'])->pluck('id', 'subject_uuid');

        return response()->json(['reports' => Report::orderByRaw("case when state = 'waiting' then 0 else 1 end")->latest('id')->limit(300)->get()->map(fn (Report $r): array => $r->only('id', 'number', 'gd_no', 'note', 'state', 'decided_by') + ['shop' => $shops[$r->shop_id] ?? '-', 'gd_on' => $r->gd_on->format('Y-m-d'), 'sent_at' => $r->created_at->toIso8601String(), 'copy' => isset($copies[$r->uuid])]),
            'objections' => Objection::with('report')->orderByRaw("case when state = 'waiting' then 0 else 1 end")->latest('id')->limit(200)->get()->map(fn (Objection $o): array => $o->only('id', 'text', 'state') + ['number' => $o->report->number, 'shop' => $shops[$o->shop_id] ?? '-', 'sent_at' => $o->created_at->toIso8601String()])]);
    }

    public function reportCopy(Request $request): JsonResponse
    {
        $report = Report::findOrFail($request->validate(['id' => 'required|integer'])['id']);
        $file = File::withoutGlobalScopes()->where(['subject' => 'report', 'kind' => 'gd', 'subject_uuid' => $report->uuid])->firstOrFail();

        return response()->json(['picture' => 'data:image/jpeg;base64,'.base64_encode(Picture::unlock($file->path()))]);
    }

    public function decideReport(Request $request): JsonResponse
    {
        $data = $request->validate(['id' => 'required|integer', 'yes' => 'required|boolean', 'by' => 'required|string|max:120']);
        $report = Report::whereIn('state', ['waiting', 'approved'])->findOrFail($data['id']);
        $data['yes'] && ! File::withoutGlobalScopes()->where(['subject' => 'report', 'kind' => 'gd', 'subject_uuid' => $report->uuid])->exists() && throw ValidationException::withMessages(['id' => 'There is no copy of the GD, so it cannot be approved.']);
        $report->update(['state' => $data['yes'] ? 'approved' : 'refused', 'decided_by' => $data['by'], 'decided_at' => now()]);

        return $this->reports();
    }

    /** Accepted: the report is taken down for everybody. */
    public function decideObjection(Request $request): JsonResponse
    {
        $data = $request->validate(['id' => 'required|integer', 'yes' => 'required|boolean', 'by' => 'required|string|max:120']);
        $objection = Objection::with('report')->where('state', 'waiting')->findOrFail($data['id']);
        $objection->update(['state' => $data['yes'] ? 'accepted' : 'refused']);
        $data['yes'] && $objection->report->update(['state' => 'refused', 'decided_by' => $data['by'], 'decided_at' => now()]);

        return $this->reports();
    }

    // ------------------------------------------------------------------ lists

    public function lists(): JsonResponse
    {
        return response()->json(['kinds' => array_map(fn (array $k): array => ['name' => $k['name'], 'expert' => false, 'fields' => [], 'help' => $k['help'], 'columns' => $k['columns'], 'must' => $k['must']], self::KINDS), 'animals' => [], 'what' => [], 'districts' => [],
            'items' => SourcedList::orderBy('kind')->orderBy('code')->orderByDesc('version')->get()->map(fn (SourcedList $l): array => $l->only('id', 'kind', 'code', 'version', 'name', 'source', 'approved_by') + ['starts_on' => $l->starts_on->format('Y-m-d'), 'approved_at' => $l->approved_at?->toIso8601String(), 'withdrawn' => $l->withdrawn_at !== null,
                'lines' => count($l->rows), 'about' => (object) [], 'batches' => 0])->all()]);
    }

    public function list(Request $request): JsonResponse
    {
        $l = SourcedList::findOrFail($request->validate(['id' => 'required|integer'])['id']);


        return response()->json(['id' => $l->id, 'version' => $l->version, 'kind' => $l->kind, 'name' => $l->name, 'source' => $l->source,
            'rows' => array_map(fn (array $row): array => array_combine($of = self::KINDS[$l->kind]['columns'], array_map(fn (string $c): string => (string) ($row[$c] ?? ''), $of)), $l->rows)]);
    }

    /** A version is never changed, only followed by a new one, and nobody sees it before it is approved. */
    public function saveList(Request $request): JsonResponse
    {
        $data = $request->validate(['kind' => 'required|in:'.implode(',', array_keys(self::KINDS)), 'name' => 'required|string|max:160', 'code' => 'nullable|string|max:60', 'source' => 'required|string|min:5|max:1000', 'starts_on' => 'required|date_format:Y-m-d', 'rows' => 'required|string|max:400000']);
        $of = self::KINDS[$data['kind']];
        $lines = array_values(array_filter(preg_split('/\r\n|\r|\n/', $data['rows']), fn (string $line): bool => trim($line) !== ''));
        $head = array_map(fn (string $c): string => strtolower(trim($c)), explode("\t", $lines[0] ?? ''));
        $wrong = array_diff($head, $of['columns']);
        ($wrong !== [] || array_diff($of['must'], $head) !== []) && throw ValidationException::withMessages(['rows' => 'The first line has to name the columns: '.implode(', ', $of['columns']).'. Needed: '.implode(', ', $of['must']).'.']);
        $rows = [];
        foreach (array_slice($lines, 1) as $n => $line) {
            $row = array_combine($head, array_pad(array_slice(array_map(trim(...), explode("\t", $line)), 0, count($head)), count($head), ''));
            foreach ($of['must'] as $column) {
                $row[$column] === '' && throw ValidationException::withMessages(['rows' => 'Line '.($n + 2).": \"$column\" is empty."]);
            }
            $rows[] = $row;
        }
        $rows === [] && throw ValidationException::withMessages(['rows' => 'There is no line under the names of the columns.']);
        $code = $data['code'] ?? Str::limit(Str::slug($data['name']) ?: 'list', 50, '').'-'.Str::lower(Str::random(4));
        SourcedList::create(['kind' => $data['kind'], 'code' => $code, 'version' => 1 + (int) SourcedList::where(['kind' => $data['kind'], 'code' => $code])->max('version'), 'name' => $data['name'], 'source' => $data['source'], 'starts_on' => $data['starts_on'], 'rows' => $rows]);

        return $this->lists();
    }

    public function approveList(Request $request): JsonResponse
    {
        $data = $request->validate(['id' => 'required|integer', 'by' => 'required|string|min:3|max:120']);
        SourcedList::whereNull('withdrawn_at')->whereNull('approved_at')->findOrFail($data['id'])->update(['approved_by' => $data['by'], 'approved_at' => now()]);

        return $this->lists();
    }

    public function withdrawList(Request $request): JsonResponse
    {
        SourcedList::whereNull('withdrawn_at')->findOrFail($request->validate(['id' => 'required|integer'])['id'])->update(['withdrawn_at' => now()]);

        return $this->lists();
    }
}
