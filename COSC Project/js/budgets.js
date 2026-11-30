// Budgets: per-category monthly limits with progress and over-budget warnings.
function progressClass(pct) {
  if (pct >= 100) return 'progress--over';
  if (pct >= 80) return 'progress--warn';
  return '';
}

async function load() {
  try {
    const [allCategories, rows] = await Promise.all([
      getCategories(),
      getBudgetUsage(state.month),
    ]);
    const selected = $('#budgetCategory').value;
    $('#budgetCategory').innerHTML = allCategories
      .filter((category) => category.type === 'expense')
      .map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`)
      .join('');
    if ([...$('#budgetCategory').options].some((option) => option.value === selected)) {
      $('#budgetCategory').value = selected;
    }

    $('#budgetHint').textContent = monthLabel(state.month);
    $('#budgetList').innerHTML = rows.length ? rows.map((row) => {
      const pct = Number(row.used_pct) || 0;
      return `<div class="budget">
        <div class="budget__head">
          <span class="budget__name"><span class="dot" style="display:inline-block;margin-right:8px;background:${escapeHtml(row.color)}"></span>${escapeHtml(row.category_name)}</span>
          <span class="budget__numbers">${formatMoney(row.spent_cents, state.currency)} / ${formatMoney(row.limit_cents, state.currency)}</span>
        </div>
        <div class="progress ${progressClass(pct)}"><div class="progress__bar" style="width:${Math.min(pct, 100)}%"></div></div>
        <div class="budget__meta">
          <span>${pct}% used</span>
          <span>${pct >= 100 ? 'Over budget' : `${formatMoney(row.remaining_cents, state.currency)} left`}</span>
        </div>
        <div class="row-actions" style="margin-top:8px;justify-content:flex-end">
          <button class="link-button" type="button" data-edit="${escapeHtml(row.id)}" data-category="${escapeHtml(row.category_id)}" data-limit="${Number(row.limit_cents) / 100}">Edit</button>
          <button class="link-button link-button--danger" type="button" data-delete="${escapeHtml(row.id)}">Remove</button>
        </div>
      </div>`;
    }).join('') : emptyState('No budgets yet', 'Choose a category and set a monthly limit to get started.');
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
}

$('#budgetForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#saveBudget');
  $('#budgetError').textContent = '';
  try {
    const categoryId = $('#budgetCategory').value;
    if (!categoryId) throw new Error('Choose a category');
    const limitCents = parseAmountToCents($('#budgetAmount').value);
    setButtonLoading(button, true, 'Saving...');
    await saveBudget({ category_id: categoryId, month: state.month, limit_cents: limitCents });
    $('#budgetAmount').value = '';
    showToast('Budget saved', 'success');
    await load();
  } catch (error) {
    $('#budgetError').textContent = friendlyError(error);
  } finally {
    setButtonLoading(button, false);
  }
});

$('#adviceBtn').addEventListener('click', async () => {
  const button = $('#adviceBtn');
  const list = $('#adviceList');
  const errorBox = $('#adviceError');
  errorBox.textContent = '';
  list.innerHTML = '<p class="card__hint">Thinking...</p>';
  setButtonLoading(button, true, 'Thinking...');
  try {
    const range = monthRange(state.month);
    const { advice } = await getBudgetAdvice(range.start, range.end);
    list.innerHTML = advice.map((item) => `<div class="advice-item">${escapeHtml(item)}</div>`).join('');
  } catch (error) {
    list.innerHTML = '';
    errorBox.textContent = aiErrorMessage(error);
  } finally {
    setButtonLoading(button, false);
  }
});

$('#budgetList').addEventListener('click', async (event) => {
  const edit = event.target.dataset.edit;
  const remove = event.target.dataset.delete;
  if (edit) {
    $('#budgetCategory').value = event.target.dataset.category;
    $('#budgetAmount').value = event.target.dataset.limit;
    $('#budgetCategory').focus();
    return;
  }
  if (remove && confirm('Remove this budget? Past transactions are not affected.')) {
    try {
      await deleteBudget(remove);
      showToast('Budget removed', 'success');
      await load();
    } catch (error) {
      showToast(friendlyError(error), 'error');
    }
  }
});

ready.then(() => {
  load();
  onMonthChange(load);
});
