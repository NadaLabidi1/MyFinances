# MyFinance architecture

MyFinance is a single-user, offline Windows desktop application for personal finance.
It is an Electron app with a React renderer and a local SQLite database.

## 1. Architecture

```
┌────────────────────────── Renderer (sandboxed Chromium) ──────────────────────────┐
│ React 19 · Tailwind 4 · Radix primitives (shadcn-style) · Recharts · RHF + Zod    │
│ features/*  → pages and feature components (no SQL, no Node)                      │
│ lib/api.ts  → typed client: api.call('transactions:create', input)                │
└───────────────────────────────┬───────────────────────────────────────────────────┘
                                │ window.myfinance.invoke(channel, input)
┌───────────────────────────────▼──────────── Preload (contextBridge) ──────────────┐
│ Exposes one function, invoke(), plus window controls. Channel names are checked    │
│ against an allow-list. No Node APIs reach the page.                               │
└───────────────────────────────┬───────────────────────────────────────────────────┘
                                │ ipcRenderer.invoke
┌───────────────────────────────▼────────────── Main process (Node) ────────────────┐
│ ipc/router.ts   → one procedure per channel: Zod-validate input → call service    │
│ services/*      → business rules, transactions, balances, budgets, recurrence…    │
│ db/*            → node:sqlite connection, migrations, query helpers, backups       │
│ export/*        → CSV, Excel (exceljs), PDF (Chromium printToPDF)                  │
└───────────────────────────────┬───────────────────────────────────────────────────┘
                                │
                     %APPDATA%\MyFinance\data\myfinance.db  (+ backups\)

src/shared → pure TypeScript used on both sides: money arithmetic, dates,
recurrence rules, budget maths, analytics helpers, Zod schemas, domain types.
```

### Key decisions

**SQLite through `node:sqlite`, not Prisma or better-sqlite3.** Electron 45 ships Node 24,
which has a built-in synchronous SQLite driver. That means no native module to rebuild for
the Electron ABI, no query-engine binary to package, and the same driver runs under Vitest.
Prisma's engine binaries and migration tooling are a poor fit for an app that has to migrate
the user's database by itself at startup. Queries are hand-written SQL behind repository/service
functions, and every statement is parameterised.

**Money is stored as integers in minor units.** TND has 3 decimals (millimes), EUR and USD
have 2. Amounts never pass through floating point: parsing, formatting and currency
conversion use integer or BigInt arithmetic with half-away-from-zero rounding.

**One ledger table for income, expenses and transfers.** A transfer is a row with
`type = 'transfer'`, a source account and amount, and a destination account and amount.
Because the two legs live in one row, a transfer can never be half-recorded. Income and
expense queries filter on `type`, so transfers can't leak into income or spending totals.
A transfer between accounts in different currencies records both amounts, so the rate
the bank actually used is kept.

**Balances are derived, never stored.** An account's balance is
`initial_balance + income − expenses − outgoing transfers + incoming transfers`, computed in SQL.
There's no cached balance that could drift out of sync.

**The base currency is TND.** Every income and expense row stores its original amount and
currency, plus `base_amount` in TND and the `exchange_rate` used (null when the currency is
TND). Rates are never invented: the form fills in the latest rate the user configured, and a
foreign-currency entry can't be saved without one. For balances and net worth, foreign
account balances are valued with the latest configured rate on or before the date. A missing
rate is reported, not guessed.

**Savings goals are allocations, not money.** Contributions earmark part of the money that
already sits in accounts. They don't change account balances, so goals are never
double-counted. The Overview shows allocated and unallocated money separately.

**Recurring payments use a pointer, not generated rows.** Each rule keeps `next_index`, the
next occurrence number. Occurrence *n* is computed from the start date (Jan 31 → Feb 28 → Mar 31,
with no drift). Recording occurrence *n* creates a transaction and advances the pointer in one
database transaction. There's also a unique index on `(recurring_id, recurring_index)`, so
duplicates are impossible. Scheduled occurrences are projections and only become ledger
entries when they're recorded, either manually or by auto-post when the app starts.

**A typed IPC router with no hand-written contract.** The main process defines
`router = { 'accounts:list': procedure(schema, handler), … }`. The renderer imports only
`type AppRouter`, so input and output types flow end to end without duplication. Every input
is validated with Zod in the main process, whatever the renderer sends.

**Electron hardening.** The renderer runs with `contextIsolation`, `sandbox` on and
`nodeIntegration` off. Production builds get a strict CSP. Navigation and `window.open` are
blocked, every permission request is denied, and IPC senders are checked against the app's
own origin. The renderer never sees SQL, file paths of its choosing, or the database handle.

**Data safety.** The database lives in Electron's `userData` directory, not the install
directory, and the uninstaller keeps it. Migrations are additive and run in a transaction,
with a backup taken first. Backups use `VACUUM INTO`, which gives a consistent snapshot while
the database is open. They run automatically once a day, before migrations and before a
restore, and on demand.

## 2. Folder structure

```
src/
  shared/                 pure, framework-free, unit-tested
    money.ts              minor units, parsing, formatting, conversion
    dates.ts              ISO dates, months, period presets
    recurrence.ts         occurrence maths
    finance.ts            budgets, savings rate, projections, goal pacing
    insights.ts           insight generation from real aggregates
    schemas.ts            Zod schemas (IPC inputs and form validation)
    types.ts              domain types returned by services
    categories.ts         default category catalogue
  main/
    index.ts              app lifecycle, single-instance lock, window
    window.ts             BrowserWindow + security handlers
    paths.ts              userData locations
    db/
      database.ts         connection wrapper, statement cache, nested transactions
      migrations.ts       versioned, additive schema migrations + seed
    services/             accounts, categories, transactions, budgets, goals,
                          recurring, rates, networth, analytics, search,
                          notifications, settings, backup
    export/               csv.ts, excel.ts, pdf.ts, report.ts
    ipc/
      procedure.ts        validation + error envelope
      router.ts           every channel the renderer can call
  preload/
    index.ts              contextBridge API
    index.d.ts            window typings
  renderer/
    index.html
    src/
      main.tsx, App.tsx
      styles/globals.css  design tokens (light/dark, accent), base styles
      components/ui/      design-system primitives
      components/         shell: sidebar, top bar, command palette, money…
      features/           overview, transactions, accounts, budgets, goals,
                          recurring, analytics, reports, settings
      lib/                api client, query hooks, formatting context, utils
tests/
  shared/                 calculation tests
  main/                   service tests against an in-memory database
  renderer/               component tests (React Testing Library)
```

## 3. Database schema

All amounts are INTEGER minor units. Dates are `YYYY-MM-DD` text, and months are `YYYY-MM`.

| Table | Purpose | Key columns |
|---|---|---|
| `app_settings` | key/value settings (JSON values) | key, value |
| `accounts` | cash, bank, savings, wallet | name, type, currency, initial_balance, opening_date, description, color, archived_at |
| `categories` | two-level income/expense tree | name, kind, parent_id → categories, color, is_system, archived_at |
| `transactions` | the ledger | type, date, amount, currency, account_id, to_account_id, to_amount, category_id, exchange_rate, base_amount, description, notes, recurring_id, recurring_index |
| `tags`, `transaction_tags` | free-form tags | name / (transaction_id, tag_id) |
| `budgets` | monthly limits (TND) | month, category_id (NULL = overall), amount, rollover |
| `savings_goals` | goals | name, description, target_amount, currency, target_date, account_id, color, status |
| `savings_contributions` | deposits and withdrawals | goal_id, date, kind, amount, note |
| `recurring_transactions` | schedules | type, description, amount, account_id, to_account_id, to_amount, category_id, frequency, interval, interval_unit, start_date, end_date, next_index, status, auto_post |
| `exchange_rates` | manual rates to TND | currency, rate (×10⁶), effective_date |
| `net_worth_items` | manual assets and liabilities | kind, category, name, currency, notes |
| `net_worth_valuations` | value history | item_id, date, value |
| `schema_migrations` | applied migrations | version, name, applied_at |

Integrity is enforced by the database as well as by services: foreign keys
(`ON DELETE RESTRICT` for anything with financial history), CHECK constraints (positive amounts,
transfer and non-transfer column rules), triggers (a transaction's currency must match its
account's, and its category kind must match its type), and unique indexes (one budget per
category per month, one ledger row per recurring occurrence).

## 4. Roadmap

1. Architecture: Electron + Vite + TS, SQLite, migrations, IPC router.
2. Design system: tokens, typography, light/dark, accent, primitives, shell.
3. Core: accounts, categories, transactions, transfers, balance maths.
4. Financial management: budgets, goals, recurring, exchange rates, net worth.
5. Analytics: Overview, charts, insights, reports, CSV/Excel/PDF export.
6. Desktop: lifecycle, icon, backups, NSIS installer.
7. QA: unit and service tests, packaged startup smoke test.

## 5. Interface

- **Shell**: deep-green sidebar grouped into *Workspace* (Overview, Transactions, Accounts), *Planning & insights* (Budgets, Savings goals, Recurring, Analytics, Reports) and Settings; collapsible to icons (remembered per machine). The net-worth figure sits at the bottom.
- **Top bar**: breadcrumb, global search (Ctrl+K), theme toggle, notifications, profile menu. The Windows caption buttons are drawn by Electron's title-bar overlay, coloured to match.
- **Page header** (`PageHeader` in `components/shell.tsx`): eyebrow, title, one-line description, then the page's actions. Month-driven pages (Overview, Transactions, Budgets) get the month picker; pages where adding a transaction is the natural next step get *Add transaction*.
- **Tokens** live in `styles/globals.css`: light and dark palettes, tinted icon chips (green = money in, orange = money out, blue = savings), and a user-selectable accent (Settings → Appearance).
- There is no display-currency switch: every total is in TND, the base currency, and foreign balances are converted only with rates you enter.

## 6. Running and building

| Command | What it does |
| --- | --- |
| `npm run dev` | Development app with hot reload |
| `npm test` | 65 tests: money, dates, recurrence, budgets, goals, ledger, backups (Node), and UI components (jsdom) |
| `npm run typecheck` | Main/preload and renderer type checks |
| `npm run icons` | Regenerates `build/icon.png` and `build/icon.ico` |
| `npm run dist` | Builds `dist/MyFinance-Setup-<version>.exe` (NSIS, per-user, keeps data on uninstall) |

Data lives in `%APPDATA%\MyFinance\data\myfinance.db`, backups in `%APPDATA%\MyFinance\backups`.
