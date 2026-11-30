// Transactions page: filtering, sorting, add/edit/delete with friendly validation.
let categories = [];
let currentRows = [];
let editingId = null;

const modal = $('#transactionModal');

function filters() {
  const [sortBy, sortDir] = $('#filterSort').value.split(':');
  return {
    from: $('#filterFrom').value || null,
    to: $('#filterTo').value || null,
    type: $('#filterType').value || null,
    categoryId: $('#filterCategory').value || null,
    keyword: $('#filterKeyword').value.trim() || null,
    sortBy,
    sortDir,
  };
}

function fillCategorySelect(select, type, placeholder) {
  const selected = select.value;
  select.innerHTML = `<option value="">${placeholder}</option>` + categories
    .filter((category) => !type || category.type === type)
    .map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`)
    .join('');
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}

async function load() {
  try {
    categories = await getCategories();
    fillCategorySelect($('#filterCategory'), null, 'All categories');
    fillCategorySelect($('#txCategory'), $('#txType').value, 'Choose a category');

    currentRows = await getTransactions(filters());
    const lookup = new Map(categories.map((category) => [category.id, category]));
    const currency = state.currency;
    $('#transactionCount').textContent = currentRows.length
      ? `${currentRows.length} transaction${currentRows.length === 1 ? '' : 's'} shown`
      : 'No transactions found';

    $('#transactionTable').innerHTML = currentRows.length ? `<table>
      <thead><tr><th>Date</th><th>Category</th><th>Type</th><th>Note</th><th>Amount</th><th>Actions</th></tr></thead>
      <tbody>${currentRows.map((row) => {
        const category = lookup.get(row.category_id);
        return `<tr>
          <td>${formatDate(row.transaction_date)}</td>
          <td><span class="dot" style="display:inline-block;margin-right:8px;background:${escapeHtml(category?.color ?? '#94a3b8')}"></span>${escapeHtml(category?.name ?? 'Uncategorized')}</td>
          <td><span class="badge badge--${row.type}">${row.type}</span></td>
          <td class="note-cell">${escapeHtml(row.note ?? '—')}</td>
          <td class="amount ${row.type === 'income' ? 'is-income' : 'is-expense'}">${row.type === 'income' ? '+' : '-'}${formatMoney(row.amount_cents, currency)}</td>
          <td><div class="row-actions">
            <button class="link-button" type="button" data-edit="${escapeHtml(row.id)}">Edit</button>
            <button class="link-button link-button--danger" type="button" data-delete="${escapeHtml(row.id)}">Delete</button>
          </div></td>
        </tr>`;
      }).join('')}</tbody>
    </table>` : emptyState('No transactions found', 'Try changing the filters or add a new transaction.');
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
}

function openModal(id = null) {
  editingId = id;
  $('#txError').textContent = '';
  const row = id ? currentRows.find((item) => item.id === id) : null;
  if (row) {
    $('#modalTitle').textContent = 'Edit transaction';
    $('#txType').value = row.type;
    $('#txAmount').value = (Number(row.amount_cents) / 100).toFixed(2);
    $('#txDate').value = row.transaction_date;
    $('#txNote').value = row.note ?? '';
    fillCategorySelect($('#txCategory'), row.type, 'Choose a category');
    $('#txCategory').value = row.category_id ?? '';
  } else {
    $('#modalTitle').textContent = 'Add transaction';
    $('#txType').value = 'expense';
    $('#txAmount').value = '';
    $('#txDate').value = todayISO();
    $('#txNote').value = '';
    fillCategorySelect($('#txCategory'), 'expense', 'Choose a category');
  }
  modal.showModal();
}

$('#addTransactionBtn').addEventListener('click', () => openModal());
$('#txType').addEventListener('change', () => fillCategorySelect($('#txCategory'), $('#txType').value, 'Choose a category'));

$('#suggestCategoryBtn').addEventListener('click', async () => {
  const button = $('#suggestCategoryBtn');
  const hint = $('#aiCategoryHint');
  const description = $('#txNote').value.trim();
  hint.textContent = '';
  if ($('#txType').value !== 'expense') {
    hint.textContent = 'AI suggestions are for expenses.';
    hint.className = 'ai-hint ai-hint--error';
    return;
  }
  if (!description) {
    hint.textContent = 'Type a note first.';
    hint.className = 'ai-hint ai-hint--error';
    return;
  }
  setButtonLoading(button, true, 'Suggesting...');
  try {
    const { category } = await suggestCategory(description);
    const option = [...$('#txCategory').options].find((item) => item.textContent.trim() === category);
    if (option) {
      $('#txCategory').value = option.value;
      hint.textContent = `Suggested: ${category}. You can change it.`;
      hint.className = 'ai-hint';
    } else {
      hint.textContent = `Suggested ${category}, but it is not in your category list.`;
      hint.className = 'ai-hint ai-hint--error';
    }
  } catch (error) {
    hint.textContent = aiErrorMessage(error);
    hint.className = 'ai-hint ai-hint--error';
  } finally {
    setButtonLoading(button, false);
  }
});

$('#closeModal').addEventListener('click', () => modal.close());
$('#cancelModal').addEventListener('click', () => modal.close());
modal.addEventListener('click', (event) => { if (event.target === modal) modal.close(); });

$('#transactionForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#saveTransaction');
  $('#txError').textContent = '';
  try {
    const amountCents = parseAmountToCents($('#txAmount').value);
    const date = $('#txDate').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      throw new Error('Choose a valid date');
    }
    const categoryId = $('#txCategory').value;
    if (!categoryId) throw new Error('Choose a category');

    setButtonLoading(button, true, 'Saving...');
    await saveTransaction({
      type: $('#txType').value,
      amount_cents: amountCents,
      transaction_date: date,
      category_id: categoryId,
      note: $('#txNote').value.trim() || null,
    }, editingId);
    modal.close();
    showToast(editingId ? 'Transaction updated' : 'Transaction added', 'success');
    await load();
  } catch (error) {
    $('#txError').textContent = friendlyError(error);
  } finally {
    setButtonLoading(button, false);
  }
});

$('#transactionTable').addEventListener('click', async (event) => {
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) { openModal(editId); return; }
  if (deleteId && confirm('Delete this transaction? This cannot be undone.')) {
    try {
      await deleteTransaction(deleteId);
      showToast('Transaction deleted', 'success');
      await load();
    } catch (error) {
      showToast(friendlyError(error), 'error');
    }
  }
});

['#filterFrom', '#filterTo', '#filterType', '#filterCategory', '#filterSort'].forEach((selector) => {
  $(selector).addEventListener('change', load);
});
$('#filterKeyword').addEventListener('input', debouncedLoad());
function debouncedLoad() {
  let timer;
  return () => { clearTimeout(timer); timer = setTimeout(load, 300); };
}

$('#clearFilters').addEventListener('click', () => {
  ['#filterFrom', '#filterTo', '#filterType', '#filterCategory', '#filterKeyword'].forEach((selector) => {
    $(selector).value = '';
  });
  $('#filterSort').value = 'transaction_date:desc';
  load();
});

ready.then(() => {
  const initialRange = monthRange(state.month);
  $('#filterFrom').value = initialRange.start;
  $('#filterTo').value = initialRange.end;
  load();
  onMonthChange((month) => {
    const range = monthRange(month);
    $('#filterFrom').value = range.start;
    $('#filterTo').value = range.end;
    $('#filterSort').value = 'transaction_date:desc';
    load();
  });
  if (location.hash === '#add') {
    history.replaceState(null, '', location.pathname + location.search);
    openModal();
  }
});
