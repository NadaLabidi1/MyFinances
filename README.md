<div align="center">

<img src="build/icon.png" width="88" alt="MyFinance icon" />

# MyFinance

**A private, offline personal finance app for Windows.**
Track spending, plan budgets, save for goals and see where your money goes. Everything stays on your computer.

[**⬇ Download for Windows**](https://github.com/NadaLabidi1/MyFinances/releases/latest)

</div>

![Overview](docs/screenshots/overview-light.png)

## Download and install (Windows)

1. Open the [**latest release**](https://github.com/NadaLabidi1/MyFinances/releases/latest).
2. Under **Assets**, download **`MyFinance-Setup-<version>.exe`**.
3. Run it, choose where to install, and finish the setup. Shortcuts are added to the Start menu and the desktop.

> **"Windows protected your PC"?** The installer isn't code-signed yet, so Microsoft SmartScreen may warn you the first time. Click **More info → Run anyway**.

**Requirements:** Windows 10 or 11, 64-bit. No account, no internet connection needed.

### Your data

- Your data is stored in `%APPDATA%\MyFinance\data\myfinance.db`, with automatic daily backups in `%APPDATA%\MyFinance\backups`.
- Updating or uninstalling the app **never deletes your data**.
- Settings → Data & backup lets you back up, restore, save a copy, or export everything to Excel or JSON.

### Updating

Download the newer installer from the [releases page](https://github.com/NadaLabidi1/MyFinances/releases) and run it over the existing installation. Your data is migrated automatically, and a backup is taken first.

## Features

| | |
| --- | --- |
| **Overview** | Balance, income, expenses, savings rate, end-of-month projection, budget status, upcoming payments and insights computed from your own data |
| **Transactions** | Income, expenses and transfers with categories, subcategories and tags; search, filters, sorting, duplicate and bulk delete |
| **Accounts** | Bank, cash, savings and wallet accounts in TND, EUR or USD. Balances are always calculated from transactions, and transfers never count as income or spending |
| **Budgets** | An overall budget plus per-category budgets, warnings at 80% and when exceeded, optional rollover, month-to-month comparison |
| **Savings goals** | Deposits and withdrawals, progress, and a recommended monthly amount to hit the target date |
| **Recurring payments** | Daily, weekly, monthly, quarterly, yearly or custom schedules; record, skip, pause or cancel. Each occurrence can only be recorded once |
| **Net worth** | Accounts plus manual assets (car, property, investments) and liabilities (loans), tracked over time |
| **Analytics** | Any date range: trends, savings rate, category drill-down, daily spending, cash flow, balance history |
| **Reports** | Export to PDF, Excel or CSV for any period |
| **Multi-currency** | TND by default, plus EUR and USD with exchange rates you enter. Rates are never invented or fetched |
| **Comfort** | Light and dark themes, custom accent colour, global search (`Ctrl+K`), quick add (`Ctrl+N`), keyboard shortcuts (`?`) |

## Screenshots

| | |
| --- | --- |
| ![Overview in dark mode](docs/screenshots/overview-dark.png) | ![Analytics](docs/screenshots/analytics.png) |
| **Overview, dark theme** | **Analytics** |
| ![Transactions](docs/screenshots/transactions.png) | ![Budgets](docs/screenshots/budgets.png) |
| **Transactions** | **Budgets** |
| ![Recurring payments](docs/screenshots/recurring.png) | ![Settings](docs/screenshots/settings.png) |
| **Recurring payments** | **Settings** |

<sub>Screenshots show sample data.</sub>

## Privacy

MyFinance works entirely offline. It has no account, no cloud sync, no analytics and no tracking. The app blocks all outgoing network requests, and your financial data never leaves your computer unless you export it yourself.

## Building from source

Requires [Node.js](https://nodejs.org/) 22 or newer.

```powershell
git clone https://github.com/NadaLabidi1/MyFinances.git
cd MyFinances
npm install
npm run dev        # run the app with hot reload
npm test           # run the test suite
npm run dist       # build the Windows installer into dist/
```

> Close the installed MyFinance before running `npm run dev`: both use the same data folder, and only one copy can be open at a time.

Built with Electron, React, TypeScript, Vite, Tailwind CSS, Recharts and SQLite. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, database schema and decisions.
