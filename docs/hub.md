# Connection with geckox.net

Accounts, packages, payment and licences stay on geckox.net. The contract is in `docs/online-tools.md` of GeckoX-Business-Hub. Both sides share `GADGET_TOOL_SECRET` (64 characters) in their `.env`; without it no owner can sign in.

- **Sign in**: `/login` sends the owner to geckox.net, which comes back to `/sso` with a ticket that works once. Staff and further phones join with a code from **People and devices**, then use a PIN.
- **Package**: `App\Services\Hub` asks geckox.net for the licence and keeps the answer for a while. geckox.net calls `access-changed` when something was bought. After the term and its 7 extra days the shop can read and export, not write.
- **Signed calls**: everything in `routes/hub.php` arrives under `/site/…` with `X-GX-Timestamp` and `X-GX-Signature`. A wrong or old signature gets a refusal.
- **Admin**: the pages of the product in the admin panel of geckox.net (Look, Settings, Channels, Customers, Phone reports, Service centres) read and write through those calls. Nothing of them is kept on geckox.net.
- **Sending by itself** (WhatsApp, SMS, e-mail) goes through geckox.net and is off until the admin switches it on under Channels.
