-- Untold Stories Media: promote the founder account to Super Administrator.
-- Run this in the Supabase SQL Editor ONLY after the user has been invited/created
-- in Supabase Authentication with this exact email address.
-- This grants full admin access to the account; do not run for an unverified email.

update public.profiles
set role = 'admin',
    is_approved = true
where id = (
  select id
  from auth.users
  where lower(email) = lower('desirevictor792@gmail.com')
);

-- Verify that exactly the intended account is approved as admin.
select u.email, p.role, p.is_approved
from auth.users u
join public.profiles p on p.id = u.id
where lower(u.email) = lower('desirevictor792@gmail.com');
