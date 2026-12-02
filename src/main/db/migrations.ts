/**
 * Versioned schema migrations. Rules:
 *  - migrations are append-only and never drop user data;
 *  - each runs inside a transaction together with its bookkeeping row;
 *  - the app takes a backup before applying migrations to an existing database.
 */
import type { Database } from './database'
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from '@shared/categories'

export interface Migration {
  version: number
  name: string
  up: (db: Database) => void
}

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))"

const initialSchema = `
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE accounts (
  id               INTEGER PRIMARY KEY,
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  type             TEXT    NOT NULL CHECK (type IN ('bank','cash','savings','wallet')),
  currency         TEXT    NOT NULL CHECK (currency IN ('TND','EUR','USD')),
  initial_balance  INTEGER NOT NULL DEFAULT 0,
  opening_date     TEXT    NOT NULL,
  description      TEXT,
  color            TEXT    NOT NULL DEFAULT '#7c8a9e',
  sort_order       INTEGER NOT NULL DEFAULT 0,
  archived_at      TEXT,
  created_at       TEXT    NOT NULL DEFAULT ${NOW},
  updated_at       TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX ux_accounts_name ON accounts(name COLLATE NOCASE);

CREATE TABLE categories (
  id           INTEGER PRIMARY KEY,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
  kind         TEXT    NOT NULL CHECK (kind IN ('income','expense')),
  parent_id    INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  color        TEXT    NOT NULL,
  icon         TEXT    NOT NULL DEFAULT 'circle-dashed',
  is_system    INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  sort_order   INTEGER NOT NULL DEFAULT 0,
  archived_at  TEXT,
  created_at   TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX ux_categories_name ON categories(kind, IFNULL(parent_id, 0), name COLLATE NOCASE);
CREATE INDEX ix_categories_parent ON categories(parent_id);

-- Subcategories inherit the kind of their parent and cannot be nested further.
CREATE TRIGGER trg_categories_parent_check
BEFORE INSERT ON categories
WHEN NEW.parent_id IS NOT NULL
BEGIN
  SELECT CASE
    WHEN (SELECT kind FROM categories WHERE id = NEW.parent_id) IS NOT NEW.kind
      THEN RAISE(ABORT, 'Subcategory kind must match its parent')
    WHEN (SELECT parent_id FROM categories WHERE id = NEW.parent_id) IS NOT NULL
      THEN RAISE(ABORT, 'Subcategories cannot be nested')
  END;
END;

CREATE TABLE recurring_transactions (
  id             INTEGER PRIMARY KEY,
  type           TEXT    NOT NULL CHECK (type IN ('income','expense','transfer')),
  description    TEXT    NOT NULL,
  amount         INTEGER NOT NULL CHECK (amount > 0),
  account_id     INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id  INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
  to_amount      INTEGER CHECK (to_amount IS NULL OR to_amount > 0),
  category_id    INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  notes          TEXT,
  frequency      TEXT    NOT NULL CHECK (frequency IN ('daily','weekly','monthly','quarterly','yearly','custom')),
  interval       INTEGER NOT NULL DEFAULT 1 CHECK (interval >= 1),
  interval_unit  TEXT    NOT NULL DEFAULT 'month' CHECK (interval_unit IN ('day','week','month','year')),
  start_date     TEXT    NOT NULL,
  end_date       TEXT,
  next_index     INTEGER NOT NULL DEFAULT 0 CHECK (next_index >= 0),
  status         TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
  auto_post      INTEGER NOT NULL DEFAULT 0 CHECK (auto_post IN (0,1)),
  created_at     TEXT    NOT NULL DEFAULT ${NOW},
  updated_at     TEXT    NOT NULL DEFAULT ${NOW},
  CHECK (
    (type = 'transfer' AND to_account_id IS NOT NULL AND to_account_id <> account_id AND category_id IS NULL)
    OR (type <> 'transfer' AND to_account_id IS NULL AND to_amount IS NULL AND category_id IS NOT NULL)
  ),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE transactions (
  id               INTEGER PRIMARY KEY,
  type             TEXT    NOT NULL CHECK (type IN ('income','expense','transfer')),
  date             TEXT    NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  amount           INTEGER NOT NULL CHECK (amount > 0),
  currency         TEXT    NOT NULL CHECK (currency IN ('TND','EUR','USD')),
  account_id       INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id    INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
  to_amount        INTEGER,
  category_id      INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  exchange_rate    INTEGER CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  base_amount      INTEGER,
  description      TEXT    NOT NULL,
  notes            TEXT,
  recurring_id     INTEGER REFERENCES recurring_transactions(id) ON DELETE SET NULL,
  recurring_index  INTEGER,
  created_at       TEXT    NOT NULL DEFAULT ${NOW},
  updated_at       TEXT    NOT NULL DEFAULT ${NOW},
  CHECK (
    (type = 'transfer'
      AND to_account_id IS NOT NULL AND to_account_id <> account_id
      AND to_amount IS NOT NULL AND to_amount > 0
      AND category_id IS NULL AND base_amount IS NULL AND exchange_rate IS NULL)
    OR
    (type <> 'transfer'
      AND to_account_id IS NULL AND to_amount IS NULL
      AND category_id IS NOT NULL
      AND base_amount IS NOT NULL AND base_amount > 0
      AND ((currency = 'TND' AND exchange_rate IS NULL AND base_amount = amount)
           OR (currency <> 'TND' AND exchange_rate IS NOT NULL)))
  )
);
CREATE INDEX ix_tx_date ON transactions(date);
CREATE INDEX ix_tx_type_date ON transactions(type, date);
CREATE INDEX ix_tx_account ON transactions(account_id, date);
CREATE INDEX ix_tx_to_account ON transactions(to_account_id, date) WHERE to_account_id IS NOT NULL;
CREATE INDEX ix_tx_category ON transactions(category_id, date);
-- A recurring occurrence can be recorded at most once.
CREATE UNIQUE INDEX ux_tx_recurring ON transactions(recurring_id, recurring_index) WHERE recurring_id IS NOT NULL;

-- Ledger integrity that CHECK constraints cannot express (they cannot read other tables).
CREATE TRIGGER trg_tx_integrity_insert
BEFORE INSERT ON transactions
BEGIN
  SELECT CASE
    WHEN (SELECT currency FROM accounts WHERE id = NEW.account_id) IS NOT NEW.currency
      THEN RAISE(ABORT, 'Transaction currency must match the account currency')
    WHEN NEW.type <> 'transfer' AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT NEW.type
      THEN RAISE(ABORT, 'Category kind must match the transaction type')
  END;
END;
CREATE TRIGGER trg_tx_integrity_update
BEFORE UPDATE ON transactions
BEGIN
  SELECT CASE
    WHEN (SELECT currency FROM accounts WHERE id = NEW.account_id) IS NOT NEW.currency
      THEN RAISE(ABORT, 'Transaction currency must match the account currency')
    WHEN NEW.type <> 'transfer' AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT NEW.type
      THEN RAISE(ABORT, 'Category kind must match the transaction type')
  END;
END;
-- An account's currency cannot change once it has ledger history.
CREATE TRIGGER trg_accounts_currency_lock
BEFORE UPDATE OF currency ON accounts
WHEN NEW.currency <> OLD.currency
  AND (EXISTS (SELECT 1 FROM transactions WHERE account_id = OLD.id OR to_account_id = OLD.id)
       OR EXISTS (SELECT 1 FROM recurring_transactions WHERE account_id = OLD.id OR to_account_id = OLD.id))
BEGIN
  SELECT RAISE(ABORT, 'The currency of an account with transactions cannot be changed');
END;

CREATE TABLE tags (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_tags_name ON tags(name COLLATE NOCASE);

CREATE TABLE transaction_tags (
  transaction_id  INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  tag_id          INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, tag_id)
) WITHOUT ROWID;
CREATE INDEX ix_transaction_tags_tag ON transaction_tags(tag_id);

CREATE TABLE budgets (
  id           INTEGER PRIMARY KEY,
  month        TEXT    NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  category_id  INTEGER REFERENCES categories(id) ON DELETE CASCADE,
  amount       INTEGER NOT NULL CHECK (amount >= 0),
  rollover     INTEGER NOT NULL DEFAULT 0 CHECK (rollover IN (0,1)),
  created_at   TEXT    NOT NULL DEFAULT ${NOW},
  updated_at   TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX ux_budgets_month_category ON budgets(month, IFNULL(category_id, 0));

CREATE TABLE savings_goals (
  id             INTEGER PRIMARY KEY,
  name           TEXT    NOT NULL,
  description    TEXT,
  target_amount  INTEGER NOT NULL CHECK (target_amount > 0),
  currency       TEXT    NOT NULL CHECK (currency IN ('TND','EUR','USD')),
  target_date    TEXT,
  account_id     INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  color          TEXT    NOT NULL DEFAULT '#3f8f6b',
  status         TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','archived')),
  created_at     TEXT    NOT NULL DEFAULT ${NOW},
  updated_at     TEXT    NOT NULL DEFAULT ${NOW}
);

CREATE TABLE savings_contributions (
  id          INTEGER PRIMARY KEY,
  goal_id     INTEGER NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
  date        TEXT    NOT NULL,
  kind        TEXT    NOT NULL CHECK (kind IN ('deposit','withdrawal')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  note        TEXT,
  created_at  TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE INDEX ix_contributions_goal ON savings_contributions(goal_id, date);

CREATE TABLE exchange_rates (
  id              INTEGER PRIMARY KEY,
  currency        TEXT    NOT NULL CHECK (currency IN ('EUR','USD')),
  rate            INTEGER NOT NULL CHECK (rate > 0),
  effective_date  TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX ux_rates_currency_date ON exchange_rates(currency, effective_date);

CREATE TABLE net_worth_items (
  id           INTEGER PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('asset','liability')),
  category     TEXT NOT NULL,
  name         TEXT NOT NULL,
  currency     TEXT NOT NULL CHECK (currency IN ('TND','EUR','USD')),
  notes        TEXT,
  archived_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT ${NOW},
  CHECK ((kind = 'asset' AND category IN ('investment','property','vehicle','cash','other'))
      OR (kind = 'liability' AND category IN ('loan','mortgage','credit_card','other')))
);

CREATE TABLE net_worth_valuations (
  id          INTEGER PRIMARY KEY,
  item_id     INTEGER NOT NULL REFERENCES net_worth_items(id) ON DELETE CASCADE,
  date        TEXT    NOT NULL,
  value       INTEGER NOT NULL CHECK (value >= 0),
  created_at  TEXT    NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX ux_valuations_item_date ON net_worth_valuations(item_id, date);
`

function seedCategories(db: Database): void {
  const insert = (name: string, kind: string, color: string, icon: string, order: number) =>
    db.run(
      'INSERT INTO categories (name, kind, color, icon, is_system, sort_order) VALUES (@name, @kind, @color, @icon, 1, @order)',
      { name, kind, color, icon, order }
    )
  DEFAULT_EXPENSE_CATEGORIES.forEach((c, i) => insert(c.name, 'expense', c.color, c.icon, i))
  DEFAULT_INCOME_CATEGORIES.forEach((c, i) => insert(c.name, 'income', c.color, c.icon, i))
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    up: (db) => {
      db.exec(initialSchema)
      seedCategories(db)
    }
  }
]

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

export function ensureMigrationTable(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    applied_at  TEXT NOT NULL DEFAULT ${NOW}
  )`)
}

export function currentSchemaVersion(db: Database): number {
  ensureMigrationTable(db)
  return db.value<number>('SELECT IFNULL(MAX(version), 0) FROM schema_migrations') ?? 0
}

export function pendingMigrations(db: Database): Migration[] {
  const current = currentSchemaVersion(db)
  return MIGRATIONS.filter((m) => m.version > current)
}

/** Applies pending migrations. Returns the versions applied. */
export function migrate(db: Database): number[] {
  const current = currentSchemaVersion(db)
  if (current > LATEST_SCHEMA_VERSION) {
    throw new Error(
      `This database was created by a newer version of MyFinance (schema ${current}). Update the application to open it.`
    )
  }
  const applied: number[] = []
  for (const migration of MIGRATIONS.filter((m) => m.version > current)) {
    db.transaction(() => {
      migration.up(db)
      db.run('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [migration.version, migration.name])
    })
    applied.push(migration.version)
  }
  db.exec('PRAGMA foreign_key_check')
  return applied
}
