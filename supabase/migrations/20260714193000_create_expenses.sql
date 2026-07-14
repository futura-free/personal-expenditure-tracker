create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  category text not null check (
    category in ('餐饮', '交通', '购物', '居住', '娱乐', '其他')
  ),
  expense_date date not null,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_user_date_created_idx
  on public.expenses (user_id, expense_date desc, created_at desc);

create function public.set_expenses_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_expenses_updated_at
before update on public.expenses
for each row
execute function public.set_expenses_updated_at();

revoke execute on function public.set_expenses_updated_at() from public, anon, authenticated;

alter table public.expenses enable row level security;

revoke all on table public.expenses from anon, authenticated;

grant select, delete on table public.expenses to authenticated;
grant insert (amount_cents, category, expense_date, note)
  on table public.expenses to authenticated;
grant update (amount_cents, category, expense_date, note)
  on table public.expenses to authenticated;

create policy "Users can view their own expenses"
on public.expenses
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can insert their own expenses"
on public.expenses
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own expenses"
on public.expenses
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own expenses"
on public.expenses
for delete
to authenticated
using ((select auth.uid()) = user_id);
