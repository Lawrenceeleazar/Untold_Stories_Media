-- Untold Stories Media — Stage 2 editorial permissions
-- Run AFTER the original schema.sql. Review before production deployment.
-- Public self-registration must also be disabled in Supabase Auth settings.

create extension if not exists pgcrypto;

-- Profiles now have an approval gate and support two administrators.
alter table public.profiles
  add column if not exists is_approved boolean not null default false;

-- Existing trusted administrators/editors can be approved explicitly by the owner.
-- New accounts are NOT approved automatically.

-- Editors are assigned one or more coverage categories.
create table if not exists public.editor_categories (
  editor_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in
    ('Lifestyle','Education','Business','Health','Entertainment','Technology','Opinion','Other')),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (editor_id, category)
);

alter table public.editor_categories enable row level security;

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.current_user_approved()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_approved from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.can_edit_category(target_category text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_role() = 'admin'
    or (
      public.current_user_role() = 'editor'
      and exists (
        select 1 from public.editor_categories ec
        where ec.editor_id = auth.uid() and ec.category = target_category
      )
    )
$$;

revoke all on function public.current_user_role() from public;
revoke all on function public.current_user_approved() from public;
revoke all on function public.can_edit_category(text) from public;
grant execute on function public.current_user_role() to anon, authenticated;
grant execute on function public.current_user_approved() to anon, authenticated;
grant execute on function public.can_edit_category(text) to authenticated;

-- New user profiles are created as unapproved reporters.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role, is_approved)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'reporter', false)
  on conflict (id) do nothing;
  return new;
end; $$;

-- Profile access: own profile, or profiles visible to administrators/editors.
drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.current_user_role() in ('admin','editor')
);

-- Prevent users from editing role or approval fields.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select on public.profiles to authenticated;

-- Editors can see only submissions assigned to their categories; admins see all.
drop policy if exists "published articles are public" on public.articles;
create policy "published articles are public" on public.articles for select to anon, authenticated
using (
  status = 'published'
  or (
    author_id = auth.uid()
    and public.current_user_approved()
  )
  or (
    public.current_user_role() = 'admin'
    and public.current_user_approved()
  )
  or (
    public.current_user_role() = 'editor'
    and public.current_user_approved()
    and public.can_edit_category(category)
  )
);

-- Only approved reporters can create submissions.
drop policy if exists "reporters insert own submissions" on public.articles;
create policy "reporters insert own submissions" on public.articles for insert to authenticated
with check (
  author_id = auth.uid()
  and status in ('draft','submitted')
  and public.current_user_role() = 'reporter'
  and public.current_user_approved()
);

-- Approved reporters can edit their own drafts or revision requests.
drop policy if exists "reporters edit own drafts" on public.articles;
create policy "reporters edit own drafts" on public.articles for update to authenticated
using (
  author_id = auth.uid()
  and status in ('draft','revision_requested')
  and public.current_user_role() = 'reporter'
  and public.current_user_approved()
)
with check (
  author_id = auth.uid()
  and status in ('draft','revision_requested')
  and public.current_user_role() = 'reporter'
  and public.current_user_approved()
);

-- Editors can update only articles in their assigned categories; admins can update all.
drop policy if exists "editors manage articles" on public.articles;
create policy "editors manage articles" on public.articles for update to authenticated
using (
  public.current_user_approved()
  and public.can_edit_category(category)
)
with check (
  public.current_user_approved()
  and public.can_edit_category(category)
);

-- Do not permit client-side users to set review fields directly.
revoke update on public.articles from authenticated;
grant update (title, slug, excerpt, body, category, image_url, updated_at) on public.articles to authenticated;

-- Controlled editorial decision: category assignment is enforced in the database.
create or replace function public.review_article(
  target_article_id uuid,
  next_status text,
  editor_note text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  reviewer_role text;
  article_category text;
begin
  reviewer_role := public.current_user_role();
  if not public.current_user_approved() then
    raise exception 'Your account is awaiting administrator approval';
  end if;

  select category into article_category
  from public.articles where id = target_article_id;

  if article_category is null then raise exception 'Article not found'; end if;
  if not public.can_edit_category(article_category) then
    raise exception 'You are not assigned to review this category';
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
end; $$;

revoke all on function public.review_article(uuid,text,text) from public;
grant execute on function public.review_article(uuid,text,text) to authenticated;

-- Admin-only management functions: approve/disable reporter or editor accounts.
create or replace function public.admin_set_account(
  target_user_id uuid,
  approved boolean,
  assigned_role text default 'reporter'
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_user_role() <> 'admin' or not public.current_user_approved() then
    raise exception 'Only an approved administrator can manage accounts';
  end if;
  if assigned_role not in ('reporter','editor','admin') then
    raise exception 'Invalid role';
  end if;
  update public.profiles
  set is_approved = approved, role = assigned_role
  where id = target_user_id;
  if not found then raise exception 'Account not found'; end if;
end; $$;

revoke all on function public.admin_set_account(uuid,boolean,text) from public;
grant execute on function public.admin_set_account(uuid,boolean,text) to authenticated;

create or replace function public.admin_assign_editor_category(
  target_editor_id uuid,
  target_category text,
  should_assign boolean
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_user_role() <> 'admin' or not public.current_user_approved() then
    raise exception 'Only an approved administrator can assign editor categories';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = target_editor_id and role = 'editor' and is_approved = true
  ) then raise exception 'Target account is not an approved editor'; end if;

  if should_assign then
    insert into public.editor_categories(editor_id, category, assigned_by)
    values (target_editor_id, target_category, auth.uid())
    on conflict (editor_id, category) do nothing;
  else
    delete from public.editor_categories
    where editor_id = target_editor_id and category = target_category;
  end if;
end; $$;

revoke all on function public.admin_assign_editor_category(uuid,text,boolean) from public;
grant execute on function public.admin_assign_editor_category(uuid,text,boolean) to authenticated;

-- Category assignment is visible to the editor concerned and administrators.
drop policy if exists "editor category read" on public.editor_categories;
create policy "editor category read" on public.editor_categories for select to authenticated
using (
  editor_id = auth.uid()
  or public.current_user_role() = 'admin'
);

-- Storage uploads: only approved reporters/editors/admins can upload to own UID folder.
drop policy if exists "signed in users upload own article images" on storage.objects;
create policy "approved users upload own article images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'article-images'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.current_user_approved()
);

-- ADMIN SETUP (run manually in SQL editor after the first two owner/editor accounts register):
-- update public.profiles set role='admin', is_approved=true
-- where id=(select id from auth.users where email='OWNER_EMAIL');
-- update public.profiles set role='admin', is_approved=true
-- where id=(select id from auth.users where email='DESIGNATED_EDITOR_EMAIL');
--
-- For category editors, an admin can run:
-- update public.profiles set role='editor', is_approved=true
-- where id=(select id from auth.users where email='SECTION_EDITOR_EMAIL');
-- select public.admin_assign_editor_category(
--   (select id from auth.users where email='SECTION_EDITOR_EMAIL'),
--   'Education', true
-- );
--
-- SECURITY SETTING:
-- Supabase Dashboard -> Authentication -> Providers -> Email:
-- Disable public sign-ups. Admins invite/enable approved contributors through the
-- Supabase dashboard or a future trusted server-side invitation endpoint.
-- Do not add a service-role key to VITE_ browser variables.
