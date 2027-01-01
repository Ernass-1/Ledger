# Privacy and data handling

## What Ledger stores

Ledger can store transaction details and information entered in its other features, including budgets, categories, savings goals and pots, recurring schedules, subscriptions, reminders, planned cash flow, assets, liabilities, and people/balances. A JSON backup may contain all of these records.

## Where data is stored

### On your device

Ledger is local-first. Its primary store is the browser's IndexedDB database named `ledger-storage`. A localStorage copy is retained for compatibility and recovery. Automatic restore points are also stored in browser localStorage (up to five recent points under the app's backup policy).

This data is tied to the browser profile and device. It is not automatically available in another browser or on another device. Anyone with access to your unlocked browser profile may be able to access it.

### Optional cloud backups

Cloud backups are optional and require sign-in. When used, Ledger sends a snapshot of your app data to the configured Supabase project. The app requests backup records for the signed-in user and relies on the project's database access policies to scope records to that account. Cloud operations require an internet connection.

Signing out does not delete cloud backup records. Use the app's cloud-backup controls to manage available records. Do not use cloud backup if you prefer to keep your financial records only on your device.

## Network and offline behaviour

The service worker caches the app shell and same-origin static files so a previously loaded version may open offline. It deliberately does not cache Supabase API requests. Cloud sign-in, backup, restore, and deletion require connectivity. The service worker does not synchronise local data between devices.

## Exports and imports

- JSON exports contain readable financial data. They are not encrypted by Ledger.
- Keep exported files in a private location and avoid sharing them publicly.
- CSV and Excel import reads the supported balance-history columns described in the README and import screen.
- Import validation helps reject malformed files, but you should still review imported data.

## Retention and deletion

- Local data remains in browser storage until you clear it, remove it through Ledger's data controls, or the browser/device removes that storage.
- On-device restore points are separate local copies. Clearing browser data can remove both main data and restore points.
- Downloaded backup files are outside Ledger's control and must be deleted where you saved them.
- Cloud backups remain in the configured Supabase project until deleted using the cloud-backup controls or by the project administrator.
- Deleting a transaction or clearing records in the app does not delete previously exported files or cloud backup snapshots.

## Security notes

Ledger uses browser storage and the browser's security model. It does not provide a separate app password or encrypt local records or JSON exports itself. Use a device passcode, keep your browser and operating system updated, and avoid using Ledger on shared or untrusted devices. Cloud transport uses the configured Supabase client; actual cloud security also depends on the project's authentication, database policies, and administrator configuration.

This document describes intended app behaviour, not a guarantee that every browser or deployment behaves identically. Review the source and deployment configuration before entering sensitive information.
