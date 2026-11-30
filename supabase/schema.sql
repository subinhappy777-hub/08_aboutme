-- Run this once in the SQL Editor of the NEW Supabase project for 08_aboutme.
-- Demo identities and all protected samples are fictional.

create table if not exists public.users (
  id text primary key,
  username text unique not null,
  display_name text not null
);

create table if not exists public.credentials (
  credential_id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists credentials_user_idx on public.credentials(user_id);

create table if not exists public.challenges (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  purpose text not null check (purpose in ('registration', 'authentication')),
  challenge text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table if not exists public.sessions (
  token_hash text primary key,
  user_id text not null references public.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on public.sessions(user_id);

insert into public.users(id, username, display_name) values
  ('demo-account-a', 'demo-subin', '데모 계정 A'),
  ('demo-account-b', 'demo-guest', '데모 계정 B')
on conflict (id) do nothing;

-- Browser roles have no direct access. The Express server uses its server-only secret key.
alter table public.users enable row level security;
alter table public.credentials enable row level security;
alter table public.challenges enable row level security;
alter table public.sessions enable row level security;
revoke all on public.users, public.credentials, public.challenges, public.sessions from anon, authenticated;
grant all on public.users, public.credentials, public.challenges, public.sessions to service_role;
