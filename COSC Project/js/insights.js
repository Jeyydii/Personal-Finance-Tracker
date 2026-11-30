// Ask AI: chat panel, quick questions, date range, saved history.
let historyItems = [];
let busy = false;

function applyMonthDates() {
  const range = monthRange(state.month);
  $('#insightStart').value = range.start;
  $('#insightEnd').value = range.end;
}

function scrollChat() {
  const chat = $('#chatMessages');
  chat.scrollTop = chat.scrollHeight;
}

function addBubble(text, kind = 'ai') {
  const bubble = document.createElement('div');
  bubble.className = `bubble bubble--${kind}`;
  bubble.textContent = text;
  $('#chatMessages').appendChild(bubble);
  scrollChat();
  return bubble;
}

// Ask AI errors show the function's real message, except when offline.
function friendlyAIError(error) {
  return aiErrorMessage(error);
}

function renderHistory() {
  const container = $('#insightHistory');
  if (!historyItems.length) {
    container.innerHTML = emptyState('No questions yet', 'Ask a question below and it will be saved here.');
    return;
  }
  container.innerHTML = historyItems.map((item) => `<button class="history__item" type="button" data-open="${escapeHtml(item.id)}">
    <div class="history__q">${escapeHtml(item.question)}</div>
    <div class="history__meta">${formatDate(item.created_at)}${item.period_start ? ` · ${formatDate(item.period_start)} to ${formatDate(item.period_end)}` : ''}</div>
  </button>`).join('');
}

async function loadHistory() {
  try {
    historyItems = await getInsights();
    renderHistory();
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
}

async function ask() {
  if (busy) return;
  if (!state.user) { showToast('Please log in before asking AI.', 'error'); return; }
  const question = $('#insightQuestion').value.trim();
  const periodStart = $('#insightStart').value;
  const periodEnd = $('#insightEnd').value;

  if (!question) { showToast('Type a question first.', 'error'); return; }
  if (question.length > 500) { showToast('Keep your question under 500 characters.', 'error'); return; }
  if (!periodStart || !periodEnd || periodStart > periodEnd) {
    showToast('Choose a valid date range.', 'error');
    return;
  }

  busy = true;
  addBubble(question, 'user');
  $('#insightQuestion').value = '';
  $('#charCount').textContent = '0 / 500';
  const loading = addBubble('Analysing your data...', 'ai');
  loading.classList.add('bubble--loading');
  loading.innerHTML = '<span class="spinner" aria-hidden="true"></span> Analysing your data...';
  setButtonLoading($('#askButton'), true, 'Thinking...');

  try {
    const result = await askAI({ question, period_start: periodStart, period_end: periodEnd });
    const answer = result?.answer;
    if (!answer) throw new Error('The AI returned an empty answer.');
    loading.className = 'bubble bubble--ai';
    loading.textContent = answer;
    await loadHistory();
  } catch (error) {
    console.error('Ask AI error:', error);
    loading.className = 'bubble bubble--error';
    loading.textContent = friendlyAIError(error);
  } finally {
    busy = false;
    setButtonLoading($('#askButton'), false);
    scrollChat();
  }
}

$('#askButton').addEventListener('click', ask);
$('#insightQuestion').addEventListener('input', () => {
  $('#charCount').textContent = `${$('#insightQuestion').value.length} / 500`;
});
$('#insightQuestion').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    ask();
  }
});

$('#quickQuestions').addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (!chip) return;
  $('#insightQuestion').value = chip.textContent.trim();
  $('#charCount').textContent = `${$('#insightQuestion').value.length} / 500`;
  ask();
});

$('#insightHistory').addEventListener('click', (event) => {
  const id = event.target.dataset.open;
  const item = historyItems.find((entry) => entry.id === id);
  if (!item) return;
  addBubble(item.question, 'user');
  addBubble(item.answer, 'ai');
});

$('#clearHistory').addEventListener('click', async () => {
  if (!historyItems.length || !confirm('Delete all saved questions and answers?')) return;
  try {
    await Promise.all(historyItems.map((item) => deleteInsight(item.id)));
    showToast('History cleared', 'success');
    await loadHistory();
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
});

ready.then(() => {
  applyMonthDates();
  loadHistory();
  addBubble(`Answers use only your transactions, categories, and budgets. Viewing ${monthLabel(state.month)} by default.`, 'ai');
  onMonthChange(applyMonthDates);
});
