-- Untold Stories Media database schema
-- Run this file in Supabase SQL Editor. Never expose the service_role key in the browser.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'reporter' check (role in ('reporter','editor','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  slug text not null unique,
  excerpt text not null default '',
  body text not null,
  category text not null check (category in ('Lifestyle','Education','Business','Health','Entertainment','Technology','Opinion','Other')),
  image_url text,
  status text not null default 'draft' check (status in ('draft','submitted','revision_requested','rejected','published')),
  editor_note text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists articles_status_published_idx on public.articles(status, published_at desc);
create index if not exists articles_author_idx on public.articles(author_id, updated_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists articles_updated_at on public.articles;
create trigger articles_updated_at before update on public.articles
for each row execute function public.set_updated_at();

-- Create a reporter profile automatically when a new user registers.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'reporter')
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.articles enable row level security;

-- Security-definer helper avoids recursive RLS lookups when policies need the current role.
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;
revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to anon, authenticated;

-- Profiles: users may read/update only their own profile; editors may read all profiles.
drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select to authenticated
using (id = auth.uid() or public.current_user_role() in ('editor','admin'));

drop policy if exists "profile self update" on public.profiles;
create policy "profile self update" on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

-- Prevent users from changing their own role: column-level grants only allow full_name updates.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select on public.profiles to authenticated;

-- Public visitors see published stories. Reporters see their own. Editors see all.
drop policy if exists "published articles are public" on public.articles;
create policy "published articles are public" on public.articles for select to anon, authenticated
using (
  status = 'published'
  or author_id = auth.uid()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('editor','admin'))
);

-- Reporters can insert only their own draft/submitted articles.
drop policy if exists "reporters insert own submissions" on public.articles;
create policy "reporters insert own submissions" on public.articles for insert to authenticated
with check (
  author_id = auth.uid()
  and status in ('draft','submitted')
  and public.current_user_role() = 'reporter'
);

-- Reporters may edit content fields only on their own drafts or revision requests.
drop policy if exists "reporters edit own drafts" on public.articles;
create policy "reporters edit own drafts" on public.articles for update to authenticated
using (
  author_id = auth.uid()
  and status in ('draft','revision_requested')
  and public.current_user_role() = 'reporter'
)
with check (
  author_id = auth.uid()
  and status in ('draft','revision_requested')
);

-- Editors can update articles, including their review status.
drop policy if exists "editors manage articles" on public.articles;
create policy "editors manage articles" on public.articles for update to authenticated
using (public.current_user_role() in ('editor','admin'))
with check (public.current_user_role() in ('editor','admin'));

-- Column-level grants: reporters can edit article content but cannot change status/editor_note.
revoke update on public.articles from authenticated;
grant update (title, slug, excerpt, body, category, image_url, updated_at) on public.articles to authenticated;
grant select, insert on public.articles to authenticated;
grant select on public.articles to anon;

-- Editors use this controlled function to publish/reject/request revisions.
create or replace function public.review_article(
  target_article_id uuid,
  next_status text,
  editor_note text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare reviewer_role text;
begin
  reviewer_role := public.current_user_role();
  if reviewer_role not in ('editor','admin') then
    raise exception 'Only editors can review articles';
  end if;
  if next_status not in ('published','rejected','revision_requested') then
    raise exception 'Invalid review status';
  end if;
  update public.articles
  set status = next_status,
      editor_note = $3,
      published_at = case when next_status = 'published' then now() else null end,
      updated_at = now()
  where id = target_article_id;
  if not found then raise exception 'Article not found'; end if;
end; $$;

revoke all on function public.review_article(uuid,text,text) from public;
grant execute on function public.review_article(uuid,text,text) to authenticated;

-- Image storage: create a public bucket for article images, but allow authenticated uploads
-- only into a folder named with that user's auth UID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('article-images','article-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists "signed in users upload own article images" on storage.objects;
create policy "signed in users upload own article images"
on storage.objects for insert to authenticated
with check (bucket_id = 'article-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "public can view article images" on storage.objects;
create policy "public can view article images"
on storage.objects for select to anon, authenticated
using (bucket_id = 'article-images');

-- IMPORTANT: after the first editor/admin account registers, promote it manually in SQL:
-- update public.profiles set role = 'admin' where id = (
--   select id from auth.users where email = 'YOUR_ADMIN_EMAIL'
-- );
-- Never allow public sign-up to set its own role.
