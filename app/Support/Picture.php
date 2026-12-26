<?php

namespace App\Support;

use App\Exceptions\Refused;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;

/** A picture somebody uploaded is drawn again, so nothing but the picture is kept: no place where it was taken, no hidden code. */
class Picture
{
    /** @return string the name of the file in the folder */
    public static function keep(string $bytes, string $folder, int $most): string
    {
        $png = self::drawn($bytes, $most);
        $name = substr(hash('sha256', $png), 0, 32).'.png';
        Storage::disk('local')->put("$folder/$name", $png);

        return $name;
    }

    /** The picture of a customer: a JPEG, locked with the key of the server, in a folder no address leads to. Gives the room it takes. */
    public static function lock(string $bytes, string $path): int
    {
        $locked = Crypt::encryptString(self::drawn($bytes, 1600, true));
        Storage::disk('local')->put($path, $locked);

        return strlen($locked);
    }

    public static function unlock(string $path): string
    {
        return Crypt::decryptString(Storage::disk('local')->get($path) ?? abort(404));
    }

    /** Writes across a picture who took it out and when, so a copy that turns up elsewhere tells where it came from. The letters built into GD are Latin; the name of the shop in Bangla was drawn in by the app. */
    public static function stamp(string $jpeg, string $line, string $why): string
    {
        $image = imagecreatefromstring($jpeg);
        $text = trim($line.(preg_match('/^[\x20-\x7E]+$/', $why) ? " | $why" : ''));
        $strip = imagecreatetruecolor(strlen($text) * 9 + 20, 24);
        imagefill($strip, 0, 0, imagecolorallocate($strip, 21, 23, 28));
        imagestring($strip, 5, 10, 4, $text, imagecolorallocate($strip, 255, 255, 255));
        [$width, $height] = [imagesx($image), imagesy($image)];
        $high = max(1, (int) round($width * 24 / imagesx($strip)));
        foreach ([0.08, 0.5, 0.9] as $at) {
            $big = imagescale($strip, $width, $high);
            imagecopymerge($image, $big, 0, (int) ($height * $at - $high / 2), 0, 0, $width, $high, 38);
        }
        ob_start();
        imagejpeg($image, null, 84);

        return (string) ob_get_clean();
    }

    private static function drawn(string $bytes, int $most, bool $photo = false): string
    {
        $size = @getimagesizefromstring($bytes);
        // Looked at before it is opened: a small file can hold a picture that fills the memory.
        if ($size === false || ! in_array($size[2], [IMAGETYPE_PNG, IMAGETYPE_JPEG, IMAGETYPE_WEBP], true) || $size[0] * $size[1] > 25_000_000 || ! ($image = @imagecreatefromstring($bytes))) {
            throw new Refused('PICTURE', 'ছবিটি খোলা যায়নি। PNG, JPG বা WebP দিন।', 'The picture could not be opened. Use PNG, JPG or WebP.');
        }
        $scale = min(1, $most / max($size[0], $size[1]));
        [$width, $height] = [max(1, (int) round($size[0] * $scale)), max(1, (int) round($size[1] * $scale))];
        $small = imagecreatetruecolor($width, $height);
        imagealphablending($small, false);
        imagesavealpha($small, true);
        $photo && imagefill($small, 0, 0, imagecolorallocate($small, 255, 255, 255));
        $photo && imagealphablending($small, true);
        imagecopyresampled($small, $image, 0, 0, 0, 0, $width, $height, $size[0], $size[1]);
        ob_start();
        $photo ? imagejpeg($small, null, 84) : imagepng($small);

        return (string) ob_get_clean();
    }
}
