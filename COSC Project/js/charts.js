// Chart.js thin wrappers. Chart.js is loaded from CDN with a classic script tag.
function themeColors() {
  const dark = document.documentElement.classList.contains('dark');
  return {
    text: dark ? '#cbd5e1' : '#475569',
    grid: dark ? 'rgba(148,163,184,.14)' : 'rgba(15,23,42,.07)',
  };
}

function baseOptions() {
  const { text, grid } = themeColors();
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { labels: { color: text, boxWidth: 12, padding: 14 } },
      tooltip: { cornerRadius: 8 },
    },
    scales: {
      x: { ticks: { color: text }, grid: { display: false } },
      y: { ticks: { color: text }, grid: { color: grid } },
    },
  };
}

function destroyIfNeeded(canvas) {
  if (canvas._pfChart) {
    canvas._pfChart.destroy();
    canvas._pfChart = null;
  }
}

function chartAvailable() {
  return typeof window.Chart !== 'undefined';
}

function renderDonut(canvas, labels, values, colors, moneyFormatter) {
  if (!canvas || !chartAvailable()) return null;
  destroyIfNeeded(canvas);
  if (!values.length) return null;
  canvas._pfChart = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: colors,
        borderWidth: 0,
        hoverOffset: 6,
      }],
    },
    options: {
      ...baseOptions(),
      cutout: '68%',
      scales: {},
      plugins: {
        ...baseOptions().plugins,
        legend: { position: 'bottom', labels: { color: themeColors().text, boxWidth: 10, padding: 12 } },
        tooltip: {
          cornerRadius: 8,
          callbacks: { label: (ctx) => ` ${ctx.label}: ${moneyFormatter(ctx.parsed)}` },
        },
      },
    },
  });
  return canvas._pfChart;
}

function renderBars(canvas, labels, income, expenses, moneyFormatter) {
  if (!canvas || !chartAvailable()) return null;
  destroyIfNeeded(canvas);
  if (!labels.length) return null;
  canvas._pfChart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Income', data: income, backgroundColor: '#22c55e', borderRadius: 6, maxBarThickness: 26 },
        { label: 'Expenses', data: expenses, backgroundColor: '#ef4444', borderRadius: 6, maxBarThickness: 26 },
      ],
    },
    options: {
      ...baseOptions(),
      plugins: {
        ...baseOptions().plugins,
        tooltip: {
          cornerRadius: 8,
          callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${moneyFormatter(ctx.parsed.y)}` },
        },
      },
    },
  });
  return canvas._pfChart;
}
