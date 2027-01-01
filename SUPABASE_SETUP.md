# Supabase cloud backup setup

Ledger keeps working locally without Supabase. To enable private cloud backups:

1. The Ledger app is already configured with the Supabase project URL and its public publishable key.
2. The private backup table and per-user Row Level Security policies have been created in the connected project.
3. In Supabase **Authentication → URL Configuration**, add the deployed Ledger URL `https://ernass-1.github.io/Ledger/` to the allowed redirect URLs and set it as the Site URL.
4. Open Ledger → Settings → Cloud backups and request a sign-in link by email.

Cloud backups:
- Each signed-in account can only access its own rows (enforced by row-level security in the SQL).
- Ledger creates a cloud restore point when saved data changes, and retains the latest 10.
- You can also create a backup manually or restore an older one.
- Restoring replaces the current device data, so export a file backup first if you need an extra fallback.
- The free Supabase tier has usage limits and may pause inactive projects; it is not a guarantee of permanently unlimited free storage.

The app contains only the public publishable key. Never add a database password, private access token, or service-role/secret key to GitHub Pages or browser code.
