# Stage 2 — access control and category-based editorial workflow

## Decisions implemented

- One Super Administrator account: desirevictor792@gmail.com. A second editor/admin account can be added later if needed.
- Section editors can review only the categories assigned to them.
- New accounts are unapproved by default.
- Public self-registration must be disabled in Supabase Auth.
- Only an administrator can approve accounts, assign roles, and allocate editor categories.
- Only published articles appear on the public site.

## Important implementation note

The current browser app is a front-end starter. For a real production system, reporter invitations and account approvals should be performed through a trusted server-side endpoint or the Supabase dashboard. Never put the Supabase `service_role` key in the browser.

## Upgrade steps

1. Back up your existing Supabase database.
2. Run `supabase/stage2_schema.sql` in the Supabase SQL editor.
3. In Supabase Authentication settings, disable public sign-ups.
4. Invite/create the founder account in Supabase Authentication using `desirevictor792@gmail.com`.
5. Run `supabase/bootstrap_super_admin.sql` in the Supabase SQL Editor to approve that account and grant the `admin` role. This script only works after the account exists.
6. Invite reporters through the Supabase dashboard. Their profile defaults to unapproved; an administrator must approve them before they can submit.
7. Create section editor accounts, set their role to `editor`, approve them, and assign categories using `admin_assign_editor_category`.
8. Test with separate reporter, editor and admin accounts before public launch.

## Current limits / next build items

- The SQL provides database-enforced category checks for editorial review.
- The previous starter dashboard does not yet include the complete visual account-management screen, editor assignment screen, or invite interface. Those should be added with a server-side function before production.
- Do not launch until role policies, account approval, image upload, email confirmation, password reset, and backup/restore have been tested.
