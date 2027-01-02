# Ledger

Ledger is a mobile-first personal finance tracker and installable Progressive Web App (PWA). It helps you record transactions, plan spending, track savings, and review your financial position.

## Features

- **Transactions:** income, expenses, transfers, editing, search, advanced filters, saved filters, tags, confirmed bulk actions with undo, and filtered CSV export. Transaction origins are labelled as manual, imported, recurring or subscription activity.
- **Accounts and budgets:** card and cash balances, account reconciliation, category budgets, rollover settings, reusable budget templates, month-to-month budget copying, budget history, and budget-versus-actual reporting.
- **Savings:** goals, pots, contribution history, milestones, projections, and scenario comparisons.
- **Recurring activity:** recurring transactions, subscriptions, upcoming payments, reminders, and cash-flow planning.
- **Insights:** monthly and yearly reports, spending trends, category comparisons, a financial-health overview, forecasts, and net-worth tracking with manual snapshots and valuation notes.
- **Financial records:** assets and liabilities with valuation dates and estimated/actual labels; people/balances (IOUs) with partial repayment history, overdue summaries and optional transaction links.
- **Backups:** JSON import/export, validated spreadsheet previews, five on-device IndexedDB restore points with verification and restore previews, storage quota estimates, and optional account-based cloud backups.
- **Personalisation:** light/dark themes and a configurable dashboard.

## Privacy and storage

Ledger is local-first. Your finance data is stored in browser IndexedDB on the device you use. On-device restore points are also stored in IndexedDB and limited to five recent points. A legacy localStorage compatibility copy may be read during migration but is not written during normal saves. Open tabs synchronise through BroadcastChannel and stale writes are rejected by revision checks. Browser storage usage estimates are approximate.

Cloud backup is optional. If you choose to sign in and use it, Ledger sends backup snapshots to the configured Supabase service under your account. Do not enable cloud backup if you do not want your finance data stored remotely. See [the privacy and data guide](docs/PRIVACY.md) for details and limitations.

A downloaded JSON backup contains your finance data in readable form. Store it somewhere private. Browser data clearing, private browsing, browser storage eviction, device loss, or uninstalling the browser can make local data and restore points unavailable. Export a backup regularly and keep a copy somewhere safe.

## Install and offline use

1. Open the deployed Ledger site in a supported browser while online.
2. Allow the app to finish loading once so its app shell and static assets can be cached.
3. Use the browser's **Install app** or **Add to Home Screen** option when offered.
4. Open Ledger once from the installed icon while online before relying on offline access.

The service worker caches the app shell and same-origin static assets. It does not cache Supabase/API requests. Previously loaded Ledger can therefore open offline, and local data remains available through browser storage. Cloud sign-in, cloud backup, and cloud restore require a network connection. First-time loading/installing requires connectivity. Browser support and install prompts differ; iOS Safari and Android Chrome should be tested separately on the actual device.

See [the physical-device verification checklist](docs/PHYSICAL_DEVICE_TESTING.md).

## Development

Requirements: a current Node.js LTS release and npm.

```sh
npm install
npm run dev
```

Run checks:

```sh
npm test
npm run build
npm run test:e2e
```

Playwright end-to-end tests may require browser installation in a fresh environment:

```sh
npx playwright install
```

## Deployment

The GitHub Actions workflow builds and deploys the `main` branch to GitHub Pages. In repository settings, choose **Pages → Build and deployment → GitHub Actions**. The Vite base path is configured for the repository's GitHub Pages URL.

After deployment, open the site online once to install/update the service worker and cache the current app shell.

## Important limitations

- Ledger is a tracking and planning tool, not a bank connection or regulated financial service.
- Selecting a currency changes the display currency; it does not fetch exchange rates or convert existing amounts.
- Forecasts and projections are estimates based on recorded and scheduled data, not guarantees.
- Savings pots are virtual allocations; they do not move money between bank accounts.
- Local data is scoped to a browser profile and device. It is not automatically synchronised between devices.
- Cloud backups are separate from local storage and need a network connection.
- Automated browser tests do not replace testing on physical phones.
