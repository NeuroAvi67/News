(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Utils = Orbit.Utils;
  const esc = Utils.escapeHtml;

  function articleDate(article) {
    return Utils.toDate(article.publishedAt || article.retrievedAt);
  }

  function coverageByDay(articles) {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      return { key: date.toISOString().slice(0, 10), label: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date), count: 0 };
    });
    (articles || []).forEach((article) => {
      const date = articleDate(article);
      if (!date) return;
      const key = date.toISOString().slice(0, 10);
      const day = days.find((item) => item.key === key);
      if (day) day.count += 1;
    });
    const width = 680;
    const height = 220;
    const left = 38;
    const right = 18;
    const top = 18;
    const bottom = 38;
    const max = Math.max(1, ...days.map((day) => day.count));
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const points = days.map((day, index) => ({
      x: left + (index / 6) * chartWidth,
      y: top + chartHeight - (day.count / max) * chartHeight,
      ...day
    }));
    const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    const area = `${line} L ${points[points.length - 1].x.toFixed(1)} ${top + chartHeight} L ${points[0].x.toFixed(1)} ${top + chartHeight} Z`;
    const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const y = top + chartHeight * ratio;
      const value = Math.round(max * (1 - ratio));
      return `<line class="chart-grid" x1="${left}" y1="${y}" x2="${width - right}" y2="${y}"/><text class="chart-axis" x="${left - 9}" y="${y + 4}" text-anchor="end">${value}</text>`;
    }).join('');
    const labels = points.map((point) => `<text class="chart-axis chart-x-label" x="${point.x}" y="${height - 10}" text-anchor="middle">${esc(point.label)}</text>`).join('');
    const dots = points.map((point) => `<circle class="chart-dot" cx="${point.x}" cy="${point.y}" r="4"><title>${esc(point.label)}: ${point.count} articles</title></circle>`).join('');
    return `<svg class="coverage-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Article count by day for the last seven days"><defs><linearGradient id="coverage-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4f8cff" stop-opacity=".28"/><stop offset="100%" stop-color="#4f8cff" stop-opacity="0"/></linearGradient></defs>${grid}<path class="chart-area" d="${area}" fill="url(#coverage-fill)"/><path class="chart-line" d="${line}"/>${dots}${labels}</svg>`;
  }

  function publisherBars(articles) {
    const counts = new Map();
    (articles || []).forEach((article) => {
      const name = article.publisher || 'Unknown';
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    const rows = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = Math.max(1, ...rows.map((row) => row[1]));
    if (!rows.length) return '<div class="chart-empty">No publisher data retrieved</div>';
    return `<div class="horizontal-bars">${rows.map(([name, count]) => `<div class="bar-row"><div class="bar-label" title="${esc(name)}">${esc(name)}</div><div class="bar-track"><span style="width:${Math.max(5, (count / max) * 100)}%"></span></div><strong>${count}</strong></div>`).join('')}</div>`;
  }

  function categoryDonut(articles) {
    const counts = new Map();
    (articles || []).forEach((article) => {
      const name = article.category || 'General';
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    const rows = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const total = rows.reduce((sum, row) => sum + row[1], 0);
    if (!total) return '<div class="chart-empty">No category data retrieved</div>';
    const colors = ['#5b8cff', '#62d6c5', '#a78bfa', '#f6b85f', '#f27891'];
    const circumference = 2 * Math.PI * 48;
    let offset = 0;
    const segments = rows.map(([name, count], index) => {
      const length = (count / total) * circumference;
      const segment = `<circle class="donut-segment" cx="70" cy="70" r="48" fill="none" stroke="${colors[index]}" stroke-width="14" stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)"><title>${esc(name)}: ${count}</title></circle>`;
      offset += length;
      return segment;
    }).join('');
    return `<div class="donut-wrap"><svg class="donut-chart" viewBox="0 0 140 140" role="img" aria-label="Article count by category"><circle cx="70" cy="70" r="48" fill="none" stroke="#172638" stroke-width="14"/>${segments}<text x="70" y="67" text-anchor="middle" class="donut-total">${total}</text><text x="70" y="84" text-anchor="middle" class="donut-caption">articles</text></svg><div class="chart-legend">${rows.map(([name, count], index) => `<div><i style="background:${colors[index]}"></i><span>${esc(name)}</span><strong>${count}</strong></div>`).join('')}</div></div>`;
  }

  function sparkline(values, color) {
    const data = values && values.length ? values : [0, 0, 0, 0, 0, 0, 0];
    const max = Math.max(1, ...data);
    const points = data.map((value, index) => `${(index / (data.length - 1)) * 100},${28 - (value / max) * 24}`).join(' ');
    return `<svg class="sparkline" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color || '#5b8cff'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  Orbit.Charts = { coverageByDay, publisherBars, categoryDonut, sparkline };
})();
