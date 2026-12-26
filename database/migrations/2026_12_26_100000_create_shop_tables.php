<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * All money is in paisa. `rev` is the number of the change of the shop in which a row was last written: a phone asks for everything after the
 * number it has (App\Services\Feed). `uuid` is made on the device, so a row that is sent twice is still one row.
 */
return new class extends Migration
{
    private const MADE = ['platform_settings', 'sourced_lists', 'shops', 'branches', 'members', 'devices', 'logins', 'ops', 'conflicts', 'counters', 'parties', 'products', 'stocks', 'purchases', 'purchase_lines', 'units', 'imeis', 'unit_events', 'sales', 'sale_items',
        'quotes', 'warranties', 'claims', 'centers', 'deeds', 'blacklist', 'reports', 'objections', 'loans', 'instalments', 'repairs', 'repair_parts', 'transfers', 'counts', 'closings', 'targets', 'dealer_claims', 'entries', 'files', 'file_views', 'sent', 'messages', 'audits'];

    public function up(): void
    {
        Schema::create('platform_settings', function (Blueprint $t): void {
            $t->string('name', 60)->primary();
            $t->longText('value');
            $t->timestamps();
        });
        Schema::create('sourced_lists', function (Blueprint $t): void {   // service centres with their source, kept by the super admin
            $t->id();
            $t->string('kind', 20);
            $t->string('code', 60);
            $t->unsignedInteger('version');
            $t->string('name', 160);
            $t->string('source', 1000);
            $t->date('starts_on');
            $t->json('rows');
            $t->string('approved_by', 120)->nullable();
            $t->timestamp('approved_at')->nullable();
            $t->timestamp('withdrawn_at')->nullable();
            $t->timestamps();
            $t->unique(['kind', 'code', 'version']);
        });
        Schema::create('shops', function (Blueprint $t): void {
            $t->id();
            $t->uuid('uuid')->unique();
            $t->unsignedBigInteger('hub_user_id')->nullable()->unique();
            $t->string('slug', 60)->unique();
            $t->string('name', 120);
            $t->string('phone', 20)->nullable();
            $t->string('address', 300)->nullable();
            $t->string('logo', 100)->nullable();
            $t->json('settings');
            $t->json('access')->nullable();
            $t->timestamp('access_checked_at')->nullable();
            $t->timestamp('active_at')->nullable();
            $t->string('suspended_reason', 300)->nullable();
            $t->text('drive')->nullable();                              // sealed: the key of the owner's own Google Drive
            $t->timestamp('backup_at')->nullable();
            $t->unsignedBigInteger('rev')->default(0);
            $t->timestamps();
        });
        $own = function (Blueprint $t, bool $synced = true): void {
            $t->id();
            $t->foreignId('shop_id')->constrained()->cascadeOnDelete();
            if ($synced) {
                $t->uuid('uuid');
                $t->unsignedBigInteger('rev')->default(0);
                $t->unique(['shop_id', 'uuid']);
                $t->index(['shop_id', 'rev']);
            }
        };
        Schema::create('branches', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('name', 80);
            $t->string('address', 300)->nullable();
            $t->string('phone', 20)->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('members', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->unsignedBigInteger('hub_user_id')->nullable()->unique();
            $t->string('name', 80);
            $t->string('phone', 20)->nullable();
            $t->string('role', 12);
            $t->json('rights')->nullable();                             // what the owner allowed beyond the role
            $t->json('pay')->nullable();                                // commission: per phone, percent of accessories, percent of repairs
            $t->json('prefs')->nullable();                              // letters, size and language, the same on every device
            $t->string('pin')->nullable();
            $t->unsignedInteger('pin_misses')->default(0);
            $t->timestamp('pin_locked_until')->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('devices', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->foreignId('branch_id')->nullable()->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('name', 80);
            $t->string('prefix', 4);                                    // stands before the number of every memo this device writes
            $t->string('token', 64)->nullable()->unique();
            $t->string('join_code', 64)->nullable()->unique();
            $t->timestamp('join_until')->nullable();
            $t->timestamp('seen_at')->nullable();
            $t->timestamp('synced_at')->nullable();
            $t->timestamps();
            $t->unique(['shop_id', 'prefix']);
        });
        Schema::create('logins', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->foreignId('member_id')->constrained()->cascadeOnDelete();
            $t->foreignId('device_id')->nullable()->constrained()->cascadeOnDelete();
            $t->boolean('by_pin')->default(false);
            $t->string('token', 64)->unique();
            $t->string('agent', 200)->nullable();
            $t->timestamp('expires_at');
            $t->timestamp('seen_at')->nullable();
            $t->timestamps();
        });
        Schema::create('ops', function (Blueprint $t) use ($own): void {   // everything a device asked for, once
            $own($t, false);
            $t->uuid('uuid');
            $t->string('type', 40);
            $t->json('result')->nullable();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->timestamp('created_at')->nullable();
            $t->unique(['shop_id', 'uuid']);
        });
        Schema::create('conflicts', function (Blueprint $t) use ($own): void {   // written without internet and refused on arrival; waits for the owner
            $own($t);
            $t->foreignId('branch_id')->nullable()->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('type', 40);
            $t->longText('data');
            $t->string('reason', 40);
            $t->string('bn', 300);
            $t->string('en', 300);
            $t->timestamp('at');
            $t->string('state', 10)->default('open');                   // open, fixed, dropped
            $t->string('note', 300)->nullable();
            $t->timestamps();
        });
        Schema::create('counters', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->string('name', 40);
            $t->unsignedBigInteger('value');
            $t->unique(['shop_id', 'name']);
        });
        Schema::create('parties', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('kind', 10);                                     // customer, dealer
            $t->string('name', 120);
            $t->string('phone', 20)->nullable();
            $t->string('address', 300)->nullable();
            $t->string('note', 300)->nullable();
            $t->date('promised_on')->nullable();
            $t->bigInteger('due')->default(0);                          // the sum of the book: above zero they owe us, below we owe them
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->index(['shop_id', 'phone']);
        });
        Schema::create('products', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('track', 6);                                     // serial: piece by piece, count: by number
            $t->string('category', 20);
            $t->string('brand', 60)->nullable();
            $t->string('model', 120);
            $t->string('ram', 12)->nullable();
            $t->string('rom', 12)->nullable();
            $t->string('color', 40)->nullable();
            $t->string('code', 60)->nullable();                         // the barcode on the box of an accessory
            $t->unsignedBigInteger('price')->default(0);
            $t->unsignedBigInteger('min_price')->nullable();
            $t->unsignedBigInteger('avg_cost')->default(0);
            $t->unsignedInteger('low_at')->nullable();
            $t->json('warranties')->nullable();                         // [{kind, name, months, days}]
            $t->json('fits')->nullable();                               // models of phones this accessory belongs to
            $t->boolean('is_public')->default(true);
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->index(['shop_id', 'code']);
        });
        Schema::create('stocks', function (Blueprint $t) use ($own): void {   // accessories by branch
            $own($t);
            $t->foreignId('product_id')->constrained()->cascadeOnDelete();
            $t->foreignId('branch_id')->constrained();
            $t->integer('qty')->default(0);
            $t->timestamps();
            $t->unique(['product_id', 'branch_id']);
        });
        Schema::create('purchases', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('party_id')->nullable()->constrained();
            $t->string('no', 40)->nullable();
            $t->date('day');
            $t->unsignedBigInteger('total');
            $t->unsignedBigInteger('paid')->default(0);
            $t->string('note', 300)->nullable();
            $t->timestamps();
        });
        Schema::create('purchase_lines', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->foreignId('purchase_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->constrained();
            $t->unsignedInteger('qty');
            $t->unsignedBigInteger('cost');
            $t->timestamps();
        });
        Schema::create('units', function (Blueprint $t) use ($own): void {   // one piece with a number of its own
            $own($t);
            $t->foreignId('product_id')->constrained();
            $t->foreignId('branch_id')->constrained();
            $t->string('imei1', 40)->nullable();
            $t->string('imei2', 40)->nullable();
            $t->string('serial', 60)->nullable();
            $t->string('status', 12);                                   // in_stock, sold, returned, claim, transfer, blacklisted
            $t->string('origin', 12)->default('dealer');                // dealer, used, return, replacement, opening
            $t->string('tag', 12)->default('official');                 // official, unofficial, used, refurbished
            $t->string('grade', 4)->nullable();
            $t->json('condition')->nullable();
            $t->unsignedBigInteger('cost')->default(0);
            $t->unsignedBigInteger('extra_cost')->default(0);
            $t->unsignedBigInteger('price')->nullable();
            $t->foreignId('dealer_id')->nullable()->constrained('parties');
            $t->foreignId('purchase_id')->nullable()->constrained();
            $t->foreignId('previous_id')->nullable()->constrained('units');
            $t->string('neir', 20)->default('unknown');
            $t->date('neir_on')->nullable();
            $t->string('neir_note', 300)->nullable();
            $t->json('dereg')->nullable();                              // what is done before a used phone changes its owner in the register
            $t->timestamp('missing_at')->nullable();
            $t->date('came_on');
            $t->string('note', 300)->nullable();
            $t->timestamps();
            $t->index(['shop_id', 'status']);
        });
        Schema::create('imeis', function (Blueprint $t): void {   // a number stands for one piece at a time; the database sees to it
            $t->id();
            $t->foreignId('shop_id')->constrained()->cascadeOnDelete();
            $t->string('number', 60);
            $t->foreignId('unit_id')->constrained()->cascadeOnDelete();
            $t->unique(['shop_id', 'number']);
            $t->index('unit_id');
        });
        Schema::create('unit_events', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('unit_id')->constrained()->cascadeOnDelete();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('kind', 16);
            $t->string('text', 300)->nullable();
            $t->string('ref', 80)->nullable();                          // where a tap leads: sale:uuid, claim:uuid
            $t->timestamp('at');
            $t->timestamps();
        });
        Schema::create('sales', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('party_id')->nullable()->constrained();
            $t->string('no', 30);
            $t->timestamp('at');
            $t->unsignedBigInteger('subtotal');
            $t->unsignedBigInteger('discount')->default(0);
            $t->unsignedBigInteger('vat')->default(0);
            $t->decimal('vat_rate', 5, 2)->default(0);
            $t->unsignedBigInteger('exchange')->default(0);
            $t->unsignedBigInteger('total');
            $t->json('payments');                                       // as given at the counter: [{account, amount}]
            $t->unsignedBigInteger('due')->default(0);
            $t->unsignedBigInteger('cost')->default(0);
            $t->bigInteger('profit')->default(0);
            $t->unsignedBigInteger('commission')->default(0);
            $t->unsignedBigInteger('refunded')->default(0);
            $t->string('state', 10)->default('done');                   // done, returned
            $t->boolean('neir_agreed')->default(false);
            $t->json('delivery')->nullable();
            $t->string('token', 40)->unique();
            $t->string('note', 300)->nullable();
            $t->timestamps();
            $t->unique(['shop_id', 'no']);
            $t->index(['shop_id', 'at']);
        });
        Schema::create('sale_items', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('sale_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->constrained();
            $t->foreignId('unit_id')->nullable()->constrained();
            $t->string('name', 200);
            $t->unsignedInteger('qty');
            $t->unsignedInteger('returned')->default(0);
            $t->unsignedBigInteger('price');
            $t->unsignedBigInteger('cost')->default(0);
            $t->boolean('is_gift')->default(false);
            $t->timestamps();
        });
        Schema::create('quotes', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('no', 30);
            $t->string('name', 120)->nullable();
            $t->string('phone', 20)->nullable();
            $t->json('items');
            $t->unsignedBigInteger('discount')->default(0);
            $t->unsignedBigInteger('total');
            $t->date('until')->nullable();
            $t->foreignId('sale_id')->nullable()->constrained();
            $t->string('note', 300)->nullable();
            $t->timestamps();
        });
        Schema::create('warranties', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('sale_id')->nullable()->constrained();
            $t->foreignId('unit_id')->nullable()->constrained();
            $t->foreignId('product_id')->nullable()->constrained();
            $t->foreignId('repair_id')->nullable()->index();
            $t->string('kind', 12);                                     // replacement, brand, shop, part, repair
            $t->string('name', 80)->nullable();
            $t->date('starts_on');
            $t->date('ends_on');
            $t->string('void_reason', 200)->nullable();
            $t->timestamps();
        });
        Schema::create('centers', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('brand', 60);
            $t->string('name', 120);
            $t->string('address', 300)->nullable();
            $t->string('phone', 60)->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('claims', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('party_id')->nullable()->constrained();
            $t->foreignId('unit_id')->nullable()->constrained();
            $t->foreignId('product_id')->constrained();
            $t->foreignId('sale_id')->nullable()->constrained();
            $t->foreignId('warranty_id')->nullable()->constrained();
            $t->string('no', 30);
            $t->string('problem', 500);
            $t->json('received');                                       // box, charger and what else came with it
            $t->json('void_checks')->nullable();
            $t->string('state', 10)->default('shop');                   // shop, sent, ready, returned
            $t->string('sent_to', 160)->nullable();
            $t->foreignId('dealer_id')->nullable()->constrained('parties');
            $t->string('result', 12)->nullable();                       // repaired, replaced, refunded, refused
            $t->foreignId('new_unit_id')->nullable()->constrained('units');
            $t->json('log');                                            // [{state, at, note, by}]
            $t->timestamp('moved_at');
            $t->timestamps();
        });
        Schema::create('deeds', function (Blueprint $t) use ($own): void {   // a used phone bought from a person
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('unit_id')->constrained();
            $t->foreignId('party_id')->nullable()->constrained();
            $t->foreignId('sale_id')->nullable()->constrained();
            $t->string('no', 30);
            $t->string('name', 120);
            $t->string('phone', 20);
            $t->string('address', 300)->nullable();
            $t->text('nid_no')->nullable();                             // sealed
            $t->unsignedBigInteger('price');
            $t->json('checks');
            $t->text('consent');
            $t->timestamp('at');
            $t->timestamps();
        });
        Schema::create('blacklist', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('number', 60);
            $t->string('reason', 300);
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });
        Schema::create('reports', function (Blueprint $t): void {   // stolen phones that every shop is warned of; only the number and the day are ever shown
            $t->id();
            $t->foreignId('shop_id')->constrained()->cascadeOnDelete();
            $t->uuid('uuid')->unique();
            $t->string('number', 60)->index();
            $t->string('gd_no', 80);
            $t->date('gd_on');
            $t->string('note', 300)->nullable();
            $t->string('state', 10)->default('waiting');                // waiting, approved, refused, withdrawn
            $t->string('decided_by', 120)->nullable();
            $t->timestamp('decided_at')->nullable();
            $t->timestamps();
        });
        Schema::create('objections', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('report_id')->constrained()->cascadeOnDelete();
            $t->foreignId('shop_id')->constrained()->cascadeOnDelete();
            $t->string('text', 500);
            $t->string('state', 10)->default('waiting');                // waiting, accepted, refused
            $t->timestamps();
        });
        Schema::create('loans', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('party_id')->constrained();
            $t->foreignId('sale_id')->constrained();
            $t->foreignId('collector_id')->nullable()->constrained('members');
            $t->string('no', 30);
            $t->unsignedBigInteger('price');
            $t->unsignedBigInteger('down');
            $t->unsignedBigInteger('charge')->default(0);
            $t->unsignedBigInteger('total');                            // what is paid in instalments: price - down + charge
            $t->unsignedInteger('count');
            $t->string('every', 5);                                     // week, month
            $t->unsignedBigInteger('fee_day')->default(0);
            $t->unsignedBigInteger('fee_max')->default(0);
            $t->json('buyer');                                          // name, phone, address
            $t->json('guarantor');
            $t->text('nids')->nullable();                               // sealed
            $t->json('lock')->nullable();                               // the service of somebody else that locks the phone: name, ref, agreed_at, unlocked_at
            $t->string('state', 10)->default('open');                   // open, closed
            $t->timestamps();
        });
        Schema::create('instalments', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('loan_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('n');
            $t->date('due_on');
            $t->unsignedBigInteger('amount');
            $t->unsignedBigInteger('paid')->default(0);
            $t->unsignedBigInteger('fee_paid')->default(0);
            $t->unsignedBigInteger('fee_waived')->default(0);
            $t->date('paid_on')->nullable();
            $t->timestamps();
            $t->unique(['loan_id', 'n']);
        });
        Schema::create('repairs', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('technician_id')->nullable()->constrained('members');
            $t->foreignId('party_id')->constrained();
            $t->string('no', 30);
            $t->string('device', 160);
            $t->string('imei', 60)->nullable();
            $t->string('problem', 500);
            $t->json('received')->nullable();
            $t->text('unlock')->nullable();                             // sealed; gone when the phone is handed over
            $t->unsignedBigInteger('estimate')->default(0);
            $t->string('agreed', 8)->default('none');                   // none, asked, yes, no
            $t->timestamp('agreed_at')->nullable();
            $t->unsignedBigInteger('service')->default(0);
            $t->unsignedBigInteger('parts_price')->default(0);
            $t->unsignedBigInteger('parts_cost')->default(0);
            $t->unsignedBigInteger('discount')->default(0);
            $t->unsignedBigInteger('paid')->default(0);
            $t->unsignedBigInteger('commission')->default(0);
            $t->string('state', 10)->default('in');                     // in, working, ready, delivered, cancelled
            $t->date('due_on')->nullable();
            $t->unsignedInteger('warranty_days')->default(0);
            $t->string('token', 40)->unique();
            $t->json('log');
            $t->timestamp('moved_at');
            $t->timestamps();
        });
        Schema::create('repair_parts', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('repair_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->constrained();
            $t->unsignedInteger('qty');
            $t->unsignedBigInteger('price');
            $t->unsignedBigInteger('cost');
            $t->boolean('is_removed')->default(false);
            $t->timestamps();
        });
        Schema::create('transfers', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('from_id')->constrained('branches');
            $t->foreignId('to_id')->constrained('branches');
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('no', 30);
            $t->json('units');                                          // ids
            $t->json('items');                                          // [{product_id, qty}]
            $t->string('state', 10)->default('transit');                // transit, received
            $t->timestamp('received_at')->nullable();
            $t->foreignId('received_by')->nullable()->constrained('members');
            $t->string('note', 300)->nullable();
            $t->timestamps();
        });
        Schema::create('counts', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->unsignedInteger('expected');
            $t->unsignedInteger('found');
            $t->json('missing');                                        // units
            $t->json('strange');                                        // numbers that should not be here
            $t->json('differences');                                    // accessories: [{product_id, had, counted}]
            $t->timestamps();
        });
        Schema::create('closings', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->date('day');
            $t->bigInteger('expected');
            $t->bigInteger('counted');
            $t->string('note', 300)->nullable();
            $t->timestamps();
        });
        Schema::create('targets', function (Blueprint $t) use ($own): void {
            $own($t);
            $t->string('brand', 60);
            $t->string('month', 7);
            $t->unsignedInteger('pieces')->default(0);
            $t->unsignedBigInteger('amount')->default(0);
            $t->unsignedBigInteger('incentive')->default(0);
            $t->timestamps();
        });
        Schema::create('dealer_claims', function (Blueprint $t) use ($own): void {   // what a dealer still owes for incentives, price drops and warranties
            $own($t);
            $t->foreignId('party_id')->constrained();
            $t->string('kind', 12);                                     // incentive, price, warranty
            $t->string('text', 300);
            $t->unsignedBigInteger('amount');
            $t->string('state', 10)->default('waiting');                // waiting, received, refused
            $t->foreignId('claim_id')->nullable()->constrained();
            $t->date('day');
            $t->timestamps();
        });
        Schema::create('entries', function (Blueprint $t) use ($own): void {   // the one book; append-only
            $own($t);
            $t->uuid('batch');
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->foreignId('party_id')->nullable()->constrained();
            $t->string('kind', 16);
            $t->string('account', 8)->nullable();                       // cash, bkash, nagad, rocket, bank
            $t->bigInteger('money')->default(0);                        // into the account, or out of it
            $t->bigInteger('owed')->default(0);                         // what the party owes us more, or less
            $t->string('ref', 80)->nullable();
            $t->string('text', 300)->nullable();
            $t->date('day');
            $t->foreignId('undoes_id')->nullable()->constrained('entries');
            $t->timestamps();
            $t->index(['shop_id', 'day']);
            $t->index(['shop_id', 'party_id']);
        });
        Schema::create('files', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->uuid('uuid')->unique();
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('subject', 12);
            $t->uuid('subject_uuid');
            $t->string('kind', 12);
            $t->unsignedInteger('bytes');
            $t->timestamps();
            $t->index(['shop_id', 'subject', 'subject_uuid']);
        });
        Schema::create('file_views', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('what', 40);                                     // nid, face, signature, unlock
            $t->string('subject', 12);
            $t->uuid('subject_uuid');
            $t->string('why', 200);
            $t->timestamp('created_at')->nullable();
        });
        Schema::create('sent', function (Blueprint $t) use ($own): void {   // messages a person sent by hand, from their own phone
            $own($t);
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('event', 20);
            $t->string('ref', 80);
            $t->string('phone', 20);
            $t->string('via', 10);
            $t->timestamps();
        });
        Schema::create('messages', function (Blueprint $t): void {   // automatic ones
            $t->uuid('id')->primary();
            $t->foreignId('shop_id')->constrained()->cascadeOnDelete();
            $t->string('channel', 10);
            $t->string('event', 20);
            $t->string('address', 190);
            $t->text('body');
            $t->unsignedInteger('parts')->default(1);
            $t->unsignedInteger('cost')->default(0);
            $t->string('state', 10);
            $t->string('reason', 200)->nullable();
            $t->string('month', 7);
            $t->string('ref', 80)->nullable();
            $t->timestamps();
            $t->index(['shop_id', 'month', 'channel']);
            $t->index('state');
        });
        Schema::create('audits', function (Blueprint $t) use ($own): void {
            $own($t, false);
            $t->foreignId('member_id')->nullable()->constrained();
            $t->string('action', 40);
            $t->string('subject', 200)->nullable();
            $t->json('details')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->index(['shop_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::disableForeignKeyConstraints();
        foreach (array_reverse(self::MADE) as $table) {
            Schema::dropIfExists($table);
        }
        Schema::enableForeignKeyConstraints();
    }
};
