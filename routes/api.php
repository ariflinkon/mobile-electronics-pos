<?php

use App\Http\Controllers\Api\FileController;
use App\Http\Controllers\Api\OfficeController;
use App\Http\Controllers\Api\PublicController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\SyncController;
use Illuminate\Support\Facades\Route;

// ---------------------------------------------------------------- the door
Route::get('door', [SessionController::class, 'door']);
Route::post('join', [SessionController::class, 'join'])->middleware('throttle:10,10');
Route::post('pin', [SessionController::class, 'pin'])->middleware('throttle:20,1');
Route::post('enter', [SessionController::class, 'enter'])->middleware('throttle:20,1');

// ---------------------------------------------------------------- customers, with a link
Route::controller(PublicController::class)->prefix('public')->group(function (): void {
    Route::get('w/{token}', 'warranty')->where('token', '[A-Za-z0-9]{32}')->middleware('throttle:60,1');
    Route::get('r/{token}', 'repair')->where('token', '[A-Za-z0-9]{32}')->middleware('throttle:60,1');
    Route::post('r/{token}', 'agree')->where('token', '[A-Za-z0-9]{32}')->middleware('throttle:10,1');
    Route::get('c/{slug}', 'catalogue')->middleware('throttle:60,1');
    Route::get('c/{slug}/{uuid}', 'photo')->whereUuid('uuid')->middleware('throttle:300,1');
});

// ---------------------------------------------------------------- the shop
Route::middleware('signed-in')->group(function (): void {
    Route::post('session/device', [SessionController::class, 'device'])->name('session.device');
    Route::post('session/leave', [SessionController::class, 'leave'])->name('session.leave');

    Route::controller(SyncController::class)->group(function (): void {
        Route::post('acts', 'acts');
        Route::get('feed', 'feed');
        Route::get('find', 'find');
        Route::get('unit/{uuid}', 'unit')->whereUuid('uuid');
        Route::get('sale/{uuid}', 'sale')->whereUuid('uuid');
        Route::get('party/{uuid}', 'party')->whereUuid('uuid');
        Route::get('reported/{number}', 'reported')->middleware('throttle:120,1');
        Route::get('neir/{number}', 'neir')->middleware('throttle:30,1');
        Route::get('reports', 'reports')->middleware('role:owner');
        Route::get('report/{name}', 'report');
    });
    Route::controller(FileController::class)->group(function (): void {
        Route::post('files', 'store');
        Route::get('files', 'index');
        Route::get('files/{uuid}', 'show')->whereUuid('uuid');
        Route::get('secret/{what}/{uuid}', 'secret')->whereIn('what', ['deed', 'loan', 'repair'])->whereUuid('uuid');
        Route::post('logo', 'logo');
    });
    Route::controller(OfficeController::class)->middleware('role:owner')->group(function (): void {
        Route::get('devices', 'devices');
        Route::post('devices', 'invite');
        // An owner whose package is full or has ended can still take a lost phone out.
        Route::post('devices/{id}/drop', 'drop')->whereNumber('id')->name('session.drop');
        Route::get('audits', 'audits');
        Route::get('views', 'views');
        Route::get('usage', 'usage');
        Route::post('slug', 'slug');
        Route::post('drive/on', 'driveOn');
        Route::post('drive/now', 'driveNow');
        Route::post('drive/off', 'driveOff')->name('session.drive');
    });
});
