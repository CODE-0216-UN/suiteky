# SUITEKY

Personal finance web app for Vercel, with Supabase Auth and a PostgreSQL ledger per verified account. Users can sign in by email or a short SUITEKY ID and password. Older SUITEKY IDs continue to work. When Google is enabled, users can create an account with Google, then copy their ID and set a password from Settings.

## 1. Set up Supabase

1. Create a project at [Supabase](https://supabase.com/dashboard).
2. Run the migrations [001_suiteky.sql](supabase/001_suiteky.sql), [002_suiteky_account_ids.sql](supabase/002_suiteky_account_ids.sql) and [003_short_account_ids.sql](supabase/003_short_account_ids.sql) once, in that order. They create the ledger, account IDs and the server-only ID lookup. On an existing SUITEKY database, run only the missing migrations.
3. Open **Authentication → Providers → Email**. Keep email signups and **Confirm email** enabled. In the password settings, set the minimum length to **15** and turn on secure password change. Enable leaked-password protection if available on your plan.
4. Deploy the [`suiteky-id-login` Edge Function](supabase/functions/suiteky-id-login/index.ts) with gateway JWT verification disabled for this function only. The function handles signed-out requests and returns a session only after Supabase verifies the password. It reads project keys from the Edge environment. If the site's host differs from `https://suiteky.vercel.app`, set the Edge secret `SUITEKY_SITE_ORIGIN` to its exact origin.
5. Google signup and Google-based password changes can operate without custom SMTP. To send verification codes and recovery emails to regular users through the legacy email path, configure custom SMTP and the templates below. Keep Auth rate limits enabled.

**Confirm signup**

```html
<p>Your SUITEKY email verification code is <strong>{{ .Token }}</strong>.</p>
<p>Enter it on the Verify email screen. Ignore this message if you did not request it.</p>
```

**Reset password**

```html
<p>Your SUITEKY password reset code is <strong>{{ .Token }}</strong>.</p>
<p>Enter it on the Reset password screen. Ignore this message if you did not request it.</p>
```

The only frontend configuration values are the **Project URL** and **Publishable key**. Find them via the project's **Connect** dialog or its API keys settings. Keep Supabase secret/service-role keys and Google/SMTP secrets out of GitHub and Vercel's `VITE_*` variables.

## 2. GitHub → Vercel

1. Extract the ZIP. Create a private GitHub repository and commit the contents of this directory as the repository root. If you use GitHub CLI, sign in with `gh auth login` and run the following from this directory.

   ```sh
   git init -b main
   git add .
   git commit -m "Add SUITEKY web app"
   gh repo create suiteky --private --source=. --remote=origin --push
   ```

2. On [Vercel](https://vercel.com/new), choose **Add New → Project**, connect GitHub and import the repository. The framework is **Vite**, build command is `npm run build`, output directory is `dist` and Node.js version is **24.x**.
3. Under **Environment Variables**, add the two values below to **Production**, then deploy. If a deployment already ran, redeploy after setting the variables. Vite reads these variables at build time.

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://YOUR_PROJECT_REF.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Your `sb_publishable_...` key |

4. Copy your stable production URL, such as `https://suiteky.vercel.app`. In Supabase **Authentication → URL Configuration**, set **Site URL** and add the app root and its PKCE redirect to **Redirect URLs**. For SUITEKY those are `https://suiteky.vercel.app/` and `https://suiteky.vercel.app/?sb_flow_id=*`. Test Google reconfirmation from Settings and verify the returned callback preserves the flow ID.
5. Push future code changes to `main` to trigger a production deploy.

**Keep me signed in on this device** uses a secure, HTTP-only cookie scoped to the Vercel device-session endpoint and expires after 14 days. To test this feature outside production, use Vercel's server runtime with a matching `SUITEKY_SITE_ORIGIN`. Close the app window and reopen it to verify restoration, then sign out and verify the next launch asks for credentials.

Vercel hosts the web files. Supabase runs sign-in and PostgreSQL. The browser's Auth SDK calls the Supabase API with its public key and the signed-in user's access token. The policies use the verified account's user ID, irrespective of the email address supplied to the frontend.

## 3. Enable Google sign-in

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), choose a Google Cloud project and set up its branding and audience. Use **External** for personal Gmail accounts. During testing add the Google accounts you will use as **Test users**. For public login, move the app to production in Google when its consent-screen requirements are met.
2. Under **Clients**, create a **Web application** OAuth client. Add your Vercel origin (no path or trailing slash) to **Authorized JavaScript origins**. Add the Supabase callback URL from the Google provider screen to **Authorized redirect URIs**, usually `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
3. In Supabase **Authentication → Providers → Google**, enable Google and enter the Google Client ID and Client Secret. The secret stays in Supabase. Leave the provider's nonce and email checks at their secure defaults.
4. Open your stable Vercel URL, click **Continue with Google**, and finish in the same tab. The app exchanges the authorization code using PKCE.

## 4. Check the deployment and move existing data

- Open the stable app URL in a private window. Sign in with Google and add a test transaction. Open **Settings → Security & sign-in**, copy the SUITEKY ID and set a password after confirming the same Google account. Sign back in with the ID and password and verify that the entry is present.
- Sign in as a different verified account in another browser session. Its ledger should be empty. Try Google sign-in with an authorized Google account and test **Forgot password?** with your email and a real reset code.
- From the existing SUITEKY site, go to **Settings → Data and backups → JSON backup** while using your personal ledger. In the Vercel app, sign in, go to **Settings → Data and backups → Restore**, select that file and review the preview before applying it.
- The app keeps a previous version for restore and offers a downloadable draft if saving fails or another tab saves first. If you encounter a conflict, download the draft before reloading and review both copies before applying a restore.

## Local development and tests

Use Node.js 24. Run `npm ci`. Copy `.env.example` to `.env.local` and enter your Supabase values. Run `npm run dev` and open `http://localhost:5173`. Run `npm test` for the sync and PostgreSQL policy tests, then `npm run build` to verify the production build. The deployment and email flows in section 4 use your actual provider settings.

## Official reference

- [Supabase email and password sign-in](https://supabase.com/docs/guides/auth/passwords)
- [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
- [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github)
- [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
