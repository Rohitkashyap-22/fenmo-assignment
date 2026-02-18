# Expense Tracker (Assignment)

This is a minimal full‑stack **Expense Tracker** built to satisfy the assignment requirements: users can record and review personal expenses in a way that behaves correctly under realistic conditions (retries, refreshes, slow/failing networks).

## Stack & Project Layout

- **Runtime**: Node.js
- **Backend**: Express + SQLite (via `better-sqlite3`)
- **Frontend**: Simple static HTML/CSS/JS served by Express

Structure:

- `src/server.js` – Express app and Expense API
- `public/` – Static frontend (`index.html`, `styles.css`, `app.js`)
- `data/expenses.db` – SQLite database file (created on first run)
- `test/api.test.js` – Small unit tests for money helpers

## API

### POST `/expenses`

Create a new expense.

- **Request body (JSON)**:
  - `amount` – number (e.g. `123.45`)
  - `category` – string (required)
  - `description` – string (optional)
  - `date` – string, ISO‑ish date (e.g. `"2025-02-10"`)
- **Headers**:
  - `Idempotency-Key` – optional but recommended; if the same key is retried, the API returns the **same created expense** instead of creating duplicates.

Responses:

- `201 Created` – new expense created
- `200 OK` – existing expense returned for a repeated `Idempotency-Key`
- `400 Bad Request` – validation errors (negative amount, missing date, invalid date, etc.)

### GET `/expenses`

Return a list of expenses.

- **Query params (optional)**:
  - `category` – filter by category
  - `sort=date_desc` – sort by `date` (and `created_at`) newest first

Response JSON:

- `expenses` – array of `{ id, amount, category, description, date, created_at }`
- `total` – total of `amount` for the returned list
- `count` – number of returned expenses

## Frontend Features

The web UI (at `/`) includes:

- **Form** to add a new expense with fields: amount, category, description, date.
- **Validation** in the browser for non‑negative amount and required date (the API validates again on the server).
- **List/table of expenses** showing date, category, description, and amount.
- **Filter by category** (text box that refetches when changed).
- **Sort by date (newest first)** via a checkbox that toggles `sort=date_desc`.
- **Total for the current list** shown as `Total: ₹X.XX`.
- **Loading and error states** when fetching expenses or handling failures.
- **Realistic behavior for retries**:
  - The submit button is disabled while a request is in flight to avoid accidental double‑clicks.
  - Each submit uses a client‑generated `Idempotency-Key` so browser retries / slow networks don’t create duplicate expenses.
  - On page refresh, the UI always fetches from the API, so recorded expenses persist.

## Data Model & Money Handling

Database table (simplified):

- `id` – UUID string primary key
- `amount_cents` – **integer** number of paise (₹0.01); avoids floating‑point errors for money
- `category` – text
- `description` – text (optional)
- `date` – text, stored as `"YYYY-MM-DD"`
- `created_at` – ISO string with timestamp
- `idempotency_key` – unique text used to make POST `/expenses` retries safe

### Persistence Choice: SQLite

I chose **SQLite** because:

- It is durable and file‑backed (unlike an in‑memory store), so data survives restarts.
- It’s simple to embed in a small Node app without a separate DB server.
- It supports constraints and indexes, which help maintain correctness for money (non‑negative amounts) and idempotency (unique keys).

Trade‑off: SQLite is not horizontally scalable for very high write volumes, but it is more than sufficient—and operationally simple—for a small personal finance tool.

## Realistic Behavior & Edge Cases

- **Network retries & double submits**:
  - The client sends an `Idempotency-Key` header for each create request.
  - The backend stores this key and treats repeats as the **same logical operation**, returning the original expense instead of inserting duplicates.
- **Page refreshes**:
  - All data is stored in SQLite.
  - On load, the frontend calls `GET /expenses` to repopulate the list.
- **Slow or failing API responses**:
  - The UI shows a loading indicator while fetching expenses.
  - Errors during fetch or submit show clear messages and allow the user to try again.
- **Money correctness**:
  - Amounts are stored as `amount_cents` (integer paise) in the database.
  - Amounts are converted to two decimal places only when serializing for the API / UI.

## Running the App Locally

Prerequisites:

- Node.js (v18+ recommended)

Install dependencies:

```bash
cd Fenmo
npm install
```

Start the server:

```bash
npm start
```

Then open `http://localhost:3000` in your browser.

On first run, the app will create `data/expenses.db` and the `expenses` table automatically.

## Tests

There is a small test file that exercises the money helper functions to avoid floating‑point mistakes:

```bash
npm test
```

These tests are not exhaustive but demonstrate how the critical money conversion logic behaves.

## Trade-offs and Intentional Omissions

- **Authentication / multi‑user support**: omitted for simplicity; the API is single‑user.
- **Advanced validation and i18n**: basic validation is implemented; full localization and more complex rules are out of scope for this exercise.
- **No heavy frontend framework** (React/Vue/etc.): a simple static UI is sufficient for the given requirements and keeps the stack small.
- **Limited test coverage**: only key helper logic is tested due to the timebox; in a real project I would add request‑level tests and more edge‑case coverage.

