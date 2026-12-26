<?php

namespace App\Support;

use App\Exceptions\Refused;

class Imei
{
    /** Bangla digits become English ones; blanks, dashes and slashes go. */
    public static function clean(?string $text): ?string
    {
        $text = strtoupper(preg_replace('/[\s\/.\-]+/u', '', strtr((string) $text, array_combine(['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'], range(0, 9)))));

        return $text === '' ? null : mb_substr($text, 0, 60);
    }

    /** The last digit of an IMEI checks the others (Luhn). */
    public static function valid(string $imei): bool
    {
        if (! preg_match('/^\d{15}$/', $imei) || preg_match('/^(\d)\1{14}$/', $imei)) {
            return false;
        }
        $sum = 0;
        foreach (str_split($imei) as $n => $digit) {
            $double = (int) $digit * ($n % 2 + 1);
            $sum += $double > 9 ? $double - 9 : $double;
        }

        return $sum % 10 === 0;
    }

    public static function need(?string $text): ?string
    {
        $imei = self::clean($text);
        if ($imei !== null && ! self::valid($imei)) {
            throw new Refused('IMEI', "IMEI ঠিক নেই: $imei", "This IMEI is not right: $imei", details: ['number' => $imei]);
        }

        return $imei;
    }
}
