-- One trainer and one progress record per person. Everyone can reach only their own rows.
-- Trainers are written by tools/online.py with the secret key; nobody can change one from the app.

create table public.trainers (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    username   text not null check (username ~ '^[a-z0-9_-]{1,40}$'),
    built_on   text not null default 'mac' check (built_on in ('mac', 'browser')),
    files      jsonb not null check (jsonb_typeof(files) = 'object'),
    updated_at timestamptz not null default now()
);

create table public.progress (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 5000000),
    rev        bigint not null default 1,      -- goes up by one with every save, so two devices can't overwrite each other
    updated_at timestamptz not null default now()
);

alter table public.trainers enable row level security;
alter table public.progress enable row level security;

-- Nothing by default, then only what each side needs.
revoke all on public.trainers, public.progress from public, anon, authenticated;
grant select on public.trainers to authenticated;
grant select, insert, update on public.progress to authenticated;
grant all on public.trainers, public.progress to service_role;

create policy "read your own trainer" on public.trainers
    for select to authenticated using ((select auth.uid()) = user_id);

create policy "read your own progress" on public.progress
    for select to authenticated using ((select auth.uid()) = user_id);
create policy "start your own progress" on public.progress
    for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "save your own progress" on public.progress
    for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
