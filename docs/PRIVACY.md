# Privacy and data handling

## What Ledger stores

Ledger can store transaction details and information entered in other features, including budgets, custom categories, savings goals and pots, recurring schedules, subscriptions, reminders, planned cash flow, assets, liabilities, people/balances, scenarios and report snapshots. A JSON backup may contain all of these records.

## Where data is stored

### On your device

Ledger is local-first. The authoritative store is the browser's IndexedDB database named `ledger-storage`. Main data and on-device restore points are stored in IndexedDB. Ledger retains up to five recent restore points and prunes older points when a new one is created.

A legacy `localStorage` compatibility copy may be read during migration, but it is not rewritten during normal loads or saves and is not required for a successful IndexedDB save. An explicit recovery copy can be written if a recovery workflow requests it. Cross-tab notifications use BroadcastChannel, not the compatibility copy. Browser storage usage and quota estimates may be available through the browser Storage API; these estimates are approximate and may include other site data.

This data is tied to the browser profile and device. It is not automatically available in another browser or on another device. Anyone with access to your unlocked browser profile may be able to access it. Browser storage can be cleared by the user, browser settings, or in some circumstances the browser itself.

### Optional cloud backups

Cloud backups are optional and require sign-in. When used, Ledger sends a snapshot of app data to the configured Supabase project. The app requests backup records for the signed-in user and relies on the project's database access policies to scope records to that account. Cloud operations require an internet connection.

The cloud backup retention policy keeps up to ten recent backups per account when cleanup succeeds. If cleanup fails, older records may remain until a later cleanup or manual deletion. Signing out does not delete cloud backup records. Use the app's cloud-backup controls to manage available records.

## Network and offline behaviour

The service worker caches the app shell and same-origin static files so a previously loaded version may open offline. It deliberately does not cache Supabase API requests. Cloud sign-in, backup, restore, and deletion require connectivity. The service worker does not synchronise local data between devices.

The application no longer imports Google Fonts from an external font service. It uses locally available system font fallbacks, so loading the interface does not require a third-party font request.

## Exports and imports

- JSON exports contain readable financial data. They are not encrypted by Ledger.
- Keep exported files in a private location and avoid sharing them publicly.
- CSV and Excel import reads the supported transaction or balance-history columns described in the README and import screen.
- Import validation helps reject malformed files, but you should still review imported data.

## Retention and deletion

- Local data remains in browser IndexedDB until you clear it, remove it through Ledger's data controls, or the browser/device removes that storage.
- On-device restore points are separate IndexedDB records, limited to five recent points by the app's pruning policy.
- The optional localStorage compatibility copy may remain until overwritten or removed by browser/site-data clearing; it is not the authoritative record.
- Downloaded backup files are outside Ledger's control and must be deleted where you saved them.
- Cloud backups remain in the configured Supabase project until deleted using the cloud-backup controls or by the project administrator.
- Deleting a transaction or clearing records in the app does not delete previously exported files or cloud backup snapshots.

## Security notes

Ledger uses browser storage and the browser's security model. It does not provide a separate app password or encrypt local records or JSON exports itself. Use a device passcode, keep your browser and operating system updated, and avoid using Ledger on shared or untrusted devices. Cloud transport uses the configured Supabase client; actual cloud security also depends on the project's authentication, database policies, and administrator configuration.

This document describes intended app behaviour, not a guarantee that every browser or deployment behaves identically. Review the source and deployment configuration before entering sensitive information.
