# Supabase Setup (Email OTP + 3-Device Access + Sync)

HisaabPro remains **100% offline-first** on your device. When you also want **Email OTP login**, **same account data across up to 3 devices**, and **strict 3-device seat enforcement**, connect a free Supabase project:

1. **Create a Free Project:** Go to https://supabase.com and create a new project.
2. **Run Database Schema:** Open **SQL Editor** inside Supabase, paste the entire contents of `supabase/schema.sql`, and click **Run**.
   - Enables Row Level Security (`auth.uid() = user_id`) so every user only accesses their own data.
   - Enforces a **maximum of 3 devices per account** inside `register_device_session(...)` and lets you revoke old devices.
3. **Enable Email OTP:** Go to **Authentication -> Providers -> Email** and ensure **Email OTP** / Passwordless Sign-In is enabled. (Free tier sends Email OTP codes automatically; adjust your email template to show `{{ .Token }}` for crisp 6-digit OTP login.)
4. **Copy Credentials:** From **Project Settings -> API**, copy:
   - `Project URL` (`VITE_SUPABASE_URL`)
   - `anon / public` key (`VITE_SUPABASE_ANON_KEY` — NEVER put `service_role` in frontend env or git!)
5. **Connect in HisaabPro:**
   - Either set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` before building, **OR** open **Team Members / Backup & Sync -> Cloud Account (3 Devices + OTP)** inside HisaabPro and paste the URL & public Anon Key directly in the browser.
