# Personal Finance Insight Tracker

## Project description

Personal Finance Insight Tracker is a school capstone web app for recording income and expenses, setting monthly budgets, and understanding spending patterns. It is a plain HTML, CSS, and JavaScript frontend with no build step, backed by Supabase for authentication, PostgreSQL storage, and a serverless Edge Function that explains spending with AI.

The app is an installable Progressive Web App. It can be served locally with XAMPP and deployed as static files over HTTPS on Netlify.

## Features

- Email/password registration, login, logout, "remember me", and password reset
- Add, edit, and delete income and expense transactions; search, filter, and sort them
- Default and custom income/expense categories with colours
- Monthly per-category budgets with progress bars and over-budget warnings
- Dashboard with income, expenses, net balance, savings rate, month comparisons, and charts
- Ask AI chat with suggested questions, date ranges, and saved insight history
- Profile name, display currency, dark mode, responsive layout, and shared month navigation
- PWA install prompt, offline page, cached app shell, and friendly offline messages

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML5, CSS3, vanilla JavaScript, Chart.js 4 (CDN), Supabase JS v2 (CDN) |
| Backend | Supabase Auth, Supabase PostgreSQL, Row Level Security, SQL views and RPC functions |
| AI | Supabase Edge Function `explain-spending` calling the Anthropic Messages API |
| Local hosting | XAMPP Apache serving static files at `http://localhost/COSC%20Project/` |
| Production hosting | Netlify static hosting over HTTPS, configured in `netlify.toml` |
| PWA | `manifest.webmanifest`, `sw.js`, `offline.html`, `js/pwa.js`, PNG icons |

## Project structure

```text
index.html, login.html, register.html, forgot-password.html, reset-password.html
transactions.html, budgets.html, categories.html, insights.html, settings.html
offline.html                 Local-friendly offline page shown by the service worker
manifest.webmanifest         PWA name, colours, start URL, and icons
sw.js                        Versioned app-shell cache and offline navigation fallback
netlify.toml                 Static publish settings and PWA headers
.gitignore, .env.example     GitHub/ZIP exclusions and environment variable names only
css/styles.css               Theme, dark mode, cards, responsive layout, PWA controls
js/supabaseClient.js         Supabase URL + publishable key + global supabaseClient
js/auth.js                   Registration, login, logout, password reset, route guard
js/data.js                   Supabase queries, RPC calls, and Edge Function call
js/app.js                    Shared shell, month navigation, theme, sign out
js/utils.js                  Formatting, validation, toasts, friendly errors
js/charts.js, js/dashboard.js, js/transactions.js, js/budgets.js,
js/categories.js, js/insights.js, js/settings.js, js/pwa.js
assets/icons/                icon-192.png, icon-512.png, icon-maskable-512.png
supabase/schema.sql          Tables, RLS policies, RPC functions, signup trigger
supabase/seed.sql            Optional demo data
supabase/functions/          explain-spending Edge Function
_old-php-version/            Archived PHP/MySQL app, excluded from GitHub and ZIP
test-connection.html         Local diagnostic page, excluded from GitHub and ZIP
```

## Setup

1. **Supabase project.** Create a Supabase project and copy its URL and publishable/anon key into `js/supabaseClient.js`. Only a publishable key belongs in frontend code; never use a `service_role` key there.
2. **Database schema.** Open the Supabase SQL Editor, create a new query, paste all of `supabase/schema.sql`, and run it. It is safe to re-run and creates the tables, indexes, views, RPC functions, RLS policies, and the new-user trigger. `supabase/seed.sql` is optional demo data.
3. **Auth URLs.** Under Authentication > URL Configuration, set the Site URL to your deployed site (or `http://localhost/COSC%20Project/` locally) and add `reset-password.html` to the Redirect URLs.
4. **Edge Function.** From the project folder, log in and link the project, then deploy the function:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase functions deploy explain-spending
   ```
5. **AI secret.** Set the Anthropic key only as a Supabase secret, using your own key value:
   ```bash
   npx supabase secrets set ANTHROPIC_API_KEY=your-ai-key-here
   ```
   The key is never stored in the repository or sent to the browser. The function uses the model `claude-sonnet-4-5` by default and can be overridden with a `AI_MODEL` Supabase secret.

## PWA features

- `manifest.webmanifest` defines the name, short name, description, standalone display, portrait orientation, brand colours, and 192/512/maskable PNG icons under `assets/icons/`.
- `sw.js` precaches the app shell, serves pages network-first with cached/offline fallbacks, and serves static assets cache-first with background updates. It never caches Supabase API, auth, or Edge Function traffic, non-GET requests, or requests with an Authorization header.
- `offline.html` explains that data is saved in the account and that a connection is needed to load or save transactions and ask the AI. It has a **Try again** button.
- `js/pwa.js` registers the service worker, shows an **Install app** button only when the browser offers the install prompt, and shows a small banner when connectivity changes.

To install: open the deployed HTTPS site in Chrome or Edge, wait for the install icon in the address bar or use the **Install app** button, then confirm. On Android, use the browser menu > **Install app**. On iOS Safari, use **Share > Add to Home Screen**.

## Local run with XAMPP

1. Start **Apache** in XAMPP.
2. Open `http://localhost/COSC%20Project/test-connection.html` to check Supabase access, then open `http://localhost/COSC%20Project/`.
3. All paths are relative, so the same code also works at the root of a deployed site.
4. To check the PWA, open DevTools (F12) > **Application** > **Manifest** and **Service Workers**, tick **Offline**, and reload to see `offline.html`. A Lighthouse PWA audit can then be run from the Lighthouse tab.

## Deployment on Netlify

1. Push the repository to GitHub with `netlify.toml` at the root. `.gitignore` keeps `_old-php-version/`, test pages, `.env` files, and logs out of the repository.
2. In Netlify, choose **Add new site > Import an existing project** and select the repository. No build command is needed; `netlify.toml` publishes `.`.
3. Deploy. Netlify serves the site over HTTPS, which is required for PWA installation. `index.html` is the entry page, and the same relative paths work at the site root.
4. For a ZIP submission, include the app files listed in the structure above and leave out `_old-php-version/`, `test-connection.html`, `.env`, logs, and temporary files.

## Security note

Row Level Security is enabled on every table, and the SQL policies restrict each signed-in user to their own rows. The browser only ever receives the Supabase publishable/anon key. The Anthropic key is stored only as a Supabase secret and is read by the Edge Function, which verifies the caller's JWT before reading any data. The service worker never caches user financial data or supabase.co requests.
