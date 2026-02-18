const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure data directory exists and initialize SQLite database
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'expenses.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    category TEXT NOT NULL,
    description TEXT,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    idempotency_key TEXT UNIQUE
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_expenses_category_date
  ON expenses (category, date DESC);
`);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function parseAmountToCents(amount) {
  if (typeof amount === 'string') {
    amount = amount.trim();
  }
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }
  return Math.round(numeric * 100);
}

function formatAmountFromCents(cents) {
  return Number((cents / 100).toFixed(2));
}

function serializeExpense(row) {
  return {
    id: row.id,
    amount: formatAmountFromCents(row.amount_cents),
    category: row.category,
    description: row.description || '',
    date: row.date,
    created_at: row.created_at,
  };
}

// Create expense with idempotency for realistic retry behavior
app.post('/expenses', (req, res, next) => {
  try {
    const { amount, category, description = '', date } = req.body || {};
    const idempotencyKey = req.header('Idempotency-Key');

    const amountCents = parseAmountToCents(amount);
    if (amountCents === null) {
      return res
        .status(400)
        .json({ error: 'Amount must be a non-negative number' });
    }

    if (!category || typeof category !== 'string' || !category.trim()) {
      return res.status(400).json({ error: 'Category is required' });
    }

    if (!date || typeof date !== 'string') {
      return res.status(400).json({ error: 'Date is required' });
    }

    const parsedDate = new Date(date);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date' });
    }

    const normalizedDate = parsedDate.toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    if (normalizedDate > today) {
      return res.status(400).json({ error: 'Date cannot be in the future' });
    }

    const nowIso = new Date().toISOString();
    const desc = typeof description === 'string' ? description.trim() : '';

    if (idempotencyKey) {
      const existing = db
        .prepare('SELECT * FROM expenses WHERE idempotency_key = ?')
        .get(idempotencyKey);
      if (existing) {
        return res.status(200).json({
          expense: serializeExpense(existing),
          idempotent: true,
        });
      }
    }

    const id = crypto.randomUUID();
    const insert = db.prepare(`
      INSERT INTO expenses (id, amount_cents, category, description, date, created_at, idempotency_key)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    try {
      insert.run(
        id,
        amountCents,
        category.trim(),
        desc,
        normalizedDate,
        nowIso,
        idempotencyKey || null
      );
    } catch (err) {
      if (idempotencyKey && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        const existing = db
          .prepare('SELECT * FROM expenses WHERE idempotency_key = ?')
          .get(idempotencyKey);
        return res.status(200).json({
          expense: existing ? serializeExpense(existing) : null,
          idempotent: true,
        });
      }
      throw err;
    }

    const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    return res.status(201).json({
      expense: serializeExpense(created),
      idempotent: false,
    });
  } catch (err) {
    return next(err);
  }
});

// List expenses with optional category filter and sorting
app.get('/expenses', (req, res, next) => {
  try {
    const { category, sort } = req.query;

    const filters = [];
    const params = [];

    if (category) {
      const trimmed = String(category).trim();
      if (trimmed) {
        filters.push('LOWER(category) LIKE LOWER(?)');
        params.push(`%${trimmed}%`);
      }
    }

    // Default: sort by date (newest first), then category (case-insensitive)
    let orderBy = 'date DESC, LOWER(category) ASC, created_at DESC';
    if (sort === 'date_desc') {
      orderBy = 'date DESC, LOWER(category) ASC, created_at DESC';
    } else if (sort === 'category_asc') {
      orderBy = 'LOWER(category) ASC, date DESC, created_at DESC';
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM expenses ${whereClause} ORDER BY ${orderBy}`)
      .all(...params);

    const expenses = rows.map(serializeExpense);
    const totalCents = rows.reduce((sum, row) => sum + row.amount_cents, 0);

    return res.json({
      expenses,
      total: formatAmountFromCents(totalCents),
      count: expenses.length,
    });
  } catch (err) {
    return next(err);
  }
});

// Update an existing expense
app.put('/expenses/:id', (req, res, next) => {
  try {
    const { id } = req.params;
    const { amount, category, description = '', date } = req.body || {};

    const amountCents = parseAmountToCents(amount);
    if (amountCents === null) {
      return res
        .status(400)
        .json({ error: 'Amount must be a non-negative number' });
    }

    if (!category || typeof category !== 'string' || !category.trim()) {
      return res.status(400).json({ error: 'Category is required' });
    }

    if (!date || typeof date !== 'string') {
      return res.status(400).json({ error: 'Date is required' });
    }

    const parsedDate = new Date(date);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date' });
    }

    const normalizedDate = parsedDate.toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    if (normalizedDate > today) {
      return res.status(400).json({ error: 'Date cannot be in the future' });
    }

    const nowIso = new Date().toISOString();
    const desc = typeof description === 'string' ? description.trim() : '';

    const update = db.prepare(`
      UPDATE expenses
      SET amount_cents = ?, category = ?, description = ?, date = ?, created_at = ?
      WHERE id = ?
    `);

    const result = update.run(
      amountCents,
      category.trim(),
      desc,
      normalizedDate,
      nowIso,
      id
    );

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    return res.json({ expense: serializeExpense(updated) });
  } catch (err) {
    return next(err);
  }
});

// Delete an expense
app.delete('/expenses/:id', (req, res, next) => {
  try {
    const { id } = req.params;
    const del = db.prepare('DELETE FROM expenses WHERE id = ?');
    const result = del.run(id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
});

// Basic health endpoint (handy for tests / monitoring)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Error handler
app.use((err, _req, res, _next) => {
  // eslint-disable-next-line no-console
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Expense Tracker listening on http://localhost:${PORT}`);
});

module.exports = {
  app,
  parseAmountToCents,
  formatAmountFromCents,
};

