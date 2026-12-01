-- Skips belong to one side: skipping someone in Friends no longer hides them in Dating (and back).
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.skips add column if not exists kind text not null default 'date';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'skips_kind_check' and conrelid = 'public.skips'::regclass) then
    alter table public.skips add constraint skips_kind_check check (kind in ('date', 'friend'));
  end if;
end $$;

-- A unique rule on (from_user, to_user) would block skipping the same person on the other side: drop it
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.skips'::regclass and contype = 'u'
      and not (conkey @> array[(select attnum from pg_attribute where attrelid = 'public.skips'::regclass and attname = 'kind')])
  loop
    execute format('alter table public.skips drop constraint %I', c.conname);
  end loop;
  for c in
    select i.relname from pg_index x join pg_class i on i.oid = x.indexrelid
    where x.indrelid = 'public.skips'::regclass and x.indisunique and not x.indisprimary
      and not exists (select 1 from pg_constraint k where k.conindid = x.indexrelid)
  loop
    execute format('drop index public.%I', c.relname);
  end loop;
end $$;
