-- Run once in Supabase SQL Editor.
create table if not exists public.ledger_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null
);
create index if not exists ledger_backups_user_created_idx on public.ledger_backups (user_id, created_at desc);
alter table public.ledger_backups enable row level security;
drop policy if exists "Users can read their own Ledger backups" on public.ledger_backups;
create policy "Users can read their own Ledger backups" on public.ledger_backups for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can create their own Ledger backups" on public.ledger_backups;
create policy "Users can create their own Ledger backups" on public.ledger_backups for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own Ledger backups" on public.ledger_backups;
create policy "Users can delete their own Ledger backups" on public.ledger_backups for delete to authenticated using (auth.uid() = user_id);
