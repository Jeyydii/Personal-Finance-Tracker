// Dashboard: KPIs, donut breakdown, six-month bars, budget and recent activity.
function shortMonth(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function trend(current, previous) {
  if (!previous) return 'No comparison data for last month';
  const change = Math.round(((current - previous) / previous) * 1000) / 10;
  const sign = change > 0 ? '+' : '';
  return `${sign}${change}% vs last month`;
}

function budgetClass(pct) {
  if (pct >= 100) return 'progress--over';
  if (pct >= 80) return 'progress--warn';
  return '';
}

async function load() {
  const month = state.month;
  const currency = state.currency;
  const { start, end } = monthRange(month);
  const previousMonth = shiftMonth(month, -1);

  try {
    const [summary, byCategory, budgets, recent, categories] = await Promise.all([
      getMonthlySummary(6),
      getMonthlyByCategory(month),
      getBudgetUsage(month),
      getTransactions({ from: start, to: end, limit: 5 }),
      getCategories(),
    ]);

    const current = summary.find((row) => row.month === month) ?? {
      income_cents: 0, expense_cents: 0, net_cents: 0, savings_rate: 0,
    };
    const previous = summary.find((row) => row.month === previousMonth);

    $('#kpiIncome').textContent = formatMoney(current.income_cents, currency);
    $('#kpiExpense').textContent = formatMoney(current.expense_cents, currency);
    $('#kpiNet').textContent = formatMoney(current.net_cents, currency);
    $('#kpiNet').className = `kpi__value ${current.net_cents >= 0 ? 'is-income' : 'is-expense'}`;
    $('#kpiSavings').textContent = `${Number(current.savings_rate) || 0}%`;
    $('#kpiIncomeMeta').textContent = trend(current.income_cents, previous?.income_cents ?? 0);
    $('#kpiExpenseMeta').textContent = trend(current.expense_cents, previous?.expense_cents ?? 0);
    $('#donutHint').textContent = `${monthLabel(month)} · expenses`;

    const categoryLookup = new Map(categories.map((c) => [c.id, c]));
    const expenses = byCategory.filter((row) => row.type === 'expense' && Number(row.total_cents) > 0);
    const donutEmpty = $('#donutEmpty');
    const donutCanvas = $('#donutChart');
    if (expenses.length && chartAvailable()) {
      donutEmpty.innerHTML = '';
      donutCanvas.style.display = '';
      renderDonut(
        donutCanvas,
        expenses.map((row) => row.category_name),
        expenses.map((row) => Number(row.total_cents)),
        expenses.map((row) => row.color || '#94a3b8'),
        (cents) => formatMoney(cents, currency),
      );
    } else {
      donutCanvas.style.display = 'none';
      donutEmpty.innerHTML = chartAvailable()
        ? emptyState('No expenses yet', `Add an expense in ${monthLabel(month)} to see the breakdown.`)
        : emptyState('Chart unavailable', 'Chart.js could not be loaded from the CDN.');
    }

    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
    const summaryLookup = new Map(summary.map((row) => [row.month, row]));
    const barEmpty = $('#barEmpty');
    const barCanvas = $('#barChart');
    if (months.some((key) => summaryLookup.has(key)) && chartAvailable()) {
      barEmpty.innerHTML = '';
      barCanvas.style.display = '';
      renderBars(
        barCanvas,
        months.map(shortMonth),
        months.map((key) => Number(summaryLookup.get(key)?.income_cents ?? 0)),
        months.map((key) => Number(summaryLookup.get(key)?.expense_cents ?? 0)),
        (cents) => formatMoney(cents, currency),
      );
    } else {
      barCanvas.style.display = 'none';
      barEmpty.innerHTML = emptyState('No history yet', 'Your last six months will appear here once you add transactions.');
    }

    const budgetList = $('#budgetList');
    budgetList.innerHTML = budgets.length ? budgets.slice(0, 6).map((row) => {
      const pct = Number(row.used_pct) || 0;
      return `<div class="budget">
        <div class="budget__head">
          <span class="budget__name"><span class="dot" style="background:${escapeHtml(row.color)}"></span> ${escapeHtml(row.category_name)}</span>
          <span class="budget__numbers">${formatMoney(row.spent_cents, currency)} / ${formatMoney(row.limit_cents, currency)}</span>
        </div>
        <div class="progress ${budgetClass(pct)}"><div class="progress__bar" style="width:${Math.min(pct, 100)}%"></div></div>
        <div class="budget__meta"><span>${pct}% used</span><span>${pct >= 100 ? 'Over budget' : `${formatMoney(row.remaining_cents, currency)} left`}</span></div>
      </div>`;
    }).join('') : emptyState('No budgets set', 'Set a monthly limit in the Budgets page.');

    const recentList = $('#recentList');
    recentList.innerHTML = recent.length ? recent.map((row) => {
      const category = categoryLookup.get(row.category_id);
      return `<div class="list__item">
        <span class="dot" style="background:${escapeHtml(category?.color ?? '#94a3b8')}"></span>
        <div class="list__main">
          <div class="list__title">${escapeHtml(category?.name ?? 'Uncategorized')}</div>
          <div class="list__sub">${formatDate(row.transaction_date)}${row.note ? ` · ${escapeHtml(row.note)}` : ''}</div>
        </div>
        <span class="amount ${row.type === 'income' ? 'is-income' : 'is-expense'}">${row.type === 'income' ? '+' : '-'}${formatMoney(row.amount_cents, currency)}</span>
      </div>`;
    }).join('') : emptyState('Nothing recorded', `Add your first transaction in ${monthLabel(month)}.`);
  } catch (error) {
    showToast(error.message || 'Could not load the dashboard.', 'error');
  }
}

ready.then(() => {
  load();
  onMonthChange(load);
});
$('#themeToggle')?.addEventListener('click', () => setTimeout(load, 60));
