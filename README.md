# Reading tracker

**[Open the tracker at books.danieldostal.sk](https://books.danieldostal.sk/)**

Track reading time, pages and streaks with an offline-first web app. Start as a guest without creating an account.

- Tap **$ read** and **$ stop** to time a session, even while the screen is locked. Choose a book first or just track time.
- Enter your ending page immediately or add it later in **History**. The tracker recalculates pages read between recorded bookmarks.
- See a reading heatmap, monthly totals, streaks and estimated words per minute.
- Import titles, authors and page counts from a [Goodreads CSV export](https://www.goodreads.com/review/import).

## Install and keep your history

On iPhone, open the site in Safari and choose **Share → Add to Home Screen**. Open the installed app online once to cache it for offline use. Close old tabs to let updates activate.

**Guest history stays in the current browser or installed app.** Clearing site data, losing the device or changing the site address can leave you without your log. Stop the timer and use **Library → Transfer guest log** to download a backup. Import it into an empty guest library on another device or address.

The hosted app currently offers email sign-in to project team members only. Signed-in readers can use **Account → Import guest log** to copy new entries into their account. The guest copy stays separate. Check for **Synced** before switching devices. Signing out leaves a local copy of the account history, so use a trusted device.

## Run locally

Use Node.js 24 and npm. Guest mode works without configuration.

```sh
npm ci
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run reading, import, storage and sync tests without a live database. |
| `npm run typecheck` | Check the app, tests and build configuration with strict TypeScript. |
| `npm run build` | Type-check, bundle with Vite and generate the offline worker in `dist/`. |
| `npm run preview` | Serve the last production build locally. |

The React app starts in [src/main.tsx](src/main.tsx). [reading.ts](src/reading.ts) and [metrics.ts](src/metrics.ts) calculate progress. [log.ts](src/log.ts) and [useLog.ts](src/useLog.ts) handle persistence and synchronization.

## Optional Supabase sync

1. Create a dedicated Supabase project and run [001_reading_logs.sql](supabase/migrations/001_reading_logs.sql) once in the SQL Editor.
2. Enable email signups. Set the Auth Site URL to your own site. Supabase's built-in email service only delivers to project team members. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before offering sign-in to others.
3. Copy [.env.example](.env.example) to `.env`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then restart Vite. **All `VITE_` values are public.** Never use a secret key, service-role key, database password or SMTP password here.
4. By default, sign-in uses email links. For codes, configure both the confirmation and magic link templates with [code.html](supabase/templates/code.html), then set `VITE_EMAIL_CODES=true` and rebuild.

Each account owns one revisioned log protected by row-level security. Changes save locally first and sync after edits, on reconnect, on returning to the app and every 30 seconds while visible. Close editing dialogs to resume sync. If two devices change the same revision, **Resolve** lets you download both versions and choose which one to keep.

## Deployment

[GitHub Actions](https://github.com/DanielDostal1/book-progress/actions/workflows/pages.yml) tests and builds pull requests. A push to `main` also publishes the tested `dist/` to Cloudflare Pages. To redeploy after changing a build variable, select **Test and deploy → Run workflow → main**.

- **Repository variables:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and optionally `VITE_EMAIL_CODES`. The production build checks for the Supabase settings so a missing variable cannot silently disable sign-in.
- **Production environment secrets:** `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Limit the [token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) to Cloudflare Pages **Edit** on the hosting account. Only `main` can deploy to this environment.
- **Self-hosting:** Serve only `dist/` at the root of an HTTPS site. Forks can build without credentials. For automatic publishing from a fork, update the repository checks, project name and URL in [pages.yml](.github/workflows/pages.yml) and configure your own environment. The local `npm run deploy` command also targets `book-progress`.

Cloudflare Pages runs [the redirect](public/_worker.js) for the original `book-progress.pages.dev` address. When changing domains, verify HTTPS first, then update the redirect, Supabase Auth Site URL, [config.toml](supabase/config.toml), workflow and links above. Allow time for guest transfers before redirecting an active site.

The build includes [DM Sans](public/licenses/dmsans-OFL.txt) and [DM Mono](public/licenses/dmmono-OFL.txt) font licenses and generates dependency notices in `dist/licenses/`.
