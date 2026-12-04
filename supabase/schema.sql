create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  currency text not null default 'KES' check (currency in ('USD', 'KES', 'EUR', 'GBP', 'CAD', 'AUD'))
);

create table if not exists public.goals (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  target numeric(14, 2) not null check (target > 0),
  unique (id, user_id)
);

create table if not exists public.transactions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null,
  type text not null check (type in ('Expense', 'Income', 'Investment')),
  amount numeric(14, 2) not null check (amount > 0),
  cost numeric(14, 2) not null default 0 check (cost >= 0),
  transaction_date date not null,
  note text not null default '',
  is_person_transfer boolean not null default false,
  person text not null default '',
  goal_id uuid references public.goals (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  amount_limit numeric(14, 2) not null check (amount_limit > 0),
  unique (user_id, category)
);

create table if not exists public.holdings (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  symbol text not null default '',
  category text not null,
  units numeric(20, 8) not null check (units > 0),
  cost_basis numeric(14, 2) not null check (cost_basis > 0),
  current_value numeric(14, 2) not null check (current_value >= 0)
);

create table if not exists public.custom_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('Expense', 'Income', 'Investment')),
  name text not null check (length(trim(name)) > 0)
);

create unique index if not exists custom_categories_unique_name
  on public.custom_categories (user_id, type, lower(name));

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, transaction_date desc);

alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.holdings enable row level security;
alter table public.custom_categories enable row level security;

drop policy if exists "Users manage their own profile" on public.profiles;
create policy "Users manage their own profile"
  on public.profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own goals" on public.goals;
create policy "Users manage their own goals"
  on public.goals for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own transactions" on public.transactions;
create policy "Users manage their own transactions"
  on public.transactions for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      goal_id is null
      or exists (
        select 1 from public.goals
        where goals.id = transactions.goal_id
          and goals.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users manage their own budgets" on public.budgets;
create policy "Users manage their own budgets"
  on public.budgets for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own holdings" on public.holdings;
create policy "Users manage their own holdings"
  on public.holdings for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own categories" on public.custom_categories;
create policy "Users manage their own categories"
  on public.custom_categories for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.goals to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.budgets to authenticated;
grant select, insert, update, delete on public.holdings to authenticated;
grant select, insert, update, delete on public.custom_categories to authenticated;

create or replace function public.save_goal(
  p_id uuid,
  p_name text,
  p_target numeric,
  p_transaction_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  insert into public.goals (id, user_id, name, target)
  values (p_id, auth.uid(), p_name, p_target)
  on conflict (id) do update
    set name = excluded.name, target = excluded.target
    where public.goals.user_id = auth.uid();

  if not exists (
    select 1 from public.goals
    where id = p_id and user_id = auth.uid()
  ) then
    raise exception 'Goal does not belong to the authenticated user';
  end if;

  update public.transactions
  set goal_id = null
  where user_id = auth.uid()
    and goal_id = p_id
    and id <> all(coalesce(p_transaction_ids, array[]::uuid[]));

  update public.transactions
  set goal_id = p_id
  where user_id = auth.uid()
    and type in ('Income', 'Investment')
    and id = any(coalesce(p_transaction_ids, array[]::uuid[]));
end;
$$;

revoke all on function public.save_goal(uuid, text, numeric, uuid[]) from public;
grant execute on function public.save_goal(uuid, text, numeric, uuid[]) to authenticated;
