<?php

namespace App\Services;

use App\Console\Commands\Backup;
use App\Models\Shop;
use App\Support\Platform;
use App\Support\Tenant;
use App\Support\Vault;
use Generator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

/** A second backup, in the Google Drive of the owner. The app may touch only the files it made itself (drive.file), and what it puts there is sealed. */
class Drive
{
    private const FILES = 'https://www.googleapis.com/drive/v3/files';

    public static function ready(): bool
    {
        return filled(Platform::rule('drive_id')) && filled(Platform::get('secrets')['drive_secret'] ?? null);
    }

    private static function back(): string
    {
        return url('drive/back');
    }

    public function url(): string
    {
        Cache::put('drive:'.($state = Str::random(40)), Tenant::id(), 600);

        return 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query(['client_id' => Platform::rule('drive_id'), 'redirect_uri' => self::back(), 'response_type' => 'code', 'scope' => 'https://www.googleapis.com/auth/drive.file', 'access_type' => 'offline', 'prompt' => 'consent', 'state' => $state]);
    }

    /** @param array<string, string> $data @return array<string, mixed> */
    private function token(array $data): array
    {
        return Http::timeout(12)->asForm()->post('https://oauth2.googleapis.com/token', $data + ['client_id' => Platform::rule('drive_id'), 'client_secret' => Crypt::decryptString(Platform::get('secrets')['drive_secret'])])->throw()->json();
    }

    public function connect(string $code): bool
    {
        try {
            $key = $this->token(['grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => self::back()])['refresh_token'] ?? null;
        } catch (Throwable $e) {
            Log::warning('Google Drive was not connected: '.$e->getMessage());
            $key = null;
        }
        $key && Tenant::shop()->update(['drive' => ['key' => $key, 'last' => null, 'problem' => null]]);

        return (bool) $key;
    }

    public function leave(): void
    {
        $key = Tenant::shop()->drive['key'] ?? null;
        $key && rescue(fn () => Http::timeout(8)->asForm()->post('https://oauth2.googleapis.com/revoke', ['token' => $key]), report: false);
        Tenant::shop()->update(['drive' => null]);
    }

    /** Writes one file, and keeps the last seven. */
    public function save(Shop $shop): bool
    {
        $path = storage_path('app/drive-'.$shop->uuid.'.backup');
        try {
            Vault::write($path, self::lines($shop));
            $token = $this->token(['grant_type' => 'refresh_token', 'refresh_token' => $shop->drive['key']])['access_token'];
            $web = fn () => Http::timeout(120)->withToken($token);
            $to = $web()->withHeaders(['X-Upload-Content-Type' => 'application/octet-stream'])->post('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', ['name' => 'GeckoX-'.now()->format('Y-m-d-Hi').'.backup', 'appProperties' => ['shop' => $shop->uuid]])->throw()->header('Location');
            $web()->withBody(fopen($path, 'rb'), 'application/octet-stream')->put($to)->throw();
            $files = $web()->get(self::FILES, ['q' => "appProperties has { key='shop' and value='$shop->uuid' } and trashed=false", 'orderBy' => 'createdTime desc', 'fields' => 'files(id)', 'pageSize' => 50])->throw()->json('files') ?? [];
            foreach (array_slice($files, 7) as $old) {
                $web()->delete(self::FILES.'/'.$old['id']);
            }
            $shop->update(['drive' => ['last' => now()->toIso8601String(), 'problem' => null] + $shop->drive]);

            return true;
        } catch (Throwable $e) {
            Log::warning("Drive backup of shop $shop->id: ".$e->getMessage());
            $shop->update(['drive' => ['problem' => now()->toIso8601String()] + $shop->drive]);

            return false;
        } finally {
            @unlink($path);
        }
    }

    /** The rows of one shop, in the form gadget:restore reads. @return Generator<int, string> */
    private static function lines(Shop $shop): Generator
    {
        yield json_encode(['made_at' => now()->toIso8601String(), 'migrations' => DB::table('migrations')->orderBy('id')->pluck('migration')->all()]);
        yield json_encode(['t' => 'shops', 'r' => DB::table('shops')->where('id', $shop->id)->first()], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        foreach (Backup::tables() as $table) {
            if ($table === 'logins' || ! Schema::hasColumn($table, 'shop_id')) {
                continue;
            }
            foreach (DB::table($table)->where('shop_id', $shop->id)->orderBy('id')->cursor() as $row) {
                yield json_encode(['t' => $table, 'r' => $row], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
            }
        }
    }
}
