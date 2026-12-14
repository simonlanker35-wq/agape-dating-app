-- Ideas board: members suggest improvements and vote. Run once in the SQL editor. Safe to run again.

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 100),
  body text not null default '' check (char_length(body) <= 1000),
  status text not null default 'open' check (status in ('open', 'planned', 'done', 'hidden')),
  votes integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.idea_votes (
  idea_id uuid not null references public.ideas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

alter table public.ideas enable row level security;
alter table public.idea_votes enable row level security;
revoke all on public.ideas, public.idea_votes from anon, authenticated;
grant select, delete on public.ideas to authenticated;
grant insert (author, title, body) on public.ideas to authenticated;
grant select, insert, delete on public.idea_votes to authenticated;

-- Members read the board and write or delete only as themselves; status and votes are out of their reach
drop policy if exists "ideas_read" on public.ideas;
create policy "ideas_read" on public.ideas for select to authenticated using (status <> 'hidden');
drop policy if exists "ideas_insert_own" on public.ideas;
create policy "ideas_insert_own" on public.ideas for insert to authenticated with check (auth.uid() = author);
drop policy if exists "ideas_delete_own" on public.ideas;
create policy "ideas_delete_own" on public.ideas for delete to authenticated using (auth.uid() = author);
drop policy if exists "idea_votes_read_own" on public.idea_votes;
create policy "idea_votes_read_own" on public.idea_votes for select to authenticated using (auth.uid() = user_id);
drop policy if exists "idea_votes_insert_own" on public.idea_votes;
create policy "idea_votes_insert_own" on public.idea_votes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "idea_votes_delete_own" on public.idea_votes;
create policy "idea_votes_delete_own" on public.idea_votes for delete to authenticated using (auth.uid() = user_id);

-- At most 5 ideas per member in 24 hours
create or replace function public.ideas_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('ideas:' || new.author::text));
  if (select count(*) from public.ideas where author = new.author and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'IDEA_LIMIT';
  end if;
  return new;
end;
$$;
drop trigger if exists ideas_limit on public.ideas;
create trigger ideas_limit before insert on public.ideas for each row execute function public.ideas_limit();

-- The number of votes is kept by the database
create or replace function public.idea_vote_counter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.ideas set votes = votes + 1 where id = new.idea_id;
  else
    update public.ideas set votes = greatest(0, votes - 1) where id = old.idea_id;
  end if;
  return null;
end;
$$;
drop trigger if exists idea_vote_counter on public.idea_votes;
create trigger idea_vote_counter after insert or delete on public.idea_votes for each row execute function public.idea_vote_counter();

revoke all on function public.ideas_limit(), public.idea_vote_counter() from public, anon, authenticated;
notify pgrst, 'reload schema';

-- Your part, in the Table editor → ideas: set "status" to planned, done or hidden.
