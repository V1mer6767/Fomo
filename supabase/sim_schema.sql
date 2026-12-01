-- Trading Simulator (Bar Replay). Run once in the Supabase SQL editor (safe to re-run).
-- All data is per-user and protected by Row Level Security.

create table if not exists public.sim_sessions (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('replay','practice')),
  asset_id text not null,
  tf text not null,
  start_ts bigint not null,
  end_ts bigint,
  cursor_ts bigint,
  status text not null default 'active' check (status in ('active','finished')),
  initial_balance numeric not null,
  balance numeric not null,
  fee_rate numeric not null,
  state jsonb not null,               -- orders, positions, equity curve, indicators, drawings, speed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists sim_sessions_user_upd on public.sim_sessions(user_id, updated_at desc);

create table if not exists public.sim_trades (
  session_id text not null,
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id text not null,
  tf text,
  side text not null check (side in ('long','short')),
  entry numeric not null, exit numeric not null, qty numeric not null, notional numeric not null,
  leverage int not null, sl numeric, tp numeric,
  opened_at bigint not null, closed_at bigint not null,
  entry_fee numeric not null, exit_fee numeric not null, fees numeric not null,
  gross numeric not null, pnl numeric not null,
  close_reason text not null check (close_reason in ('manual','sl','tp','liquidation')),
  reason text, note text, tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (user_id, session_id, id),
  foreign key (user_id, session_id) references public.sim_sessions(user_id, id) on delete cascade
);
create index if not exists sim_trades_user_closed on public.sim_trades(user_id, closed_at desc);

alter table public.sim_sessions enable row level security;
alter table public.sim_trades enable row level security;
drop policy if exists "sim_sessions: own rows" on public.sim_sessions;
drop policy if exists "sim_trades: own rows" on public.sim_trades;
create policy "sim_sessions: own rows" on public.sim_sessions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "sim_trades: own rows" on public.sim_trades for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sim_sessions, public.sim_trades to authenticated;
