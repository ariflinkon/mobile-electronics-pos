<?php

namespace App\Services;

use App\Exceptions\Refused;
use App\Support\Platform;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Throwable;

/** The interface of BTRC, for the day there is one. Address, key and the meaning of the answer are kept in the admin; without a key no shop hears of it. */
class Btrc
{
    /** @return array{status: string, answer: string} */
    public function ask(string $imei): array
    {
        Platform::neir()['api'] || throw new Refused('NOT_FOUND', 'পাওয়া যায়নি।', 'Not found.', 404);
        try {
            $answer = Http::timeout(12)->acceptJson()->withToken(Crypt::decryptString(Platform::get('secrets')['btrc_key']))->get(str_replace('{imei}', $imei, (string) Platform::rule('btrc_url')))->throw()->json();
        } catch (Throwable) {
            throw new Refused('BTRC', 'BTRC এখন উত্তর দিচ্ছে না। SMS দিয়ে যাচাই করুন।', 'BTRC does not answer now. Use the SMS.');
        }
        $said = (string) data_get($answer, (string) Platform::rule('btrc_field'), '');
        foreach (Platform::lines('btrc_map') as $line) {
            if (strcasecmp($line[0], $said) === 0) {
                return ['status' => $line[1] ?? 'unknown', 'answer' => $said];
            }
        }

        return ['status' => 'unknown', 'answer' => mb_substr($said, 0, 100)];
    }
}
