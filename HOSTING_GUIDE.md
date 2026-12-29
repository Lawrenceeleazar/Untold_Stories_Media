# Untold Stories Media — Hosting Guide

You now have two ready options:

## Option A — Instant public website (static, no backend)

File: `static-website.html`

This is a complete, polished, responsive public website with:
- Homepage hero and categories (Lifestyle, Education, Business, Health, etc.)
- Search and category filters
- About and contact sections
- Real contact details already filled in:
  - Address: P. M. B. 05, Ozoro – Kwale Road, Delta State
  - Phone: +234 904 548 6364
  - School email: hello@sdu.edu.ng
  - Media contact: desirevictor792@gmail.com
  - Student portal link

### How to host it for free in under 5 minutes

1. Go to https://app.netlify.com/drop (or https://pages.github.com / Vercel)
2. Drag and drop the `static-website.html` file (rename it to `index.html` first)
3. Netlify gives you a free public URL immediately (e.g. `https://something.netlify.app`)
4. Optional: connect a custom domain later

You can also open `static-website.html` directly in any browser to preview.

---

## Option B — Full interactive platform (reporters, editors, publishing)

This is the React + Supabase full-stack app.

### What it includes
- Public homepage with published articles
- Reporter registration / login
- Article draft + image upload + submit
- Editorial queue (publish / reject / request revision)
- Role system (reporter / editor / admin)
- Stage-2 access control (category-based editors + account approval)

### Steps to make it live

1. **Create a free Supabase project**
   - https://supabase.com → New project
   - Open SQL Editor → run `supabase/schema.sql`
   - Then run `supabase/stage2_schema.sql` (Stage 2 upgrade)
   - Create the founder user `desirevictor792@gmail.com` in Authentication → Users
   - Run `supabase/bootstrap_super_admin.sql` to make that user Super Admin

2. **Configure the app**
   - Copy `.env.example` to `.env`
   - Put your Project URL and anon key in it

3. **Run locally**
   ```bash
   npm install
   npm run dev
   ```

4. **Deploy to Vercel or Netlify**
   - Push the folder to a GitHub repository
   - Import into Vercel / Netlify
   - Build command: `npm run build`
   - Output directory: `dist`
   - Add environment variables:
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_ANON_KEY`
   - In Supabase → Authentication → URL Configuration, add your live site URL

### Important security notes
- Never put the `service_role` key in the frontend
- Disable public sign-ups after you create the admin (Stage 2)
- Only published articles appear on the public site
- Test with separate reporter and admin accounts before launch

---

## Recommended launch path

1. Host the static website today so the brand is online.
2. Set up Supabase + the React app in parallel.
3. When the full platform is tested, replace the static site with the full app.

Contact already configured in both versions: **desirevictor792@gmail.com**
