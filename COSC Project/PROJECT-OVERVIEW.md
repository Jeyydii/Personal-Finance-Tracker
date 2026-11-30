# Personal Finance Insight Tracker — Project Overview

## 1. Definition

Personal Finance Insight Tracker is a small web application for individual users who want to keep track of their money in one place. It runs as static HTML, CSS, and JavaScript pages, with all user data stored in a Supabase project. There is no PHP, MySQL, or build step in the active application; Apache in XAMPP serves the pages locally over `http://localhost` (README.md, .htaccess).

Many people record income and expenses but find it hard to see what the numbers mean. This system lets users record income and expenses, set budgets, and ask an AI to explain their spending patterns. The dashboard turns the recorded data into monthly totals and charts, while the Ask AI page gives short, plain-language answers based only on that user's own data (index.html, insights.html, README.md).

The app is suited to a school or capstone presentation because each part is easy to demonstrate: users get a private account, default categories are created automatically at sign-up, and Row Level Security keeps one user's records separate from another's (js/auth.js, supabase/schema.sql).

## 2. Key Functionalities

**Account registration** — Users sign up with a full name, email, and a password of at least eight characters, with matching confirmation and a password strength indicator; a confirmation email can be resent if needed (register.html, js/auth.js).

**Login and logout** — Users log in with email and password, can choose "remember me", and are returned to the page they originally requested; logout is available from the header user menu and from Settings (login.html, js/app.js, js/auth.js, settings.html, js/settings.js).

**Password reset and password change** — The Forgot password page sends a reset link, the Reset password page sets a new password through the recovery session, and the Settings page lets signed-in users change their password with confirmation and strength feedback (forgot-password.html, reset-password.html, settings.html, js/auth.js, js/settings.js).

**Adding, editing, and deleting transactions** — A modal form records the type, amount, date, category, and an optional note; amounts are validated and stored as integer cents, and deletion asks for confirmation (transactions.html, js/transactions.js, js/data.js, js/utils.js).

**Search, filters, and sorting** — The transaction list can be filtered by date range, type, category, and words in the note, sorted by newest/oldest date or highest/lowest amount, and reset with a Clear filters button (transactions.html, js/transactions.js).

**Default and custom categories** — Sign-up creates twelve default expense and income categories; users can add their own categories with a name, type, and colour, edit them, and delete only custom ones (categories.html, js/categories.js, supabase/schema.sql).

**Monthly budgets with progress tracking** — Users set a monthly limit per expense category, edit or remove budgets, and see progress bars with percentage used, amount remaining, and an over-budget warning (budgets.html, js/budgets.js, js/data.js, supabase/schema.sql).

**Dashboard summary and charts** — The Overview page shows income, expenses, net balance, and savings rate with last-month comparisons, plus a doughnut chart of expenses by category and a six-month income-versus-expenses bar chart (index.html, js/dashboard.js, js/charts.js).

**Ask AI spending insights** — Users choose a date range and type a question or select a suggested question; the Edge Function builds a compact summary from that user's data, calls the AI provider, and returns a short explanation in the chat panel (insights.html, js/insights.js, js/data.js, supabase/functions/explain-spending/index.ts).

**Insight history** — Successful questions and answers are saved with their date range, shown in a history list, can be reopened in the chat, and can all be cleared at once (insights.html, js/insights.js, js/data.js, supabase/schema.sql).

## 3. Additional Functionalities

**Already implemented extras**

- **Dark mode** — A top-bar toggle switches between light and dark themes and saves the choice in browser storage; charts re-render with theme colours (js/app.js, css/styles.css, js/charts.js).
- **Settings page** — Users can edit their profile name and display currency, review account information, change their password, and log out (settings.html, js/settings.js).
- **Shared month navigation** — Previous/next month controls in the top bar update the dashboard, transaction date range, budgets, and insight date range together, and the choice is saved in browser storage (js/app.js, js/dashboard.js, js/transactions.js, js/budgets.js, js/insights.js).
- **Route protection** — Protected pages redirect logged-out visitors to the login page and keep page content hidden until the session check finishes (js/auth.js, js/app.js, css/styles.css).
- **Helpful interface details** — Toast messages, empty states, loading button states, HTML escaping of user text, and a responsive layout with a collapsible sidebar on small screens (js/utils.js, css/styles.css).
- **Optional demo data** — A seed SQL file can add a demo user with six months of transactions, current-month budgets, and one saved insight for presentations (supabase/seed.sql).
- **Connection diagnostic page** — A local test page checks the session and table access with count-only queries, without reading row data (test-connection.html).
- **AI guardrails** — The Edge Function limits questions to 20 per day per user, restricts the date range to one year or less, validates the JWT, and sends only a compact summary to the AI provider (supabase/functions/explain-spending/index.ts).

**Suggested future features** (not implemented in the current code)

- Recurring transactions for regular salary payments and bills.
- Savings goals with target amounts and progress tracking.
- Receipt uploads attached to transactions.
- Bank CSV import for bringing in existing transaction history.
- Multi-currency conversion with exchange rates; the current currency setting only changes how amounts are displayed.
- Monthly email summaries of income, spending, and budget use.
- Spending alerts when a category approaches or exceeds its budget.
- Data export of transactions and budgets to CSV or another downloadable format.

## 4. Tech Stack Overview

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | HTML, CSS, and plain JavaScript loaded with classic script tags | Static pages, forms, navigation, validation, and DOM rendering; no build tools are used (README.md, index.html). |
| Frontend charts | Chart.js 4.4.7 from a CDN script tag | Doughnut chart for expenses by category and bar chart for six months of income and expenses (index.html, js/charts.js). |
| Frontend Supabase client | `@supabase/supabase-js` v2 from a CDN script tag | Authentication, table queries, RPC calls, and Edge Function invocation from the browser (js/supabaseClient.js, js/data.js). |
| Backend and database | Supabase PostgreSQL | Five tables (`profiles`, `categories`, `transactions`, `budgets`, `ai_insights`), reporting views, and SQL RPC functions for monthly summaries, category totals, and budget usage; money is stored as integer cents (supabase/schema.sql). |
| Backend authentication | Supabase Auth | Email/password registration, login, sessions, password reset, and the user identity used by security policies (js/auth.js, supabase/schema.sql). |
| Backend security | Row Level Security, `security_invoker` views, and `auth.uid()` filters | Every table is restricted so authenticated users can only read and change their own rows (supabase/schema.sql). |
| Backend serverless | Supabase Edge Function (`explain-spending`) written in TypeScript for Deno | Verifies the caller's JWT, reads only that user's data under RLS, builds a compact spending summary, saves the answer, and returns it to the browser (supabase/functions/explain-spending/index.ts). |
| AI integration | Anthropic Claude Messages API; model `claude-sonnet-4-5` by default, overridable with the `AI_MODEL` environment variable | Produces plain-language explanations of spending patterns; the API key is read from the `ANTHROPIC_API_KEY` Supabase secret and is never sent to the browser (supabase/functions/explain-spending/index.ts, README.md). |
| Local development and hosting | XAMPP Apache serving static files over `http://localhost/COSC%20Project/`, with `.htaccess` setting `index.html` as the directory index | Runs the app locally without PHP, MySQL, or a deployment build (README.md, .htaccess). |
| Security approach | Publishable/anon key in the frontend, AI key as a Supabase secret, RLS policies, and JWT checks in the Edge Function | Keeps database access scoped to each signed-in user and keeps the AI credential off the client (js/supabaseClient.js, supabase/schema.sql, supabase/functions/explain-spending/index.ts). |

The browser loads the static pages from Apache and uses the Supabase JavaScript client to sign in and read or write data under Row Level Security. For Ask AI, the browser calls the `explain-spending` Edge Function with the user's JWT; the function verifies the token, reads only that user's transactions, categories, budgets, and profile, and sends a compact summary to Anthropic Claude. The answer is saved in `ai_insights` and returned to the chat panel, while the AI key stays configured only as a Supabase secret.

Notes: The archived `_old-php-version/` PHP/MySQL application is not used by this app and is excluded from this overview (README.md). Data export, recurring transactions, savings goals, receipt uploads, bank CSV import, currency conversion, monthly email summaries, and spending alerts are not present in the active code. `supabase/seed.sql` contains an optional demo account; its credentials and all keys and secrets are intentionally not reproduced here.
