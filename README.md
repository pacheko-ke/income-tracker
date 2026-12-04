# Ledgerly

Ledgerly is a React/Vite finance tracker. User data is stored in Supabase Postgres and protected by Supabase Auth and row-level security. The Vite app can be deployed to Vercel.

## Set up Supabase

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql).
3. In Supabase Auth URL settings, allow your local URL (`http://localhost:5173`) and your deployed Vercel URL as redirect URLs.
4. To enable Google sign-in, enable the Google provider under Supabase Auth providers. Create a Google OAuth web client and add the callback URL shown by Supabase (usually `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI in Google Cloud. Enter the Google client ID and secret in Supabase—not in this frontend or Vercel.
5. Copy the project URL and anon/publishable key from Supabase project API settings.
6. Add the project URL and public anon/publishable key locally. You can use the `VITE_` names below or the `SUPABASE_URL` and `SUPABASE_ANON_KEY`/`SUPABASE_PUBLISHABLE_KEY` names:

   ```text
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
   ```

7. Run `npm run dev`, then create an account in Ledgerly. If email confirmation is enabled, confirm the email before signing in.

Do not put a Supabase `service_role` key in this frontend or in any `VITE_` variable. The browser uses only the public anon/publishable key; row-level security ensures each account can access only its own records.

## Deploy to Vercel

Import the repository into Vercel and use the Vite defaults (`npm run build`, output directory `dist`). Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the Vercel project's environment variables for each deployment environment, then redeploy.

Existing browser data is intentionally not imported. Each new account starts with an empty ledger. Currency and financial records are stored in Supabase; theme and Wrapped dismissal remain device-local preferences.
