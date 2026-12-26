<?php

return [
    // The product code in the shop and on the licence server. Never shown to customers.
    'code' => 'geckox-gadget',

    // The website that keeps accounts, sign-in (Google, Facebook, e-mail) and packages. See docs/hub.md.
    'hub' => [
        'url' => env('HUB_URL', 'https://geckox.net'),
        'secret' => env('GADGET_TOOL_SECRET'),
        'fresh_minutes' => 15,
    ],

    // The name and colours until a super admin saves others on the Branding page. The same values are in ui/src/tokens.css.
    'brand' => ['name' => 'মোবাইল শপ ম্যানেজার', 'name_en' => 'Mobile Shop Manager', 'colours' => ['main' => '#0B4FD8', 'accent' => '#DCE6FB', 'deep' => '#15171C', 'ground' => '#F2F4F7', 'ink' => '#15171C']],

    'plans' => ['mobile', 'web', 'both'],

    // The phone app. The id is also the address the browser goes back to after signing in; it is the same in ui/capacitor.config.ts and can never change once the app is in a store.
    'app' => ['id' => 'net.geckox.gadget'],
];
