# Supabase cloud backup setup

Ledger keeps working locally without Supabase. To enable private cloud backups:

1. Create a Supabase project and open **Project Settings → API**.
2. Copy the **Project URL** and the **publishable key** (or legacy anon/public key). Never use or share the service-role/secret key in this app.
3. In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your publishable/anon key
4. In Supabase, open **SQL Editor**, paste and run `supabase/ledger_backups.sql`.
5. In Supabase **Authentication → URL Configuration**, add your deployed Ledger GitHub Pages URL to the allowed redirect URLs (usually `https://ernass-1.github.io/Ledger/`). Also set the Site URL to that address.
6. Push/re-run the GitHub Actions **Build and deploy Ledger** workflow. Once it completes, open Ledger → Settings → Cloud backups and request a sign-in link by email.

Cloud backups:
- Each signed-in account can only access its own rows (enforced by row-level security in the SQL).
- Ledger creates a cloud restore point when saved data changes, and retains the latest 10.
- You can also create a backup manually or restore an older one.
- Restoring replaces the current device data, so export a file backup first if you need an extra fallback.
- The free Supabase tier has usage limits and may pause inactive projects; it is not a guarantee of permanently unlimited free storage.

The Supabase URL and publishable/anon key are designed for client apps. Do not put database passwords, access tokens, or the service-role key in GitHub Pages or in the browser.
