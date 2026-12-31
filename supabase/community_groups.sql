-- Community groups (Christian Unions, churches). Run once in the SQL editor, after community.sql.
-- Safe to run more than once. Only approved hosts can open a group; anyone signed in can see and join.

-- ── Hosts: who may open a group. Added by hand in the SQL editor, never by the app ──
create table if not exists public.community_group_hosts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  organisation text,
  added_at timestamptz not null default now()
);
alter table public.community_group_hosts enable row level security;
drop policy if exists "group_hosts_read_own" on public.community_group_hosts;
create policy "group_hosts_read_own" on public.community_group_hosts for select using (auth.uid() = user_id);
-- no insert, update or delete policy: the app cannot make anyone a host

-- ── Requests: a Christian Union asks to open a group; you approve it in the SQL editor ──
create table if not exists public.community_group_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  organisation text not null check (char_length(organisation) between 2 and 120),
  role text not null default '' check (char_length(role) <= 120),
  note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'new' check (status in ('new', 'approved', 'declined')),
  created_at timestamptz not null default now()
);
alter table public.community_group_requests enable row level security;
drop policy if exists "group_requests_insert_own" on public.community_group_requests;
create policy "group_requests_insert_own" on public.community_group_requests for insert with check (auth.uid() = user_id and status = 'new');
drop policy if exists "group_requests_read_own" on public.community_group_requests;
create policy "group_requests_read_own" on public.community_group_requests for select using (auth.uid() = user_id);

-- ── Groups ──
create table if not exists public.community_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 80),
  about text not null default '' check (char_length(about) <= 1000),
  city text not null default '' check (char_length(city) <= 120),
  lat double precision,
  lng double precision,
  created_by uuid not null references public.profiles(id) on delete cascade,
  member_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.community_group_members (
  group_id uuid not null references public.community_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('host', 'member')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists community_group_members_user_idx on public.community_group_members (user_id);

-- Membership checks that the rules below can use without looking at their own table again
create or replace function public.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_group_members where group_id = gid and user_id = auth.uid());
$$;
create or replace function public.is_group_host(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_group_members where group_id = gid and user_id = auth.uid() and role = 'host');
$$;

alter table public.community_groups enable row level security;
alter table public.community_group_members enable row level security;

drop policy if exists "groups_read" on public.community_groups;
create policy "groups_read" on public.community_groups for select using (auth.uid() is not null);
drop policy if exists "groups_insert_host" on public.community_groups;
create policy "groups_insert_host" on public.community_groups for insert
  with check (auth.uid() = created_by and exists (select 1 from public.community_group_hosts h where h.user_id = auth.uid()));
drop policy if exists "groups_update_host" on public.community_groups;
create policy "groups_update_host" on public.community_groups for update using (public.is_group_host(id));
drop policy if exists "groups_delete_owner" on public.community_groups;
create policy "groups_delete_owner" on public.community_groups for delete using (auth.uid() = created_by);

drop policy if exists "group_members_read" on public.community_group_members;
create policy "group_members_read" on public.community_group_members for select using (auth.uid() is not null);
drop policy if exists "group_members_join" on public.community_group_members;
create policy "group_members_join" on public.community_group_members for insert with check (auth.uid() = user_id and role = 'member');
drop policy if exists "group_members_leave" on public.community_group_members;
create policy "group_members_leave" on public.community_group_members for delete
  using ((auth.uid() = user_id and role = 'member') or (public.is_group_host(group_id) and role = 'member'));

-- The person who opens a group is its first host
create or replace function public.community_group_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.community_group_members (group_id, user_id, role) values (new.id, new.created_by, 'host')
  on conflict (group_id, user_id) do update set role = 'host';
  return new;
end;
$$;
drop trigger if exists community_group_created on public.community_groups;
create trigger community_group_created after insert on public.community_groups
  for each row execute function public.community_group_created();

-- The member count is kept by the database; hosts can change the name, text and place only
create or replace function public.community_group_counter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.community_groups set member_count = member_count + 1 where id = new.group_id;
    return new;
  else
    update public.community_groups set member_count = greatest(0, member_count - 1) where id = old.group_id;
    return old;
  end if;
end;
$$;
drop trigger if exists community_group_counter on public.community_group_members;
create trigger community_group_counter after insert or delete on public.community_group_members
  for each row execute function public.community_group_counter();

create or replace function public.community_groups_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    new.id := old.id;
    new.created_by := old.created_by;
    new.member_count := old.member_count;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
drop trigger if exists community_groups_guard on public.community_groups;
create trigger community_groups_guard before update on public.community_groups
  for each row execute function public.community_groups_guard();

-- ── Posts and events can belong to a group; only members write there ──
alter table public.community_posts add column if not exists group_id uuid references public.community_groups(id) on delete cascade;
create index if not exists community_posts_group_idx on public.community_posts (group_id, last_activity desc);

drop policy if exists "community_posts_insert_own" on public.community_posts;
create policy "community_posts_insert_own" on public.community_posts for insert
  with check (auth.uid() = author and (group_id is null or public.is_group_member(group_id)));
drop policy if exists "community_posts_delete_host" on public.community_posts;
create policy "community_posts_delete_host" on public.community_posts for delete
  using (group_id is not null and public.is_group_host(group_id));

drop policy if exists "community_replies_insert_own" on public.community_replies;
create policy "community_replies_insert_own" on public.community_replies for insert
  with check (auth.uid() = author and exists (
    select 1 from public.community_posts p where p.id = post_id and (p.group_id is null or public.is_group_member(p.group_id))
  ));

-- A post never moves to another group
create or replace function public.community_posts_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    new.id := old.id;
    new.author := old.author;
    new.category := old.category;
    new.title := old.title;
    new.body := old.body;
    new.group_id := old.group_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

-- ── How you approve a Christian Union (run by hand) ──
-- 1. See the requests:
--    select r.created_at, r.organisation, r.role, r.note, p.name, r.user_id from public.community_group_requests r
--    join public.profiles p on p.id = r.user_id where r.status = 'new' order by r.created_at;
-- 2. Approve one (paste its user_id):
--    insert into public.community_group_hosts (user_id, organisation) values ('<user_id>', '<organisation>') on conflict do nothing;
--    update public.community_group_requests set status = 'approved' where user_id = '<user_id>';
