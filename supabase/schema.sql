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

create table if not exists public.debts (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  direction text not null check (direction in ('Borrowed', 'Lent')),
  name text not null check (length(trim(name)) > 0),
  counterparty text not null check (length(trim(counterparty)) > 0),
  principal numeric(14, 2) not null check (principal > 0),
  processing_fee numeric(14, 2) not null default 0 check (processing_fee >= 0),
  origination_date date not null default current_date,
  annual_interest_rate numeric(8, 4) check (annual_interest_rate is null or annual_interest_rate >= 0),
  due_date date,
  term_months integer check (term_months is null or term_months between 1 and 600),
  amortization_method text check (amortization_method is null or amortization_method in ('flat', 'reducing')),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.debt_payments (
  id uuid primary key,
  debt_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  installment_number integer check (installment_number is null or installment_number > 0),
  principal_amount numeric(14, 2) not null default 0 check (principal_amount >= 0),
  interest_amount numeric(14, 2) not null default 0 check (interest_amount >= 0),
  payment_date date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  check (principal_amount + interest_amount > 0),
  foreign key (debt_id, user_id) references public.debts (id, user_id) on delete cascade
);

alter table public.debts
  add column if not exists term_months integer check (term_months is null or term_months between 1 and 600);
alter table public.debts
  add column if not exists processing_fee numeric(14, 2) not null default 0 check (processing_fee >= 0);
alter table public.debts
  add column if not exists origination_date date not null default current_date;
alter table public.debts
  add column if not exists amortization_method text check (amortization_method is null or amortization_method in ('flat', 'reducing'));
alter table public.debt_payments
  add column if not exists installment_number integer check (installment_number is null or installment_number > 0);

alter table public.transactions
  add column if not exists debt_payment_id uuid references public.debt_payments (id) on delete set null;
alter table public.transactions
  add column if not exists debt_processing_fee_debt_id uuid references public.debts (id) on delete set null;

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
create index if not exists debt_payments_user_debt_date_idx
  on public.debt_payments (user_id, debt_id, payment_date desc);
drop index if exists public.debt_payments_debt_installment_unique;
create index if not exists debt_payments_debt_installment_idx
  on public.debt_payments (debt_id, installment_number)
  where installment_number is not null;
create unique index if not exists transactions_debt_payment_unique
  on public.transactions (debt_payment_id)
  where debt_payment_id is not null;
create unique index if not exists transactions_debt_processing_fee_unique
  on public.transactions (debt_processing_fee_debt_id)
  where debt_processing_fee_debt_id is not null;

alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.holdings enable row level security;
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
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
    and (
      debt_payment_id is null
      or exists (
        select 1 from public.debt_payments
        where debt_payments.id = transactions.debt_payment_id
          and debt_payments.user_id = auth.uid()
      )
    )
    and (
      debt_processing_fee_debt_id is null
      or exists (
        select 1 from public.debts
        where debts.id = transactions.debt_processing_fee_debt_id
          and debts.user_id = auth.uid()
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

drop policy if exists "Users read their own debts" on public.debts;
create policy "Users read their own debts"
  on public.debts for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users create their own debts" on public.debts;
create policy "Users create their own debts"
  on public.debts for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update their own debts" on public.debts;
create policy "Users update their own debts"
  on public.debts for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users read their own debt payments" on public.debt_payments;
create policy "Users read their own debt payments"
  on public.debt_payments for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users manage their own categories" on public.custom_categories;
create policy "Users manage their own categories"
  on public.custom_categories for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.goals to authenticated;
revoke delete on public.transactions from authenticated;
grant select, insert, update on public.transactions to authenticated;
grant select, insert, update, delete on public.budgets to authenticated;
grant select, insert, update, delete on public.holdings to authenticated;
grant select, insert, update on public.debts to authenticated;
grant select on public.debt_payments to authenticated;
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
    and type = 'Investment'
    and id = any(coalesce(p_transaction_ids, array[]::uuid[]));
end;
$$;

revoke all on function public.save_goal(uuid, text, numeric, uuid[]) from public;
grant execute on function public.save_goal(uuid, text, numeric, uuid[]) to authenticated;

drop function if exists public.save_debt(uuid, text, text, text, numeric, numeric, date, numeric, date, integer, text, text);

create or replace function public.save_debt(
  p_id uuid,
  p_direction text,
  p_name text,
  p_counterparty text,
  p_principal numeric,
  p_processing_fee numeric,
  p_origination_date date,
  p_annual_interest_rate numeric,
  p_due_date date,
  p_term_months integer,
  p_amortization_method text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_existing_principal numeric;
  v_existing_fee numeric;
  v_existing_direction text;
  v_existing_origination_date date;
  v_fee_transaction_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  if p_direction is null or p_direction not in ('Borrowed', 'Lent')
    or length(trim(coalesce(p_name, ''))) = 0
    or length(trim(coalesce(p_counterparty, ''))) = 0
    or p_principal is null or p_principal <= 0
    or p_processing_fee is null or p_processing_fee < 0
    or p_origination_date is null
    or p_annual_interest_rate is null or p_annual_interest_rate < 0
    or p_due_date is null
    or p_term_months is null or p_term_months not between 1 and 600
    or p_amortization_method is null or p_amortization_method not in ('flat', 'reducing')
    or (p_direction = 'Lent' and p_processing_fee > 0) then
    raise exception 'Loan details are not valid';
  end if;

  select user_id, principal, processing_fee, direction, origination_date
  into v_owner, v_existing_principal, v_existing_fee, v_existing_direction, v_existing_origination_date
  from public.debts
  where id = p_id
  for update;

  if found then
    if v_owner <> auth.uid() then
      raise exception 'Loan does not belong to the authenticated user';
    end if;

    if v_existing_direction <> p_direction then
      raise exception 'Loan direction cannot be changed';
    end if;
    if exists (select 1 from public.debt_payments where debt_id = p_id)
      and v_existing_principal <> p_principal then
      raise exception 'Original principal cannot be changed after payments are recorded';
    end if;
    if v_existing_fee > 0 and p_processing_fee <> v_existing_fee then
      raise exception 'A recorded processing fee cannot be changed';
    end if;
    if v_existing_fee > 0 and p_origination_date <> v_existing_origination_date then
      raise exception 'Loan date cannot be changed after its processing fee is recorded';
    end if;

    update public.debts
    set name = p_name,
        counterparty = p_counterparty,
        principal = p_principal,
        processing_fee = p_processing_fee,
        origination_date = p_origination_date,
        annual_interest_rate = p_annual_interest_rate,
        due_date = p_due_date,
        term_months = p_term_months,
        amortization_method = p_amortization_method,
        note = coalesce(p_note, '')
    where id = p_id and user_id = auth.uid();
  else
    insert into public.debts (
      id, user_id, direction, name, counterparty, principal, processing_fee,
      origination_date, annual_interest_rate, due_date, term_months,
      amortization_method, note
    ) values (
      p_id, auth.uid(), p_direction, p_name, p_counterparty, p_principal, p_processing_fee,
      p_origination_date, p_annual_interest_rate, p_due_date, p_term_months,
      p_amortization_method, coalesce(p_note, '')
    );
  end if;

  if p_processing_fee > 0 then
    select id into v_fee_transaction_id
    from public.transactions
    where debt_processing_fee_debt_id = p_id;

    if v_fee_transaction_id is null then
      insert into public.transactions (
        id, user_id, name, category, type, amount, cost, transaction_date, note,
        is_person_transfer, person, goal_id, debt_payment_id, debt_processing_fee_debt_id
      ) values (
        gen_random_uuid(), auth.uid(), 'Processing fee: ' || p_name, 'Fees & charges',
        'Expense', p_processing_fee, 0, p_origination_date,
        'Loan processing fee · ' || p_counterparty, false, '', null, null, p_id
      )
      returning id into v_fee_transaction_id;
    end if;
  end if;

  return v_fee_transaction_id;
end;
$$;

revoke all on function public.save_debt(uuid, text, text, text, numeric, numeric, date, numeric, date, integer, text, text) from public, anon;
grant execute on function public.save_debt(uuid, text, text, text, numeric, numeric, date, numeric, date, integer, text, text) to authenticated;

drop function if exists public.record_debt_payment(uuid, uuid, numeric, numeric, date, text);
drop function if exists public.record_debt_payment(uuid, uuid, integer, numeric, numeric, date, text);

create or replace function public.record_debt_payment(
  p_id uuid,
  p_debt_id uuid,
  p_installment_number integer,
  p_principal_amount numeric,
  p_interest_amount numeric,
  p_payment_date date,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_direction text;
  v_name text;
  v_principal numeric;
  v_term_months integer;
  v_due_date date;
  v_annual_interest_rate numeric;
  v_amortization_method text;
  v_paid_principal numeric;
  v_transaction_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  if p_installment_number is null or p_installment_number < 1
    or p_principal_amount is null or p_principal_amount < 0
    or p_interest_amount is null or p_interest_amount < 0
    or p_principal_amount + p_interest_amount <= 0 then
    raise exception 'Enter a positive payment amount';
  end if;

  select user_id, direction, name, principal, term_months, due_date, annual_interest_rate, amortization_method
  into v_owner, v_direction, v_name, v_principal, v_term_months, v_due_date, v_annual_interest_rate, v_amortization_method
  from public.debts
  where id = p_debt_id
  for update;

  if not found or v_owner <> auth.uid() then
    raise exception 'Debt does not belong to the authenticated user';
  end if;

  if v_term_months is null or v_due_date is null or v_annual_interest_rate is null
    or v_amortization_method is null or p_installment_number > v_term_months then
    raise exception 'The installment is not part of this loan schedule';
  end if;

  select coalesce(sum(principal_amount), 0)
  into v_paid_principal
  from public.debt_payments
  where debt_id = p_debt_id and user_id = auth.uid();

  if v_paid_principal + p_principal_amount > v_principal then
    raise exception 'Principal payment exceeds the outstanding balance';
  end if;

  insert into public.debt_payments (
    id, debt_id, user_id, installment_number, principal_amount, interest_amount, payment_date, note
  ) values (
    p_id, p_debt_id, auth.uid(), p_installment_number, p_principal_amount, p_interest_amount, p_payment_date, coalesce(p_note, '')
  );

  if p_interest_amount > 0 then
    insert into public.transactions (
      id, user_id, name, category, type, amount, cost, transaction_date, note,
      is_person_transfer, person, goal_id, debt_payment_id
    ) values (
      gen_random_uuid(), auth.uid(), 'Interest: ' || v_name, 'Interest',
      case when v_direction = 'Borrowed' then 'Expense' else 'Income' end,
      p_interest_amount, 0, p_payment_date, coalesce(p_note, ''),
      false, '', null, p_id
    ) returning id into v_transaction_id;
  end if;

  return v_transaction_id;
end;
$$;

revoke all on function public.record_debt_payment(uuid, uuid, integer, numeric, numeric, date, text) from public, anon;
grant execute on function public.record_debt_payment(uuid, uuid, integer, numeric, numeric, date, text) to authenticated;
