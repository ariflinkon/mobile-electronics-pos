<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\Refused;
use App\Http\Controllers\Controller;
use App\Models\Deed;
use App\Models\File;
use App\Models\FileView;
use App\Models\Loan;
use App\Models\Repair;
use App\Support\Audits;
use App\Support\Picture;
use App\Support\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Pictures. All lie sealed on the server and leave it only here. Faces, identity cards, signatures and the locks of phones need a reason, and who saw them is written down for good. */
class FileController extends Controller
{
    /** What may hang on what. */
    private const KINDS = ['unit' => ['neir', 'photo'], 'product' => ['photo'], 'claim' => ['photo'], 'deed' => ['photo', 'face', 'nid_front', 'nid_back', 'sign'], 'loan' => ['face', 'nid_front', 'nid_back', 'g_face', 'g_front', 'g_back', 'sign', 'g_sign', 'lock_sign'], 'repair' => ['photo'], 'report' => ['gd']];

    private const SEALED = ['face', 'nid_front', 'nid_back', 'sign', 'g_face', 'g_front', 'g_back', 'g_sign', 'lock_sign', 'gd'];

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['uuid' => 'required|uuid', 'subject' => 'required|in:'.implode(',', array_keys(self::KINDS)), 'of' => 'required|uuid', 'kind' => 'required|string|max:12', 'picture' => 'required|file|max:8192']);
        in_array($data['kind'], self::KINDS[$data['subject']], true) || throw new Refused('PICTURE', 'ছবিটি নেওয়া হয়নি।', 'The picture was not accepted.');
        if ($there = File::withoutGlobalScopes()->where('uuid', $data['uuid'])->first()) {
            abort_unless($there->shop_id === Tenant::id(), 409);

            return response()->json(['ok' => true]);                 // sent twice by a phone with a bad line
        }
        $room = Tenant::shop()->allows('storage_gb');
        if ($room !== null && File::sum('bytes') >= $room * 1024 ** 3) {
            throw new Refused('ROOM', 'ছবি রাখার জায়গা শেষ। বড় প্যাকেজ নিন।', 'The room for pictures is used up. Take a bigger package.', 402);
        }
        $file = new File(['uuid' => $data['uuid'], 'subject' => $data['subject'], 'subject_uuid' => $data['of'], 'kind' => $data['kind'], 'member_id' => Tenant::member()->id]);
        $file->shop_id = Tenant::id();
        $file->bytes = Picture::lock((string) $request->file('picture')->get(), $file->path());
        $file->save();

        return response()->json(['ok' => true]);
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['subject' => 'required|in:'.implode(',', array_keys(self::KINDS)), 'of' => 'required|array|max:200', 'of.*' => 'uuid']);

        return response()->json(['files' => File::where('subject', $data['subject'])->whereIn('subject_uuid', $data['of'])->orderBy('id')->get()->map(fn (File $f): array => ['id' => $f->uuid, 'of' => $f->subject_uuid, 'kind' => $f->kind, 'sealed' => in_array($f->kind, self::SEALED, true), 'at' => $f->created_at->toIso8601String()])]);
    }

    public function show(Request $request, string $uuid): Response
    {
        $file = File::where('uuid', $uuid)->firstOrFail();
        $picture = Picture::unlock($file->path());
        if (in_array($file->kind, self::SEALED, true)) {
            $this->allowed($file->subject);
            $why = $this->looked($request, $file->kind, $file->subject, $file->subject_uuid);
            $picture = Picture::stamp($picture, Tenant::shop()->slug.' | '.now()->format('d-m-Y H:i'), $why);
        }

        return response($picture, 200, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    /** The number of an identity card, or the lock of a phone. */
    public function secret(Request $request, string $what, string $uuid): JsonResponse
    {
        $this->allowed($what);
        $value = match ($what) {
            'deed' => ['nid' => Deed::need($uuid)->nid_no],
            'loan' => Loan::need($uuid)->nids ?? [],
            'repair' => ['unlock' => Repair::need($uuid)->unlock],
        };
        $this->looked($request, $what === 'repair' ? 'unlock' : 'nid_no', $what, $uuid);

        return response()->json(['value' => $value]);
    }

    private function allowed(string $subject): void
    {
        $who = $subject === 'repair' ? ['owner', 'manager', 'seller', 'technician'] : ['owner', 'manager'];
        Tenant::member()->hasRole(...$who) || throw new Refused('NOT_ALLOWED', 'NID, ছবি ও সই শুধু মালিক ও ম্যানেজার দেখতে পারেন।', 'Only the owner and managers may see identity cards, faces and signatures.', 403);
    }

    private function looked(Request $request, string $what, string $subject, string $uuid): string
    {
        $why = $request->validate(['why' => 'required|string|min:3|max:200'])['why'];
        FileView::create(['member_id' => Tenant::member()->id, 'what' => $what, 'subject' => $subject, 'subject_uuid' => $uuid, 'why' => $why]);

        return $why;
    }

    public function logo(Request $request): JsonResponse
    {
        Tenant::member()->hasRole('owner') || throw new Refused('NOT_ALLOWED', 'লোগো শুধু মালিক বদলাতে পারেন।', 'Only the owner can change the logo.', 403);
        $request->validate(['picture' => 'nullable|file|max:4096']);
        $shop = Tenant::shop();
        $shop->update(['logo' => $request->hasFile('picture') ? "shops/$shop->uuid/".Picture::keep((string) $request->file('picture')->get(), "shops/$shop->uuid", 600) : null]);
        Audits::note('shop.logo');

        return response()->json(['ok' => true]);
    }
}
