# SUITEKY

Personal finance web app for Vercel, with Supabase Auth and a PostgreSQL ledger per account. The email address is the login ID. The app supports Google sign-in, email and password signup, email verification codes, password reset codes and account sign-out.

## 1. Set up Supabase

1. Create a project at [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor → New query** and run the whole file [supabase/001_suiteky.sql](supabase/001_suiteky.sql) once. This creates `suiteky_ledgers` and its Row Level Security policies.
3. Open **Authentication → Providers → Email**. Keep email signups and **Confirm email** enabled. In the password settings, set the minimum length to **15** and turn on secure password change. Enable leaked-password protection if available on your plan.
4. Set up **custom SMTP** in Supabase Auth with a verified sender and a mail provider such as Resend, Postmark or Amazon SES. Keep the SMTP credentials in Supabase. The built-in sender is restricted to authorized project-team addresses and is for testing.
5. In **Authentication → Email Templates**, set the two templates below. Keep the expiry and Auth rate limits enabled. Optionally enable the password-changed notification to alert the account owner. The app takes a code from the email, so keep the `{{ .Token }}` placeholder in both templates.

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

4. Copy your stable production URL, such as `https://suiteky-yourname.vercel.app`. In Supabase **Authentication → URL Configuration**, set **Site URL** to it and add the exact app root including the trailing slash to **Redirect URLs**. Add `http://localhost:5173/` only when testing locally. For a custom domain, add its exact root and use it as the Site URL. Use the stable production domain for login rather than the changing Vercel preview URLs.
5. Push future code changes to `main` to trigger a production deploy.

Vercel hosts the web files. Supabase runs sign-in and PostgreSQL. The browser's Auth SDK calls the Supabase API with its public key and the signed-in user's access token. The policies use the verified account's user ID, irrespective of the email address supplied to the frontend.

## 3. Enable Google sign-in

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), choose a Google Cloud project and set up its branding and audience. Use **External** for personal Gmail accounts. During testing add the Google accounts you will use as **Test users**. For public login, move the app to production in Google when its consent-screen requirements are met.
2. Under **Clients**, create a **Web application** OAuth client. Add your Vercel origin (no path or trailing slash) to **Authorized JavaScript origins**. Add the Supabase callback URL from the Google provider screen to **Authorized redirect URIs**, usually `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
3. In Supabase **Authentication → Providers → Google**, enable Google and enter the Google Client ID and Client Secret. The secret stays in Supabase. Leave the provider's nonce and email checks at their secure defaults.
4. Open your stable Vercel URL, click **Continue with Google**, and finish in the same tab. The app exchanges the authorization code using PKCE.

## 4. Check the deployment and move existing data

- Open the stable app URL in a private window. Create an account, enter the signup email code and add one test transaction. Sign out and verify that signing in with that account shows the entry.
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
