# QA Bug Tracker – sample Google Sheets Editor Add-on

A small, working Google Apps Script add-on that logs and tracks QA bugs in a Google Sheet.
It is a portfolio sample that shows the techniques needed to turn a sheet prototype into a
paid Marketplace add-on.

## What it shows

| Skill | Where |
|---|---|
| Editor Add-on structure (manifest, add-on menu, sidebar, `onInstall`/`onOpen` with `AuthMode`) | `addon/appsscript.json`, `addon/Code.gs` |
| Minimal OAuth scopes (`spreadsheets.currentonly` instead of full Drive access) – easier Google verification | `addon/appsscript.json` |
| **One codebase, three plans** (Free / Pro / Ultimate) with feature switches instead of three copies | `addon/Plans.gs` |
| **Fast on large sheets**: one `getValues()` / `setValues()` per action, no row-by-row loops, archive rewrites the table once instead of `deleteRow()` in a loop | `getSummary`, `bulkSetStatus`, `archiveClosed` |
| Safe concurrent use: `LockService` so two testers saving at once never get the same bug ID | `addBug` |
| Input safety: blocks formula injection (`=`, `+`, `-`, `@` at the start of text) | `clean_` |
| **Licensing**: signed (HMAC-SHA256) request to a private plan-check endpoint, 6-hour cache, falls back to the last known plan if the server is down | `addon/Licensing.gs`, `plan-endpoint/Endpoint.gs` |
| Privacy: sheet data never leaves the user's spreadsheet – only the e-mail is sent for the plan check | `Licensing.gs` |

## Try it (5 minutes)

1. Create a new Google Sheet → **Extensions → Apps Script**.
2. Add the files from `addon/` (Code.gs, Plans.gs, Licensing.gs, Sidebar.html).
   To edit `appsscript.json`: **Project Settings → Show "appsscript.json" manifest file in editor**, then paste it.
3. Reload the sheet → **Extensions → QA Bug Tracker (Sample) → Set up tracker sheet**, then **Open bug tracker**.
4. Log a few bugs from the sidebar. The plan badge shows **Free**; bulk actions are locked.
5. To see Pro features without a server: in Apps Script run `CacheService.getUserCache().put('plan','pro',600)`
   from a temporary function, then reopen the sidebar.

### Test it as a real add-on
**Deploy → Test deployments → Editor add-on → Install**, pick a test spreadsheet, and the add-on appears under
**Extensions** exactly as a Marketplace user would see it.

### Plan-check endpoint (optional)
1. New standalone Apps Script project → paste `plan-endpoint/Endpoint.gs`.
2. Create a sheet `Licences` with columns `email | plan | validUntil | paymentId`.
3. Script properties: `LICENCE_SECRET` (any long random string), `LICENCE_SHEET_ID`.
4. **Deploy → New deployment → Web app** (Execute as: Me, Who has access: Anyone).
5. In the add-on project, set script properties `LICENCE_URL` (the web-app URL) and the same `LICENCE_SECRET`.

## Path to a paid Marketplace add-on

1. **Standalone project** owned by the client's account, linked to the client's own Google Cloud project.
2. **OAuth consent screen** with only the scopes in the manifest; `script.external_request` is needed for the plan check.
3. **Payments**: Razorpay / Stripe checkout page → payment **webhook** → small Cloud Function / Cloud Run service
   that verifies the webhook signature (Apps Script web apps cannot read request headers, so they can't verify it)
   and writes the licence row.
4. **Google Workspace Marketplace SDK**: app configuration (Editor add-on, script ID + version), store listing
   (icons, screenshots, description), privacy policy and terms URLs, support URL.
5. **OAuth verification** + Marketplace review – submit both; review time is set by Google.

## Files

```
addon/
  appsscript.json   manifest (scopes, add-on config)
  Code.gs           menu, sidebar, setup, add/summary/bulk/archive
  Plans.gs          Free / Pro / Ultimate feature switches
  Licensing.gs      signed plan check
  Sidebar.html      UI
plan-endpoint/
  Endpoint.gs       private plan-check web app (owner's account)
```
