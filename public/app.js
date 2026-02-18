const API_BASE = '';

const elements = {
  form: document.getElementById('expense-form'),
  submitButton: document.getElementById('submit-button'),
  formStatus: document.getElementById('form-status'),
  filterCategory: document.getElementById('filter-category'),
  sortMode: document.getElementById('sort-mode'),
  totalAmount: document.getElementById('total-amount'),
  loadingIndicator: document.getElementById('loading-indicator'),
  errorMessage: document.getElementById('error-message'),
  expensesBody: document.getElementById('expenses-body'),
};

let currentFilters = {
  category: '',
  sort: 'date_desc',
};

function setLoading(isLoading) {
  if (!elements.loadingIndicator) return;
  elements.loadingIndicator.hidden = !isLoading;
}

function setError(message) {
  if (!elements.errorMessage) return;
  if (!message) {
    elements.errorMessage.hidden = true;
    elements.errorMessage.textContent = '';
  } else {
    elements.errorMessage.hidden = false;
    elements.errorMessage.textContent = message;
  }
}

function setFormStatus(message, isError = false) {
  if (!elements.formStatus) return;
  elements.formStatus.textContent = message || '';
  elements.formStatus.classList.toggle('error', !!isError);
}

function toQuery(params) {
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      usp.set(key, value);
    }
  });
  const qs = usp.toString();
  return qs ? `?${qs}` : '';
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString();
  } catch {
    return dateStr;
  }
}

function formatAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0.00';
  return num.toFixed(2);
}

function generateIdempotencyKey() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `key-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function fetchExpenses() {
  setLoading(true);
  setError('');

  const params = {};
  if (currentFilters.category) {
    params.category = currentFilters.category;
  }
  if (currentFilters.sort) {
    params.sort = currentFilters.sort;
  }

  try {
    const res = await fetch(`${API_BASE}/expenses${toQuery(params)}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to load expenses (status ${res.status})`);
    }

    const body = await res.json();
    const expenses = Array.isArray(body.expenses) ? body.expenses : [];

    elements.expensesBody.innerHTML = '';
    if (expenses.length === 0) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.textContent = 'No expenses yet.';
      row.appendChild(cell);
      elements.expensesBody.appendChild(row);
    } else {
      for (const expense of expenses) {
        const row = document.createElement('tr');

        const dateCell = document.createElement('td');
        dateCell.textContent = formatDate(expense.date);
        row.appendChild(dateCell);

        const categoryCell = document.createElement('td');
        categoryCell.textContent = expense.category || '';
        row.appendChild(categoryCell);

        const descCell = document.createElement('td');
        descCell.textContent = expense.description || '';
        row.appendChild(descCell);

        const amountCell = document.createElement('td');
        amountCell.className = 'amount-col';
        amountCell.textContent = formatAmount(expense.amount);
        row.appendChild(amountCell);

        elements.expensesBody.appendChild(row);
      }
    }

    const total =
      typeof body.total === 'number' || typeof body.total === 'string'
        ? formatAmount(body.total)
        : '0.00';
    elements.totalAmount.textContent = total;
  } catch (err) {
    console.error(err);
    setError('Could not load expenses. Please check your connection and try again.');
  } finally {
    setLoading(false);
  }
}

async function handleSubmit(event) {
  event.preventDefault();

  setFormStatus('');
  setError('');

  const formData = new FormData(elements.form);
  const amount = formData.get('amount');
  const category = formData.get('category');
  const description = formData.get('description');
  const date = formData.get('date');

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    setFormStatus('Amount must be a non-negative number.', true);
    return;
  }

  if (!date) {
    setFormStatus('Date is required.', true);
    return;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  if (date > todayStr) {
    setFormStatus('Date cannot be in the future.', true);
    return;
  }

  const payload = {
    amount: numericAmount,
    category: (category || '').trim(),
    description: (description || '').trim(),
    date,
  };
  const idempotencyKey = generateIdempotencyKey();

  elements.submitButton.disabled = true;
  const originalLabel = elements.submitButton.textContent;
  elements.submitButton.textContent = 'Saving…';

  try {
    const res = await fetch(`${API_BASE}/expenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      const message = body && body.error ? body.error : 'Failed to save expense.';
      throw new Error(message);
    }

    elements.form.reset();
    const todayAfter = new Date().toISOString().slice(0, 10);
    const dateInput = document.getElementById('date');
    if (dateInput) {
      dateInput.value = todayAfter;
      dateInput.max = todayAfter;
    }

    setFormStatus('Expense saved.', false);
    await fetchExpenses();
  } catch (err) {
    console.error(err);
    setFormStatus(err.message || 'Could not save expense. Please try again.', true);
  } finally {
    elements.submitButton.disabled = false;
    elements.submitButton.textContent = originalLabel;
  }
}

function bindEvents() {
  elements.form.addEventListener('submit', handleSubmit);

  elements.filterCategory.addEventListener('input', () => {
    currentFilters.category = elements.filterCategory.value.trim();
    fetchExpenses();
  });

  elements.sortMode.addEventListener('change', () => {
    currentFilters.sort = elements.sortMode.value || 'date_desc';
    fetchExpenses();
  });
}

window.addEventListener('DOMContentLoaded', () => {
  const dateInput = document.getElementById('date');
  const today = new Date().toISOString().slice(0, 10);
  if (dateInput) {
    if (!dateInput.value) {
      dateInput.value = today;
    }
    dateInput.max = today;
  }

  bindEvents();
  fetchExpenses();
});

