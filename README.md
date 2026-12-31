# Site View

Construction management for Indian builders. React PWA in `web/`, Laravel API in `api/`.
Why it is built this way: [docs/ONSITE_REVIEW_AND_PRODUCT_DECISIONS.md](docs/ONSITE_REVIEW_AND_PRODUCT_DECISIONS.md).
Features, other products and what comes next: [docs/FEATURE_PLAN.md](docs/FEATURE_PLAN.md).

## Run it on your computer

You need PHP 8.2+, Composer and Node 20+. Use two terminals.

```powershell
cd api
composer install
copy .env.example .env        # first time only
php artisan key:generate      # first time only
php artisan migrate --seed    # first time only: creates the demo company
php artisan push:keys         # first time only: keys for phone notifications
php artisan serve
```

```powershell
cd web
npm install
npm run dev
```

Open `http://localhost:5180` (the admin panel is at `/admin`). The sign-in page has one button per demo role. The logins are in
`api/database/seeders/DatabaseSeeder.php`, and the buttons are left out of production builds.

`php artisan migrate:fresh --seed` resets the demo. **It deletes every company in the database**, including any you registered yourself.

To try offline mode, use the built app (the dev server has no service worker):

```powershell
cd web
npm run build
npm run preview
```

The API runs on port **8010** and the pages on **5180**, so Site View does not clash with other Laravel projects on 8000. To use another port, change `SERVER_PORT` in
`api/.env` and set `API_URL` for the web app, for example `$env:API_URL="http://127.0.0.1:8020"; npm run dev`.

## Super Admin panel

Your team adds client companies and switches their features at `/admin`. It has its own accounts, separate from company logins.
Make the first one on the server. It asks for a name, an email and a password. Run it again with the same email to set a new password.

```powershell
cd api
php artisan admin:create
```

- **My business** (full admins only): revenue, clients, renewals and whom to call. Record money under **Payments**. Revenue is what you received
  without GST. Test companies are left out. A payment is never deleted, only cancelled with a reason.
- **Full admin**: everything, including the revenue, the team, owner password resets and closing a company. **Setup**: adds and sets up companies only.
- After **Paid until**, a company is read-only: it can see and download everything, but not add anything. **Closed** stops sign-in.
- **Close sign-up** on the Companies page if only your team should add companies.
- A new feature needs an entry in `api/config/features.php` and `feature:its_name` on its routes.

## Tests

```powershell
cd api
php artisan test
```

```powershell
cd web
node --test tests/*.test.ts
```

## Phone notifications

`php artisan push:keys` makes this server's keys and saves them in `api/.env`. Keep a copy of them. If they are lost, everyone has to
turn notifications on again. Nothing has to be bought.

- **Daily reminders need the scheduler.** On a server, run `php artisan schedule:run` every minute with cron:
  `* * * * * cd /path/to/api && php artisan schedule:run >> /dev/null 2>&1`. On your computer, keep `php artisan schedule:work` open.
  Without it, new bills and messages are still sent at once, but there are no reminders, nothing is sent again after a failure, and
  what is held back at night waits for the next notification.
- **`VAPID_SUBJECT` must be a real contact**: your `https://` address, or `mailto:` and an email. Apple refuses `localhost`.
- Each person turns them on in Settings, on each phone. An **iPhone** gives notifications only after the app is added to the home screen.
- They need HTTPS (or `localhost`) and the built app. The dev server has no service worker.
- On Windows with Apache, set the environment variable `OPENSSL_CONF` to the full path of `openssl.cnf`. `php artisan serve` does it for you.

## Reading bills from a photo

Off until you do both steps:

1. Create a key in the [Claude Console](https://platform.claude.com/), add credit, and put it in `api/.env` as `ANTHROPIC_API_KEY=`.
   Never put it in the `web` folder. Set a monthly spending limit in the Console as well. The account must allow 30-day data retention.
2. The company's owner reads what is sent, and agrees, in Settings.

`BILL_READING_MONTHLY_LIMIT` is the most bills each company can read in a month (100 if not set). `BILL_READING_MODEL` changes the model.
The table `bill_reads` records the tokens of every reading, so you can see what it really costs. Reading never saves a bill: a person
checks the form and saves it.

## Put it online

1. Database: create a MySQL 8 or MariaDB 10.4+ database and set `DB_*` in `api/.env`.
2. In `api/.env` set `APP_ENV=production`, `APP_DEBUG=false` and `APP_URL` to your address.
3. `composer install --no-dev`, `php artisan migrate --force`, `php artisan optimize`. Do **not** seed: the demo logins are public knowledge.
4. `npm run build` in `web`, then copy the contents of `web/dist` into `api/public`.
5. Point the domain at `api/public`. Use HTTPS: offline mode, the camera and voice typing need it.
6. Run `php artisan push:keys`, set `VAPID_SUBJECT`, and add the cron line above. Then run `php artisan optimize` again.
7. Turn on PHP OPcache, and back up the database and `api/storage/app` every day.

## How it fits together

| Rule | Where |
|---|---|
| One company can never read another's data | `api/app/Models/Concerns/BelongsToBusiness.php` |
| What each role may do | `api/config/siteview.php` |
| Our own revenue and client figures | `api/app/Services/OurBusiness.php`, `web/src/lib/plan.ts` |
| Which features exist, and which a company has | `api/config/features.php`, `api/app/Services/Features.php` |
| GST, held back money and TDS on running bills | `api/app/Services/Billing.php` |
| Every total comes from one place | `api/app/Services/Ledger.php` |
| What the Assistant suggests, and to whom | `api/app/Services/Suggest.php` |
| Reading "20 bags cement" into a form | `web/src/lib/understand.ts` (tests: `node --test tests/understand.test.ts` in `web`) |
| Who is notified, and when it is sent | `api/app/Services/Notify.php`, `api/app/Console/Commands/NotifyRun.php` (words: `api/lang`) |
| Reading a bill photo | `api/app/Services/BillReader.php`, `api/app/Http/Controllers/BillReadingController.php` |
| Sending the same entry twice saves it once | `api/app/Http/Middleware/Idempotent.php` |
| Entries wait on the phone until they arrive | `web/src/lib/api.ts`, `web/src/ui/Sync.tsx` |
| Words in Marathi and Hindi | `web/src/lib/words.ts` (office screens, alerts, errors), `web/src/lib/i18n.ts` (site and client screens) |

Money is stored in whole paise, never as a decimal.
