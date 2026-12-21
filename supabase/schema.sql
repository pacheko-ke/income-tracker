create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  currency text not null default 'KES' check (currency in ('USD', 'KES', 'EUR', 'GBP', 'CAD', 'AUD')),
  report_email_enabled boolean not null default false,
  report_frequency text not null default 'monthly' check (report_frequency in ('weekly', 'monthly')),
  report_last_sent_at timestamptz
);

alter table public.profiles
  add column if not exists report_email_enabled boolean not null default false,
  add column if not exists report_frequency text not null default 'monthly',
  add column if not exists report_last_sent_at timestamptz;

alter table public.profiles
  alter column report_email_enabled set default false,
  alter column report_frequency set default 'monthly';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_report_frequency_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_report_frequency_check
      check (report_frequency in ('weekly', 'monthly'));
  end if;
end;
$$;

create table if not exists public.goals (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  target numeric(14, 2) not null check (target > 0),
  recurring_contribution boolean not null default false,
  contribution_amount numeric(14, 2) check (contribution_amount is null or contribution_amount > 0),
  contribution_frequency text not null default 'monthly' check (contribution_frequency in ('weekly', 'monthly', 'yearly')),
  archived boolean not null default false,
  is_regular_savings boolean not null default false,
  unique (id, user_id)
);

alter table public.goals
  add column if not exists is_regular_savings boolean not null default false;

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
  recurring_expense_id uuid,
  payment_method text not null default '',
  reference text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.restrict_transaction_amount_edits()
returns trigger
language plpgsql
as $$
begin
  new.created_at := old.created_at;

  if (new.amount is distinct from old.amount or new.cost is distinct from old.cost)
    and now() >= old.created_at + interval '24 hours' then
    raise exception 'Transaction amount and cost can only be edited within 24 hours of creation';
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_restrict_amount_edits on public.transactions;
create trigger transactions_restrict_amount_edits
before update on public.transactions
for each row execute function public.restrict_transaction_amount_edits();

create table if not exists public.beneficiaries (
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, name)
);

create table if not exists public.recurring_expenses (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  category text not null,
  amount numeric(14, 2) not null check (amount > 0),
  carry_forward numeric(14, 2) not null default 0 check (carry_forward >= 0),
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  due_date date not null,
  payment_method text not null default '',
  note text not null default '',
  email_reminder boolean not null default true,
  reminder_sent_for date,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

alter table public.recurring_expenses
  add column if not exists carry_forward numeric(14, 2) not null default 0 check (carry_forward >= 0);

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
  loan_type text not null default 'Personal debt' check (length(trim(loan_type)) > 0),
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
  payment_cost numeric(14, 2) not null default 0 check (payment_cost >= 0),
  payment_method text not null default '',
  reference text not null default '',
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
alter table public.transactions
  add column if not exists recurring_expense_id uuid;
alter table public.transactions
  add column if not exists payment_method text not null default '';
alter table public.transactions
  add column if not exists reference text not null default '';
alter table public.goals
  add column if not exists recurring_contribution boolean not null default false;
alter table public.goals
  add column if not exists contribution_amount numeric(14, 2) check (contribution_amount is null or contribution_amount > 0);
alter table public.goals
  add column if not exists contribution_frequency text not null default 'monthly' check (contribution_frequency in ('weekly', 'monthly', 'yearly'));
alter table public.goals
  add column if not exists archived boolean not null default false;
alter table public.debt_payments
  add column if not exists payment_cost numeric(14, 2) not null default 0 check (payment_cost >= 0);
alter table public.debt_payments
  add column if not exists payment_method text not null default '';
alter table public.debt_payments
  add column if not exists reference text not null default '';
alter table public.debts
  add column if not exists loan_type text not null default 'Personal debt';

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname from pg_constraint
    where conrelid = 'public.debts'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%loan_type%'
  loop
    execute format('alter table public.debts drop constraint %I', constraint_row.conname);
  end loop;
  alter table public.debts
    add constraint debts_loan_type_nonempty check (length(trim(loan_type)) > 0);
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_recurring_expense_fk'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_recurring_expense_fk
      foreign key (recurring_expense_id)
      references public.recurring_expenses (id) on delete set null;
  end if;
end;
$$;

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
create index if not exists recurring_expenses_user_due_idx
  on public.recurring_expenses (user_id, due_date);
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
alter table public.beneficiaries enable row level security;
alter table public.budgets enable row level security;
alter table public.holdings enable row level security;
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
alter table public.custom_categories enable row level security;
alter table public.recurring_expenses enable row level security;

drop policy if exists "Users manage their own profile" on public.profiles;
create policy "Users manage their own profile"
  on public.profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own goals" on public.goals;
drop policy if exists "Users read their own goals" on public.goals;
create policy "Users read their own goals"
  on public.goals for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users create their own goals" on public.goals;
create policy "Users create their own goals"
  on public.goals for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update their own goals" on public.goals;
create policy "Users update their own goals"
  on public.goals for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own recurring expenses" on public.recurring_expenses;
create policy "Users manage their own recurring expenses"
  on public.recurring_expenses for all to authenticated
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
    and (
      recurring_expense_id is null
      or exists (
        select 1 from public.recurring_expenses
        where recurring_expenses.id = transactions.recurring_expense_id
          and recurring_expenses.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users manage their own beneficiaries" on public.beneficiaries;
create policy "Users manage their own beneficiaries"
  on public.beneficiaries for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
grant select, insert, update on public.goals to authenticated;
revoke delete on public.goals from public, anon, authenticated;
grant select, insert, update, delete on public.recurring_expenses to authenticated;
revoke delete on public.transactions from authenticated;
grant select, insert, update on public.transactions to authenticated;
grant select, insert, update, delete on public.beneficiaries to authenticated;
grant select, insert, update, delete on public.budgets to authenticated;
grant select, insert, update, delete on public.holdings to authenticated;
grant select, insert, update on public.debts to authenticated;
grant select on public.debt_payments to authenticated;
grant select, insert, update, delete on public.custom_categories to authenticated;

drop function if exists public.save_goal(uuid, text, numeric, uuid[]);
drop function if exists public.save_goal(uuid, text, numeric, uuid[], boolean, numeric, text);
drop function if exists public.save_goal(uuid, text, numeric, uuid[], boolean, numeric, text, boolean);
drop function if exists public.save_goal(uuid, text, numeric, uuid[], boolean, numeric, text, boolean, boolean);
create or replace function public.save_goal(
  p_id uuid,
  p_name text,
  p_target numeric,
  p_transaction_ids uuid[],
  p_recurring_contribution boolean,
  p_contribution_amount numeric,
  p_contribution_frequency text,
  p_archived boolean,
  p_is_regular_savings boolean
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

  if p_recurring_contribution
    and (p_contribution_amount is null or p_contribution_amount <= 0
      or p_contribution_frequency not in ('weekly', 'monthly', 'yearly')) then
    raise exception 'Recurring contribution details are not valid';
  end if;

  insert into public.goals (
    id, user_id, name, target, recurring_contribution, contribution_amount, contribution_frequency, archived, is_regular_savings
  )
  values (
    p_id, auth.uid(), p_name, p_target, p_recurring_contribution,
    case when p_recurring_contribution then p_contribution_amount else null end,
    p_contribution_frequency, p_archived, p_is_regular_savings
  )
  on conflict (id) do update
    set name = excluded.name,
        target = excluded.target,
        recurring_contribution = excluded.recurring_contribution,
        contribution_amount = excluded.contribution_amount,
        contribution_frequency = excluded.contribution_frequency,
        archived = excluded.archived,
        is_regular_savings = excluded.is_regular_savings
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

revoke all on function public.save_goal(uuid, text, numeric, uuid[], boolean, numeric, text, boolean, boolean) from public;
grant execute on function public.save_goal(uuid, text, numeric, uuid[], boolean, numeric, text, boolean, boolean) to authenticated;

drop function if exists public.save_debt(uuid, text, text, text, numeric, numeric, date, numeric, date, integer, text, text);
drop function if exists public.save_debt(uuid, text, text, text, text, numeric, numeric, date, numeric, date, integer, text, text);

create or replace function public.save_debt(
  p_id uuid,
  p_direction text,
  p_loan_type text,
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
    or p_loan_type is null or length(trim(p_loan_type)) = 0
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
    set loan_type = p_loan_type,
        name = p_name,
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
      id, user_id, direction, loan_type, name, counterparty, principal, processing_fee,
      origination_date, annual_interest_rate, due_date, term_months,
      amortization_method, note
    ) values (
      p_id, auth.uid(), p_direction, p_loan_type, p_name, p_counterparty, p_principal, p_processing_fee,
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

revoke all on function public.save_debt(uuid, text, text, text, text, numeric, numeric, date, numeric, date, integer, text, text) from public, anon;
grant execute on function public.save_debt(uuid, text, text, text, text, numeric, numeric, date, numeric, date, integer, text, text) to authenticated;

drop function if exists public.record_debt_payment(uuid, uuid, numeric, numeric, date, text);
drop function if exists public.record_debt_payment(uuid, uuid, integer, numeric, numeric, date, text);
drop function if exists public.record_debt_payment(uuid, uuid, integer, numeric, numeric, numeric, date, text);
drop function if exists public.record_debt_payment(uuid, uuid, integer, numeric, numeric, numeric, text, text, date, text);

create or replace function public.record_debt_payment(
  p_id uuid,
  p_debt_id uuid,
  p_installment_number integer,
  p_principal_amount numeric,
  p_interest_amount numeric,
  p_payment_cost numeric,
  p_payment_method text,
  p_reference text,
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
  v_loan_type text;
  v_name text;
  v_principal numeric;
  v_term_months integer;
  v_due_date date;
  v_annual_interest_rate numeric;
  v_amortization_method text;
  v_paid_principal numeric;
  v_transaction_id uuid;
  v_existing_payment public.debt_payments%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  if p_installment_number is null or p_installment_number < 1
    or p_principal_amount is null or p_principal_amount < 0
    or p_interest_amount is null or p_interest_amount < 0
    or p_payment_cost is null or p_payment_cost < 0
    or p_payment_date is null
    or p_principal_amount + p_interest_amount <= 0 then
    raise exception 'Enter a positive payment amount';
  end if;

  select * into v_existing_payment
  from public.debt_payments
  where id = p_id;
  if found then
    if v_existing_payment.user_id is distinct from auth.uid()
      or v_existing_payment.debt_id is distinct from p_debt_id
      or v_existing_payment.installment_number is distinct from p_installment_number
      or v_existing_payment.principal_amount is distinct from p_principal_amount
      or v_existing_payment.interest_amount is distinct from p_interest_amount
      or v_existing_payment.payment_cost is distinct from p_payment_cost
      or v_existing_payment.payment_method is distinct from coalesce(p_payment_method, '')
      or v_existing_payment.reference is distinct from coalesce(p_reference, '')
      or v_existing_payment.payment_date is distinct from p_payment_date
      or v_existing_payment.note is distinct from coalesce(p_note, '') then
      raise exception 'Payment ID is already in use for a different payment';
    end if;

    select id into v_transaction_id
    from public.transactions
    where debt_payment_id = p_id and user_id = auth.uid()
    limit 1;
    return v_transaction_id;
  end if;

  select user_id, direction, loan_type, name, principal, term_months, due_date, annual_interest_rate, amortization_method
  into v_owner, v_direction, v_loan_type, v_name, v_principal, v_term_months, v_due_date, v_annual_interest_rate, v_amortization_method
  from public.debts
  where id = p_debt_id
  for update;

  if not found or v_owner <> auth.uid() then
    raise exception 'Debt does not belong to the authenticated user';
  end if;
  if p_payment_cost > 0 and v_loan_type <> 'Personal debt' then
    raise exception 'Payment transaction costs are only supported for personal debt';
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
    id, debt_id, user_id, installment_number, principal_amount, interest_amount, payment_cost,
    payment_method, reference, payment_date, note
  ) values (
    p_id, p_debt_id, auth.uid(), p_installment_number, p_principal_amount, p_interest_amount, p_payment_cost,
    coalesce(p_payment_method, ''), coalesce(p_reference, ''), p_payment_date, coalesce(p_note, '')
  );

  if p_interest_amount > 0 then
    insert into public.transactions (
      id, user_id, name, category, type, amount, cost, transaction_date, note,
      is_person_transfer, person, goal_id, debt_payment_id, payment_method, reference
    ) values (
      gen_random_uuid(), auth.uid(), 'Interest: ' || v_name, 'Interest',
      case when v_direction = 'Borrowed' then 'Expense' else 'Income' end,
      p_interest_amount, p_payment_cost, p_payment_date, coalesce(p_note, ''),
      false, '', null, p_id, coalesce(p_payment_method, ''), coalesce(p_reference, '')
    ) returning id into v_transaction_id;
  elsif p_payment_cost > 0 then
    insert into public.transactions (
      id, user_id, name, category, type, amount, cost, transaction_date, note,
      is_person_transfer, person, goal_id, debt_payment_id, payment_method, reference
    ) values (
      gen_random_uuid(), auth.uid(), 'Payment cost: ' || v_name, 'Fees & charges',
      'Expense', p_payment_cost, 0, p_payment_date, coalesce(p_note, ''),
      false, '', null, p_id, coalesce(p_payment_method, ''), coalesce(p_reference, '')
    ) returning id into v_transaction_id;
  end if;

  return v_transaction_id;
end;
$$;

revoke all on function public.record_debt_payment(uuid, uuid, integer, numeric, numeric, numeric, text, text, date, text) from public, anon;
grant execute on function public.record_debt_payment(uuid, uuid, integer, numeric, numeric, numeric, text, text, date, text) to authenticated;

create or replace function public.record_recurring_expense_payment(
  p_id uuid,
  p_recurring_expense_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_payment_method text,
  p_reference text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense public.recurring_expenses%rowtype;
  v_existing_transaction_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  if p_amount is null or p_amount <= 0 or p_payment_date is null then
    raise exception 'Enter a valid payment amount and date';
  end if;

  select * into v_expense
  from public.recurring_expenses
  where id = p_recurring_expense_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Recurring expense does not belong to the authenticated user';
  end if;

  select id into v_existing_transaction_id
  from public.transactions
  where id = p_id and user_id = auth.uid();
  if found then
    if exists (
      select 1
      from public.transactions
      where id = p_id
        and user_id = auth.uid()
        and name = v_expense.name
        and category = v_expense.category
        and type = 'Expense'
        and amount = p_amount
        and cost = 0
        and transaction_date = p_payment_date
        and coalesce(note, '') = coalesce(p_note, v_expense.note)
        and recurring_expense_id = v_expense.id
        and payment_method = coalesce(p_payment_method, '')
        and reference = coalesce(p_reference, '')
    ) then
      return p_id;
    end if;
    raise exception 'Payment ID is already in use for a different payment';
  end if;

  insert into public.transactions (
    id, user_id, name, category, type, amount, cost, transaction_date, note,
    recurring_expense_id, payment_method, reference
  ) values (
    p_id, auth.uid(), v_expense.name, v_expense.category, 'Expense', p_amount, 0,
    p_payment_date, coalesce(p_note, v_expense.note), v_expense.id,
    coalesce(p_payment_method, ''), coalesce(p_reference, '')
  );

  update public.recurring_expenses
  set due_date = case frequency
      when 'weekly' then due_date + interval '1 week'
      when 'monthly' then case
        when due_date = (date_trunc('month', due_date::timestamp) + interval '1 month - 1 day')::date
          then (date_trunc('month', due_date::timestamp) + interval '2 months - 1 day')::date
        else (due_date + interval '1 month')::date
      end
      else case
        when due_date = (date_trunc('month', due_date::timestamp) + interval '1 month - 1 day')::date
          then (date_trunc('month', due_date::timestamp) + interval '13 months - 1 day')::date
        else (due_date + interval '1 year')::date
      end
    end,
    reminder_sent_for = null
  where id = v_expense.id and user_id = auth.uid();

  return p_id;
end;
$$;

revoke all on function public.record_recurring_expense_payment(uuid, uuid, numeric, date, text, text, text) from public, anon;
grant execute on function public.record_recurring_expense_payment(uuid, uuid, numeric, date, text, text, text) to authenticated;

create or replace function public.record_recurring_expense_payments(
  p_recurring_expense_id uuid,
  p_payments jsonb
)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense public.recurring_expenses%rowtype;
  v_payment_count integer;
  v_index integer;
  v_due_date date;
  v_paid_amount numeric(14, 2);
  v_carry_forward numeric(14, 2);
  v_periods_covered integer;
  v_existing_count integer;
  v_matching_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  if jsonb_typeof(p_payments) is distinct from 'array' then
    raise exception 'Bulk recurring expense payments must be an array';
  end if;
  if jsonb_array_length(p_payments) < 1 then
    raise exception 'At least one recurring expense payment is required';
  end if;

  select * into v_expense
  from public.recurring_expenses
  where id = p_recurring_expense_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Recurring expense does not belong to the authenticated user';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_payments) as payment(id uuid, amount numeric, cost numeric, payment_date date)
    where payment.id is null
      or payment.amount is null
      or payment.amount <= 0
      or coalesce(payment.cost, 0) < 0
      or payment.payment_date is null
  ) then
    raise exception 'Enter a valid amount, date, and ID for every payment';
  end if;
  if (
    select count(distinct payment.id)
    from jsonb_to_recordset(p_payments) as payment(id uuid)
  ) <> jsonb_array_length(p_payments) then
    raise exception 'Every payment must have a unique ID';
  end if;

  select count(*) into v_existing_count
  from public.transactions transaction_row
  where transaction_row.user_id = auth.uid()
    and transaction_row.id in (
      select payment.id
      from jsonb_to_recordset(p_payments) as payment(id uuid)
    );
  if v_existing_count > 0 then
    select count(*) into v_matching_count
    from public.transactions transaction_row
    join jsonb_to_recordset(p_payments) as payment(
      id uuid,
      amount numeric,
      cost numeric,
      payment_date date,
      payment_method text,
      reference text,
      note text
    ) on transaction_row.id = payment.id
    where transaction_row.user_id = auth.uid()
      and transaction_row.name = v_expense.name
      and transaction_row.category = v_expense.category
      and transaction_row.type = 'Expense'
      and transaction_row.amount = payment.amount
      and transaction_row.cost = coalesce(payment.cost, 0)
      and transaction_row.transaction_date = payment.payment_date
      and coalesce(transaction_row.note, '') = coalesce(payment.note, v_expense.note)
      and transaction_row.recurring_expense_id = v_expense.id
      and transaction_row.payment_method = coalesce(payment.payment_method, '')
      and transaction_row.reference = coalesce(payment.reference, '');

    if v_existing_count <> jsonb_array_length(p_payments)
      or v_matching_count <> jsonb_array_length(p_payments) then
      raise exception 'Payment IDs are already in use for different payments';
    end if;
    return v_expense.due_date;
  end if;

  insert into public.transactions (
    id, user_id, name, category, type, amount, cost, transaction_date, note,
    recurring_expense_id, payment_method, reference
  )
  select
    payment.id, auth.uid(), v_expense.name, v_expense.category, 'Expense', payment.amount, coalesce(payment.cost, 0),
    payment.payment_date, coalesce(payment.note, v_expense.note), v_expense.id,
    coalesce(payment.payment_method, ''), coalesce(payment.reference, '')
  from jsonb_to_recordset(p_payments) as payment(
    id uuid,
    amount numeric,
    cost numeric,
    payment_date date,
    payment_method text,
    reference text,
    note text
  );

  v_payment_count := jsonb_array_length(p_payments);
  select coalesce(sum(payment.amount), 0)
  into v_paid_amount
  from jsonb_to_recordset(p_payments) as payment(amount numeric);
  v_periods_covered := greatest(1, floor((v_paid_amount + v_expense.carry_forward) / v_expense.amount)::integer);
  v_carry_forward := greatest(0, v_paid_amount + v_expense.carry_forward - (v_periods_covered * v_expense.amount));
  v_due_date := v_expense.due_date;
  for v_index in 1..v_periods_covered loop
    if v_expense.frequency = 'weekly' then
      v_due_date := (v_due_date + interval '1 week')::date;
    elsif v_expense.frequency = 'monthly' then
      if v_due_date = (date_trunc('month', v_due_date::timestamp) + interval '1 month - 1 day')::date then
        v_due_date := (date_trunc('month', v_due_date::timestamp) + interval '2 months - 1 day')::date;
      else
        v_due_date := (v_due_date + interval '1 month')::date;
      end if;
    else
      if v_due_date = (date_trunc('month', v_due_date::timestamp) + interval '1 month - 1 day')::date then
        v_due_date := (date_trunc('month', v_due_date::timestamp) + interval '13 months - 1 day')::date;
      else
        v_due_date := (v_due_date + interval '1 year')::date;
      end if;
    end if;
  end loop;

  update public.recurring_expenses
  set due_date = v_due_date,
      carry_forward = v_carry_forward,
      reminder_sent_for = null
  where id = v_expense.id and user_id = auth.uid();

  return v_due_date;
end;
$$;

revoke all on function public.record_recurring_expense_payments(uuid, jsonb) from public, anon;
grant execute on function public.record_recurring_expense_payments(uuid, jsonb) to authenticated;
