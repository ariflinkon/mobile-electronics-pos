<?php

namespace App\Support;

/** What a shop starts with, and what the super admin can change for all shops (App\Support\Platform::rules). */
class Defaults
{
    public const SETTINGS = [
        'language' => 'bn',
        'memo_terms' => "বিক্রি করা পণ্য ফেরত নেওয়া হয় না, শর্ত অনুযায়ী বদলে দেওয়া হয়।\nপানি, আঘাত বা খোলা সিলে ওয়ারেন্টি থাকে না।\nওয়ারেন্টির জন্য এই মেমো ও বক্স সাথে আনুন।",
        'bin' => null, 'vat_rate' => 0, 'vat_on' => false,
        'neir_block' => false,                                          // no sale of a phone that is not verified
        'dereg' => false,                                               // the check list of de-registration
        'claim_days' => 7,                                              // a claim that stands still longer is shown in red
        'warranty_notice' => 15,                                        // days before the end
        'due_days' => 7,
        'fee_day' => 0, 'fee_max' => 0,
        'printer' => ['width' => 58],
        'catalog' => ['on' => false, 'prices' => true, 'text' => null],
        'lock_service' => ['on' => false, 'name' => null, 'url' => null],
        'texts' => [],                                                  // own words of messages
    ];

    /** Rules that change outside this product. A super admin edits them in the admin of geckox.net; nothing of it stands in the code of the app. */
    public const RULES = [
        'neir_sms_number' => '16002',
        'neir_sms_text' => 'KYD {imei}',
        'neir_portal' => 'https://neir.btrc.gov.bd',
        'neir_guide' => "ফোনের SMS অ্যাপে লেখা তৈরি থাকবে, শুধু পাঠান।\nফিরতি SMS দেখে ফল বেছে সেভ করুন, স্ক্রিনশট প্রমাণ হিসেবে রাখুন।",
        'neir_statuses' => "unknown|warn|যাচাই বাকি|Not checked\nvalid|good|বৈধ, নিবন্ধিত|Valid\nprocess|warn|প্রক্রিয়াধীন|In process\ninvalid|bad|পাওয়া যায়নি|Not found",
        'neir_columns' => "no|ক্রম\nmodel|মডেল\nimei1|IMEI 1\nimei2|IMEI 2\ntag|ধরন\nneir|NEIR স্ট্যাটাস\nneir_on|যাচাইয়ের তারিখ\nstatus|অবস্থা\ndealer|ডিলার\ncame_on|স্টকে আসার তারিখ\nsold_on|বিক্রির তারিখ",
        'dereg_steps' => "আগের মালিকের নামে নিবন্ধন আছে কি না দেখা হয়েছে\nআগের মালিক ডি-রেজিস্ট্রেশন করেছেন\nডি-রেজিস্ট্রেশনের SMS বা স্ক্রিনশট রাখা হয়েছে\nনতুন ক্রেতাকে নিবন্ধনের নিয়ম বলা হয়েছে",
        'btrc_url' => null, 'btrc_field' => 'status', 'btrc_map' => "valid|valid\nprocessing|process\ninvalid|invalid",
        'deed_text' => "আমি {name}, ফোন {phone}, ঠিকানা {address}, এই মর্মে অঙ্গীকার করছি যে নিচের ফোনটির আমিই বৈধ মালিক। ফোনটি চুরি, ছিনতাই বা হারানো নয় এবং এর ওপর কারও কোনো দাবি বা কিস্তি বাকি নেই।\n\nফোন: {model}\nIMEI: {imei}\nদাম: {price}\n\nআমি স্বেচ্ছায় {shop}-এর কাছে ফোনটি বিক্রি করলাম এবং টাকা বুঝে পেলাম। পরে ফোনটি নিয়ে আইনি সমস্যা হলে তার দায় আমার। আমার ছবি, NID ও সই এই চুক্তির প্রমাণ হিসেবে দোকানে রাখতে আমি সম্মতি দিচ্ছি।",
        'loan_text' => "ক্রেতা {name} ({phone}), ঠিকানা {address}, {shop} থেকে {model} (IMEI {imei}) কিস্তিতে কিনলেন।\n\nদাম {price}, শুরুতে দিলেন {down}, সার্ভিস চার্জ {charge}। বাকি {total} মোট {count} কিস্তিতে দেবেন। প্রথম কিস্তি {first}, শেষ কিস্তি {last}।\n\nসব মিলিয়ে ক্রেতা দেবেন {all}। সব টাকা শোধ না হওয়া পর্যন্ত ফোনটি অন্যের কাছে বিক্রি বা বন্ধক দেওয়া যাবে না। ক্রেতা টাকা দিতে না পারলে জামিনদার {guarantor} ({guarantor_phone}) বাকি টাকা শোধ করতে বাধ্য থাকবেন।",
        'lock_on' => false,
        'lock_text' => "কিস্তি বাকি থাকলে {service} সেবার মাধ্যমে এই ফোনের ব্যবহার সাময়িক বন্ধ করা যাবে, এতে আমি রাজি। সব টাকা শোধ হলে দোকান লক তুলে দেবে।",
        'support_whatsapp' => null, 'drive_id' => null,
    ];

    public const TEXTS = [
        'memo' => "{shop}: আপনার মেমো {no}, মোট {total}। মেমো ও ওয়ারেন্টি দেখুন: {link}",
        'due' => '{shop}: {name}, আপনার কাছে {amount} বাকি আছে। সময়মতো দিলে উপকার হয়। {phone}',
        'loan_soon' => '{shop}: {name}, {day} তারিখে আপনার {amount} কিস্তি। {phone}',
        'loan_late' => '{shop}: {name}, আপনার {amount} কিস্তি {day} তারিখে দেওয়ার কথা ছিল। আজ দিয়ে দিন। {phone}',
        'loan_paid' => '{shop}: {amount} কিস্তি বুঝে পেলাম, রসিদ {no}। এখনো বাকি {left}।',
        'warranty' => '{shop}: {name}, আপনার {model}-এর {kind} ওয়ারেন্টি {day} তারিখে শেষ। সমস্যা থাকলে এর আগেই আসুন। {phone}',
        'claim_open' => '{shop}: আপনার {model} ওয়ারেন্টি ক্লেইমে নেওয়া হয়েছে, নম্বর {no}।',
        'claim_sent' => '{shop}: ক্লেইম {no}, {model} সার্ভিস সেন্টারে পাঠানো হয়েছে।',
        'claim_ready' => '{shop}: ক্লেইম {no}, আপনার {model} তৈরি। এসে নিয়ে যান। {phone}',
        'repair_in' => '{shop}: {device} মেরামতে নেওয়া হয়েছে, টোকেন {no}। কী অবস্থা দেখুন: {link}',
        'repair_ask' => '{shop}: টোকেন {no}, {device} মেরামতে {amount} লাগবে। করব কি না এই লিংকে জানান: {link}',
        'repair_ready' => '{shop}: টোকেন {no}, আপনার {device} তৈরি। বাকি {amount}। এসে নিয়ে যান। {phone}',
    ];

    public const CATEGORIES = ['phone', 'button', 'tablet', 'watch', 'laptop', 'tv', 'fridge', 'ac', 'washer', 'appliance', 'charger', 'cable', 'earphone', 'cover', 'glass', 'battery', 'display', 'part', 'memory', 'other'];

    public const PHONES = ['phone', 'button', 'tablet'];

    public const ACCOUNTS = ['cash', 'bkash', 'nagad', 'rocket', 'bank'];
}
