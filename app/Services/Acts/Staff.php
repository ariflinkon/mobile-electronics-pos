<?php

namespace App\Services\Acts;

use App\Exceptions\Refused;
use App\Models\Branch;
use App\Models\Conflict;
use App\Models\Login;
use App\Models\Member;
use App\Models\Repair;
use App\Models\Sale;
use App\Models\Sent;
use App\Services\Desk;
use App\Support\Audits;
use App\Support\Defaults;
use App\Support\In;
use App\Support\Look;
use App\Support\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Hash;

/** People, branches and settings, and what the owner decides about entries that did not fit. */
class Staff
{
    /** @param array<string, mixed> $d */
    public function member(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'name' => 'required|string|max:80', 'phone' => 'nullable|string|max:20', 'role' => 'required|in:'.implode(',', Member::ROLES), 'branch' => 'nullable|uuid', 'rights' => 'nullable|array', 'pay' => 'nullable|array', 'pay.phone' => 'nullable|integer|min:0', 'pay.extras' => 'nullable|numeric|between:0,100', 'pay.repair' => 'nullable|numeric|between:0,100',
            'pin' => 'nullable|string|regex:/^\d{4,6}$/', 'is_active' => 'nullable|boolean']);
        $member = Member::byUuid($in['uuid']);
        $owner = $member?->role === 'owner';
        ($in['role'] === 'owner') === $owner || throw new Refused('OWNER', 'মালিক একজনই, তাঁর রোল বদলানো যায় না।', 'There is one owner, whose role stays.');
        $active = $owner || ($in['is_active'] ?? true);
        $most = Tenant::shop()->allows('max_users');
        if ($active && ! $member?->is_active && $most !== null && Member::where('is_active', true)->count() >= $most) {
            throw new Refused('LIMIT', 'আপনার প্যাকেজে আর লোক যোগ করা যায় না। বড় প্যাকেজ নিন।', 'Your package allows no more people.', 402);
        }
        $row = ['name' => $in['name'], 'phone' => In::phone($in['phone']), 'role' => $in['role'], 'branch_id' => $in['branch'] ? Branch::need($in['branch'])->id : ($member->branch_id ?? Tenant::branch()->id), 'is_active' => $active, 'pay' => $in['pay'],
            'rights' => $owner ? null : array_map(boolval(...), array_intersect_key($in['rights'] ?? [], Member::RIGHTS))] + ($in['pin'] ? ['pin' => Hash::make($in['pin'])] : []);
        $was = $member?->only('role', 'rights', 'is_active', 'branch_id');
        $member ? $member->update($row) : $member = Member::create($row + ['uuid' => $in['uuid']]);
        $active || Login::where('member_id', $member->id)->delete();
        Audits::note($was ? 'member.change' : 'member.add', $member->name, ['was' => $was, 'now' => $member->only('role', 'rights', 'is_active', 'branch_id'), 'pin' => (bool) $in['pin']]);

        return ['member' => $member->uuid];
    }

    /** Letters, their size and the language belong to the person, so they are the same on every device. @param array<string, mixed> $d */
    public function prefs(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['heading' => 'nullable|in:'.implode(',', array_keys(Look::fonts())), 'body' => 'nullable|in:'.implode(',', array_keys(Look::fonts(true))), 'size' => 'nullable|in:small,normal,large', 'language' => 'nullable|in:bn,en']);
        $me = Tenant::member();
        $me?->update(['prefs' => array_filter(array_replace($me->prefs ?? [], array_intersect_key($in, $d)), fn ($v): bool => $v !== null) ?: null]);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function branch(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'name' => 'required|string|max:80', 'address' => 'nullable|string|max:300', 'phone' => 'nullable|string|max:20', 'is_active' => 'nullable|boolean']);
        $in['is_active'] ??= true;
        $branch = Branch::byUuid($in['uuid']);
        $most = Tenant::shop()->allows('max_branches');
        if ($in['is_active'] && ! $branch?->is_active && $most !== null && Branch::where('is_active', true)->count() >= $most) {
            throw new Refused('LIMIT', 'আপনার প্যাকেজে আর শাখা যোগ করা যায় না। বড় প্যাকেজ নিন।', 'Your package allows no more branches.', 402);
        }
        $branch && ! $in['is_active'] && Branch::where('is_active', true)->count() <= 1 && throw new Refused('LAST', 'অন্তত একটি শাখা চালু থাকতে হবে।', 'One branch has to stay.');
        $branch ? $branch->update($in) : Branch::create($in);

        return ['ok' => true];
    }

    /** @param array<string, mixed> $d */
    public function shop(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['name' => 'nullable|string|max:120', 'phone' => 'nullable|string|max:20', 'address' => 'nullable|string|max:300', 'settings' => 'nullable|array', 'settings.language' => 'nullable|in:bn,en', 'settings.memo_terms' => 'nullable|string|max:2000', 'settings.bin' => 'nullable|string|max:40',
            'settings.vat_rate' => 'nullable|numeric|between:0,100', 'settings.vat_on' => 'boolean', 'settings.neir_block' => 'boolean', 'settings.dereg' => 'boolean', 'settings.claim_days' => 'integer|between:1,365', 'settings.warranty_notice' => 'integer|between:1,365', 'settings.due_days' => 'integer|between:1,365',
            'settings.fee_day' => 'integer|min:0', 'settings.fee_max' => 'integer|min:0', 'settings.printer' => 'array', 'settings.catalog' => 'array', 'settings.lock_service' => 'array', 'settings.lock_service.url' => 'nullable|url:https|max:300', 'settings.texts' => 'array', 'settings.texts.*' => 'nullable|string|max:600']);
        $shop = Tenant::shop();
        $new = array_filter(['name' => $in['name']]) + (array_key_exists('phone', $d) ? ['phone' => In::phone($in['phone'])] : []) + (array_key_exists('address', $d) ? ['address' => $in['address']] : []);
        $settings = array_intersect_key($in['settings'] ?? [], Defaults::SETTINGS);
        $shop->update($new + ['settings' => array_replace($shop->settings ?? [], $settings)]);
        Audits::note('shop.settings', null, ['keys' => [...array_keys($new), ...array_keys($settings)]]);

        return ['ok' => true];
    }

    /** A message left with the app of the person who works here. @param array<string, mixed> $d */
    public function sent(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['uuid' => 'required|uuid', 'event' => 'required|in:'.implode(',', array_keys(Defaults::TEXTS)), 'ref' => 'required|string|max:80', 'phone' => 'required|string|max:20', 'via' => 'required|in:sms,whatsapp,share']);
        Sent::create($in + ['member_id' => Tenant::member()?->id]);

        return ['ok' => true];
    }

    /**
     * An entry from a phone without internet that did not fit. The owner puts it in again, with another piece where the first was sold twice, or lets it
     * go with a word why.
     *
     * @param  array<string, mixed>  $d
     */
    public function conflict(array $d, CarbonImmutable $at): array
    {
        $in = In::read($d, ['conflict' => 'required|uuid', 'how' => 'required|in:again,drop', 'from' => 'nullable|uuid', 'to' => 'nullable|uuid', 'note' => 'nullable|required_if:how,drop|string|max:300']);
        $conflict = Conflict::need($in['conflict']);
        $conflict->state === 'open' || throw new Refused('STATE', 'এটির সমাধান হয়ে গেছে।', 'This is settled already.');
        $result = null;
        if ($in['how'] === 'again') {
            $conflict->type !== 'conflict.fix' || throw new Refused('STATE', 'এটি আবার চালানো যায় না।', 'This cannot run again.');
            $data = $conflict->data;
            if ($in['from'] && $in['to']) {
                $data = json_decode(str_replace($in['from'], $in['to'], json_encode($data)), true);
            }
            $conflict->branch_id && ($branch = Branch::find($conflict->branch_id)) && Tenant::at($branch);
            $result = app(Desk::class)->do($conflict->type, $data, CarbonImmutable::parse($conflict->at));
            // The work stays with the one who did it.
            foreach (['sale.make' => Sale::class, 'repair.open' => Repair::class] as $type => $model) {
                $type === $conflict->type && $conflict->member_id && $model::need($data['uuid'])->update(['member_id' => $conflict->member_id]);
            }
        }
        $conflict->update(['state' => $in['how'] === 'again' ? 'fixed' : 'dropped', 'note' => $in['note']]);
        Audits::note("conflict.$in[how]", $conflict->type, ['note' => $in['note'], 'reason' => $conflict->reason]);

        return ['result' => $result];
    }
}
