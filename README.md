# Untold Stories Media — full-stack starter

This project contains the public media website and a reporter/editor portal.

## Included

- Public homepage with Lifestyle, Education, Business, Health and other categories
- Public article feed (published stories only)
- Reporter registration and login
- Reporter dashboard and article submissions
- Draft saving and image upload (5 MB limit)
- Editorial queue for editors/admins
- Publish, reject and request-revision actions
- Supabase database schema, authentication and Row Level Security policies
- Contact information and Southern Delta University student portal link

## Important status

This is a deployable application starter, not a live hosted website yet. The backend becomes active after you connect a Supabase project and run the SQL setup. Do not treat the demo as production-ready until the setup and security checks below are completed.

## 1. Create the backend

1. Create a Supabase project at https://supabase.com.
2. Open the project's SQL Editor.
3. Run `supabase/schema.sql`.
4. In Project Settings → API, copy the Project URL and anon/publishable key.
5. Copy `.env.example` to `.env` and fill in:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

Never put the Supabase `service_role` key in this app, in GitHub, or in a browser environment variable.

## 2. Create the first administrator

1. Register your own account through the Reporter login / registration page.
2. Confirm your email if email confirmation is enabled.
3. In Supabase SQL Editor, run the promotion statement at the bottom of `supabase/schema.sql`, replacing `YOUR_ADMIN_EMAIL` with the account email you registered.
4. Refresh the app and sign in again. Your role should show as `admin`.

New public registrations always receive the `reporter` role. They cannot grant themselves editor or admin permissions.

## 3. Run locally

Install Node.js (LTS), then from this folder:

```bash
npm install
npm run dev
```

Open the local address Vite prints in the terminal.

To test a production build:

```bash
npm run build
npm run preview
```

## 4. Publish online

A hosting provider such as Vercel or Netlify can host the built Vite site.

- Import this project repository.
- Build command: `npm run build`
- Output directory: `dist`
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as deployment environment variables.
- Add your final website domain to Supabase Authentication → URL Configuration → Site URL and Redirect URLs.
- Connect a custom domain through your hosting provider and update its DNS records as instructed by that provider.

A public URL/domain is not created by this ZIP. You must own/configure a domain and approve the hosting deployment.

## 5. Editorial workflow

- A reporter registers and receives the `reporter` role.
- Reporter can save a draft or submit a story.
- Submitted articles are visible in the editor queue, not on the public homepage.
- An editor/admin can publish, reject or request revisions.
- Only `published` articles appear on the public homepage.

## 6. Contact details currently configured

- Address: P. M. B. 05, Ozoro – Kwale Road, Delta State
- Phone: +234 904 548 6364
- School email: hello@sdu.edu.ng
- Media contact email: desirevictor792@gmail.com
- Student login portal: https://student.sduportal.ng/login

Confirm that the organisation has approved use of the school contact details before public launch.

## 7. Before production launch

- Add a privacy policy, terms, editorial policy and corrections policy.
- Configure SMTP/email delivery for account confirmation and password reset.
- Add rate limiting / abuse protection and CAPTCHA to public registration.
- Add a secure editor invitation process and audit log.
- Add moderation/reporting and article revision history.
- Review image rights, contributor consent and personal-data handling.
- Back up the database and test restore procedures.
- Ask a qualified developer to review the SQL policies and deployment configuration.

Health articles should rely on credible sources and should not be presented as personalised medical advice.
