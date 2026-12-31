-- Every new profile is checked by a person before anyone can see it.
-- Run once in the Supabase SQL editor (after photo_verifications.sql, review_notifications.sql and
-- verified_by_hand.sql). Safe to run more than once. Existing members stay live and are not touched.
--
-- How it works
--   1. At sign-up the app asks for a selfie with a given pose. It goes into the private bucket
--      "verification" (never shown on a profile) and into photo_verifications with kind 'selfie'.
--   2. A profile created from the app starts with review_status 'pending' and is_active false,
--      so it is hidden from Seek, Week, Sparks and everyone else until it is approved.
--      The person can still use the whole app: their likes, waves, posts and replies are saved
--      but held back from everyone else, and arrive the moment the profile is approved.
--   3. An admin (table app_admins) opens Me > Review profiles in the app and approves or rejects.
--      Approve: the profile goes live and gets the gold verified badge.
--      Reject: the person sees the reason and can take a new selfie, which puts them back in the queue.
--   Existing members who send a selfie later only get the badge; their profile stays live either way.

-- ── 1. Review state on the profile ───────────────────────────────────────────
alter table public.profiles add column if not exists review_status text not null default 'approved';
alter table public.profiles add column if not exists review_note text;
alter table public.profiles drop constraint if exists profiles_review_status_check;
alter table public.profiles add constraint profiles_review_status_check
  check (review_status in ('pending', 'approved', 'rejected'));

-- People must always be able to read their own profile, also while it is hidden in review
drop policy if exists "profiles_read_own" on public.profiles;
create policy "profiles_read_own" on public.profiles
  for select using (auth.uid() = id);

-- ── 2. Who may review ────────────────────────────────────────────────────────
create table if not exists public.app_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
drop policy if exists "app_admins_self" on public.app_admins;
create policy "app_admins_self" on public.app_admins
  for select using (auth.uid() = user_id);
-- No insert/update/delete policies: admins are added here in the SQL editor only (see the end).

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

-- ── 3. The selfie ────────────────────────────────────────────────────────────
alter table public.photo_verifications drop constraint if exists photo_verifications_kind_check;
alter table public.photo_verifications add constraint photo_verifications_kind_check
  check (kind in ('church', 'bible', 'selfie'));
-- The pose the person was asked for, so the reviewer can check it
alter table public.photo_verifications add column if not exists pose text;

-- The verification selfie must never end up on the public profile: only church/bible photos are copied
create or replace function public.photo_verifications_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := coalesce(new.user_id, old.user_id);
begin
  perform set_config('agape.sync_verified', '1', true);
  update public.profiles p
  set verified_photos = coalesce(
    (select jsonb_object_agg(v.kind, v.url) from public.photo_verifications v
      where v.user_id = v_user and v.status = 'approved' and v.kind in ('church', 'bible')),
    '{}'::jsonb)
  where p.id = v_user;
  perform set_config('agape.sync_verified', '0', true);
  return null;
end;
$$;

-- Private storage for the selfies: the owner can upload and read their own, admins can read all
insert into storage.buckets (id, name, public)
values ('verification', 'verification', false)
on conflict (id) do update set public = false;

drop policy if exists "verification_insert_own" on storage.objects;
create policy "verification_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'verification' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "verification_read_own_or_admin" on storage.objects;
create policy "verification_read_own_or_admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'verification' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_app_admin()));

-- ── 4. New profiles start hidden, in review ──────────────────────────────────
-- Runs after profiles_insert_defaults (triggers of the same kind fire in name order).
create or replace function public.profiles_review_on_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then          -- created from the app, not by the team
    new.review_status := 'pending';
    new.review_note := null;
    new.is_active := false;
    new.is_verified := false;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_zz_review_on_insert on public.profiles;
create trigger profiles_zz_review_on_insert before insert on public.profiles
  for each row execute function public.profiles_review_on_insert();

-- Members cannot change their own review state
create or replace function public.guard_review_columns()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and coalesce(current_setting('agape.review', true), '0') <> '1' then
    new.review_status := old.review_status;
    new.review_note := old.review_note;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_review_columns on public.profiles;
create trigger guard_review_columns before update on public.profiles
  for each row execute function public.guard_review_columns();

-- A new selfie after a rejection puts the profile back in the queue
create or replace function public.selfie_back_in_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'selfie' and new.status = 'pending' then
    perform set_config('agape.review', '1', true);
    update public.profiles set review_status = 'pending', review_note = null
    where id = new.user_id and review_status = 'rejected';
    perform set_config('agape.review', '0', true);
  end if;
  return null;
end;
$$;
drop trigger if exists selfie_back_in_review on public.photo_verifications;
create trigger selfie_back_in_review after insert or update on public.photo_verifications
  for each row execute function public.selfie_back_in_review();

-- ── 5. The review queue and the decision (admins only) ───────────────────────
create or replace function public.review_queue()
returns setof json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'Not allowed'; end if;
  return query
    select json_build_object(
      'id', p.id, 'name', p.name, 'age', p.age, 'gender', p.gender, 'denomination', p.denomination,
      'city', p.location_city, 'photos', p.photos, 'bio', p.bio, 'intent', p.intent,
      'review_status', p.review_status, 'is_verified', p.is_verified, 'created_at', p.created_at,
      'selfie_path', v.url, 'pose', v.pose, 'selfie_status', v.status, 'sent_at', v.created_at
    )
    from public.profiles p
    left join public.photo_verifications v on v.user_id = p.id and v.kind = 'selfie'
    where p.review_status = 'pending' or v.status = 'pending'
    order by coalesce(v.created_at, p.created_at);
end;
$$;

create or replace function public.review_profile(p_user uuid, p_approve boolean, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if not public.is_app_admin() then raise exception 'Not allowed'; end if;
  select review_status into v_status from public.profiles where id = p_user;
  if v_status is null then raise exception 'Profile not found'; end if;

  -- From here on act as the team, not as the signed-in member, so the column guards let it through
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('agape.review', '1', true);

  if p_approve then
    update public.photo_verifications set status = 'approved', note = null, reviewed_at = now()
    where user_id = p_user and kind = 'selfie';
    update public.profiles
    set review_status = 'approved', review_note = null, is_verified = true,
        is_active = case when v_status in ('pending', 'rejected') then true else is_active end
    where id = p_user;
    return 'approved';
  else
    update public.photo_verifications set status = 'rejected', note = left(coalesce(p_note, ''), 300), reviewed_at = now()
    where user_id = p_user and kind = 'selfie';
    -- A live member who only asked for the badge stays live; a new profile stays hidden
    update public.profiles
    set review_status = case when v_status = 'approved' then 'approved' else 'rejected' end,
        review_note = left(coalesce(p_note, ''), 300)
    where id = p_user;
    return 'rejected';
  end if;
end;
$$;

revoke all on function public.review_queue() from public, anon;
revoke all on function public.review_profile(uuid, boolean, text) from public, anon;
grant execute on function public.review_queue() to authenticated;
grant execute on function public.review_profile(uuid, boolean, text) to authenticated;

-- ── 6. Held until verified ───────────────────────────────────────────────────
-- Restrictive policies are added on top of the existing read rules (both must pass), so nothing
-- already allowed is widened: you always see your own rows, others only see rows from approved members.
create or replace function public.is_live_member(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p and review_status = 'approved');
$$;

drop policy if exists "likes_held_until_verified" on public.likes;
create policy "likes_held_until_verified" on public.likes
  as restrictive for select
  using (from_user = auth.uid() or public.is_live_member(from_user));

drop policy if exists "posts_held_until_verified" on public.community_posts;
create policy "posts_held_until_verified" on public.community_posts
  as restrictive for select
  using (author = auth.uid() or public.is_live_member(author));

drop policy if exists "replies_held_until_verified" on public.community_replies;
create policy "replies_held_until_verified" on public.community_replies
  as restrictive for select
  using (author = auth.uid() or public.is_live_member(author));

-- ── 7. Reviewers ─────────────────────────────────────────────────────────────
-- Add each reviewer once in the SQL editor (kept out of this public file):
--   insert into public.app_admins (user_id)
--   select id from auth.users where replace(coalesce(phone, ''), '+', '') = '<phone without +>'
--   on conflict do nothing;
select count(*) as admins from public.app_admins;
