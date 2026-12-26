<?php

use App\Http\Controllers\EntryController;
use Illuminate\Support\Facades\Route;

Route::controller(EntryController::class)->group(function (): void {
    Route::get('login', 'login')->name('login');
    Route::get('sso', 'sso')->middleware('throttle:30,1');
    Route::get('drive/back', 'drive')->middleware('throttle:20,1');
    Route::get('manifest.webmanifest', 'manifest');
    Route::get('brand/{file}', 'brand')->where('file', '[0-9a-f]{32}\.(png|svg)');
    Route::get('mark/{colour}.svg', 'mark')->where('colour', '[0-9a-fA-F]{6}');
    Route::get('media/{shop}/{file}', 'media')->whereUuid('shop')->where('file', '[0-9a-f]{32}\.png');
    // Every other address is a page of the app: /w/{token} is the memo and warranty card of a customer, /r/{token} a repair, /c/{slug} the price list of a shop.
    Route::get('{any?}', 'app')->where('any', '(?!api/|site/|build/|fonts/).*');
});
