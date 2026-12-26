<?php

use App\Http\Controllers\Hub\AdminController;
use App\Http\Controllers\Hub\HubController;
use Illuminate\Support\Facades\Route;

/** Signed calls of the shop. See docs/hub.md. */
Route::controller(HubController::class)->group(function (): void {
    Route::post('setup', 'setup');
    Route::post('setup/save', 'saveSetup');
    Route::post('access-changed', 'changed');
    Route::post('sign-out', 'signOut');
    Route::post('face', 'face');
    Route::post('admin/branding', 'branding');
    Route::post('admin/branding/save', 'saveBranding');
    Route::post('admin/branding/back', 'brandingBack');
    Route::post('admin/channels', 'channels');
    Route::post('admin/channels/save', 'saveChannels');
    Route::post('admin/report', 'report');
});
Route::controller(AdminController::class)->prefix('admin')->group(function (): void {
    Route::post('overview', 'overview');
    Route::post('customers', 'customers');
    Route::post('customer', 'customer');
    Route::post('customer/recheck', 'recheck');
    Route::post('customer/suspend', 'suspend');
    Route::post('settings', 'settings');
    Route::post('settings/save', 'saveSettings');
    Route::post('reports', 'reports');
    Route::post('reports/copy', 'reportCopy');
    Route::post('reports/decide', 'decideReport');
    Route::post('reports/objection', 'decideObjection');
    Route::post('lists', 'lists');
    Route::post('lists/one', 'list');
    Route::post('lists/save', 'saveList');
    Route::post('lists/approve', 'approveList');
    Route::post('lists/withdraw', 'withdrawList');
});
