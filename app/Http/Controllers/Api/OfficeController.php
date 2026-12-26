<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\Refused;
use App\Http\Controllers\Controller;
use App\Models\Audit;
use App\Models\Branch;
use App\Models\Device;
use App\Models\File;
use App\Models\FileView;
use App\Models\Login;
use App\Models\Member;
use App\Models\Message;
use App\Services\Doors;
use App\Services\Drive;
use App\Support\Audits;
use App\Support\Platform;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** What only the owner looks after: devices, who did what, the room for pictures, the second backup. */
class OfficeController extends Controller
{
    public function devices(): JsonResponse
    {
        return response()->json(['most' => Tenant::shop()->allows('max_devices'), 'devices' => Device::with('member')->where(fn ($q) => $q->whereNotNull('token')->orWhere('join_until', '>', now()))->orderBy('id')->get()
            ->map(fn (Device $d): array => ['id' => $d->id, 'name' => $d->name, 'prefix' => $d->prefix, 'person' => $d->member?->name, 'waits' => $d->token === null, 'seen_at' => $d->seen_at?->toIso8601String(), 'synced_at' => $d->synced_at?->toIso8601String()])]);
    }

    /** A code for one more phone, tablet or computer. It works once, for a day. */
    public function invite(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => 'required|string|max:80', 'member' => 'nullable|uuid', 'branch' => 'nullable|uuid']);
        $most = Tenant::shop()->allows('max_devices');
        if ($most !== null && Device::whereNotNull('token')->count() >= $most) {
            throw new Refused('DEVICES', 'আপনার প্যাকেজে আর ডিভাইস যোগ করা যায় না। পুরোনো একটি বাদ দিন বা বড় প্যাকেজ নিন।', 'Your package allows no more devices.', 402);
        }
        // Without letters and digits that look alike, so it can be read out on the phone.
        $code = implode('', array_map(fn (): string => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[random_int(0, 30)], range(1, 8)));
        DB::transaction(fn () => Device::create(['name' => $data['name'], 'member_id' => isset($data['member']) ? Member::need($data['member'])->id : null, 'branch_id' => isset($data['branch']) ? Branch::need($data['branch'])->id : null, 'prefix' => Doors::prefix(), 'join_code' => Doors::hash($code), 'join_until' => now()->addDay()]));
        Audits::note('device.invite', $data['name']);

        return response()->json(['code' => $code]);
    }

    public function drop(int $id): JsonResponse
    {
        $device = Device::findOrFail($id);
        Login::where('device_id', $device->id)->delete();
        // The row stays, so its letters are never given to another device.
        $device->update(['token' => null, 'join_code' => null, 'join_until' => null]);
        Audits::note('device.drop', $device->name);

        return response()->json(['ok' => true]);
    }

    public function audits(Request $request): JsonResponse
    {
        $before = $request->validate(['before' => 'nullable|integer'])['before'] ?? null;

        return response()->json(['audits' => Audit::with('member')->when($before, fn ($q) => $q->where('id', '<', $before))->latest('id')->limit(100)->get()->map(fn (Audit $a): array => $a->only('id', 'action', 'subject', 'details') + ['by' => $a->member?->name, 'at' => $a->created_at->toIso8601String()])]);
    }

    /** Who looked at identity cards, faces, signatures and locks of phones. */
    public function views(Request $request): JsonResponse
    {
        $before = $request->validate(['before' => 'nullable|integer'])['before'] ?? null;

        return response()->json(['views' => FileView::with('member')->when($before, fn ($q) => $q->where('id', '<', $before))->latest('id')->limit(100)->get()->map(fn (FileView $v): array => $v->only('id', 'what', 'subject', 'why') + ['of' => $v->subject_uuid, 'by' => $v->member?->name, 'at' => $v->created_at->toIso8601String()])]);
    }

    public function usage(): JsonResponse
    {
        $shop = Tenant::shop();
        $auto = Message::where('month', now()->format('Y-m'))->whereIn('state', ['queued', 'sent'])->groupBy('channel')->selectRaw('channel, count(*) as n')->pluck('n', 'channel');

        return response()->json(['people' => [Member::where('is_active', true)->count(), $shop->allows('max_users')], 'branches' => [Branch::where('is_active', true)->count(), $shop->allows('max_branches')], 'devices' => [Device::whereNotNull('token')->count(), $shop->allows('max_devices')], 'room' => [(int) File::sum('bytes'), $shop->allows('storage_gb')],
            'messages' => collect(Platform::allowed($shop))->except('share')->map(fn (array $rule, string $channel): array => [(int) ($auto[$channel] ?? 0), $rule['quota']])]);
    }

    public function driveOn(Drive $drive): JsonResponse
    {
        Drive::ready() || throw new Refused('NOT_FOUND', 'পাওয়া যায়নি।', 'Not found.', 404);

        return response()->json(['url' => $drive->url()]);
    }

    public function driveNow(Drive $drive): JsonResponse
    {
        Tenant::shop()->drive ?? throw new Refused('NOT_FOUND', 'পাওয়া যায়নি।', 'Not found.', 404);

        return response()->json(['ok' => $drive->save(Tenant::shop())]);
    }

    public function driveOff(Drive $drive): JsonResponse
    {
        $drive->leave();
        Audits::note('drive.off');

        return response()->json(['ok' => true]);
    }

    /** The address of the price list. */
    public function slug(Request $request): JsonResponse
    {
        $slug = Str::lower($request->validate(['slug' => ['required', 'string', 'min:3', 'max:40', 'regex:/^[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*$/']])['slug']);
        $shop = Tenant::shop();
        $shop->newQuery()->where('slug', $slug)->whereKeyNot($shop->id)->exists() && throw new Refused('TAKEN', 'এই ঠিকানা আরেক দোকান নিয়েছে।', 'Another shop has this address.');
        $shop->update(['slug' => $slug]);

        return response()->json(['ok' => true]);
    }
}
