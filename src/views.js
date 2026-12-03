import { accountBalances, asDate, categories, dayDate, dateLabel, forecastDebt, guessBills, merchantRankings, monthlyChange, moveDate, percent, spendCategories, spendingAlerts, summarize, sumMoney, total } from './model.js';
import { badge, bulkActionBar, button, cardHeader, catIcon, catName, categoryOptions, empty, esc, gauge, goalCard, icon, iconButton, initials, input, merchantRankingsCard, moneyFormatter, spendingAlertsCard, tag, transactionRow } from './ui.js';

export const pages = [
  ['overview', 'Overview', 'overview'], ['transactions', 'Transactions', 'switch'], ['budgets', 'Budgets', 'pie'],
  ['goals', 'Goals', 'target'], ['automations', 'Automations', 'bolt'], ['challenges', 'Challenges', 'star'],
];

const pageCopy = {
  overview: ['Your money, <em>in focus.</em>', 'A little more clarity goes a long way. Here’s your financial snapshot.'],
  transactions: ['Transactions.', 'See what came in, what went out, and where it went.'],
  budgets: ['Make a plan.', 'Give your spending a little structure, one category at a time.'],
  goals: ['Build what’s next.', 'Track the things you’re saving for, and make a plan for what you owe.'],
  automations: ['Make it automatic.', 'Teach Vault your patterns and spend less time organizing.'],
  challenges: ['Small wins add up.', 'Turn simple money habits into visible progress.'],
};

const svgArt = `<svg class="balance-art" viewBox="0 0 440 250" fill="none" aria-hidden="true">
  <defs><radialGradient id="balance-halo"><stop stop-color="#72917b" stop-opacity=".36"/><stop offset="1" stop-color="#315947" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="333" cy="82" rx="200" ry="155" fill="url(#balance-halo)"/>
  <g transform="translate(310 85) rotate(-29)" stroke="#c6dcca" stroke-width="1" opacity=".25">${Array.from({ length: 22 }, (_, index) => `<ellipse rx="${70 + index * 5.6}" ry="${26 + index * 5.45}" transform="translate(${index * -1.2} ${index * 1.4}) rotate(${index * 2.7})"/>`).join('')}</g>
  <circle cx="352" cy="66" r="3" fill="#e7c886"/><circle cx="352" cy="66" r="8" stroke="#e7c886" stroke-opacity=".3"/><path d="M392 130v12m-6-6h12M238 37v8m-4-4h8" stroke="#d1e3ca" stroke-opacity=".55"/>
</svg>`;

const SAVINGS_RE = /online\s*transfer\s*to\s*sav|transfer\s*to\s*sav|to\s*savings|auto\s*save|autosave|savings\s*transfer/i;
const CARD_PAY_RE = /payment\s*thank\s*you|autopay|card\s*payment|payment\s*to\s*(chase|discover|amex|capital\s*one|citi)/i;

const isSavingsTransfer = item => item.category === 'savings' || SAVINGS_RE.test(item.name || '');

const isNonExpenseTransfer = item =>
  item.category === 'transfer' ||
  item.category === 'transfer_out' ||
  item.category === 'debt' ||
  isSavingsTransfer(item) ||
  CARD_PAY_RE.test(item.name || '');

export function getPeriodOptions(workspace, mode = 'month') {
  const today = dayDate();
  const current = mode === 'year' ? today.slice(0, 4) : today.slice(0, 7);
  const set = new Set([current]);
  for (const tx of workspace?.transactions || []) {
    if (typeof tx.date === 'string' && tx.date.length >= 7) {
      set.add(mode === 'year' ? tx.date.slice(0, 4) : tx.date.slice(0, 7));
    }
  }
  return [...set].sort((a, b) => b.localeCompare(a));
}

export function resolvePeriod(state) {
  const mode = state.periodMode === 'year' ? 'year' : 'month';
  const options = getPeriodOptions(state.workspace, mode);
  if (state.periodValue && options.includes(state.periodValue)) {
    return { mode, value: state.periodValue, options };
  }
  const txs = state.workspace?.transactions || [];
  const latestWithData = options.find(opt => txs.some(tx => tx.date?.startsWith(opt)));
  return { mode, value: latestWithData || options[0], options };
}

function formatPeriodLabel(value, mode) {
  if (mode === 'year') return value;
  const [y, m] = value.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1, 12).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function previousPeriodValue(value, mode) {
  if (mode === 'year') return String(Number(value) - 1);
  const [y, m] = value.split('-').map(Number);
  const prev = new Date(y, (m || 1) - 2, 1, 12);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function buildPeriodSummary(state) {
  const base = summarize(state.workspace);
  const { mode, value } = resolvePeriod(state);
  const prevVal = previousPeriodValue(value, mode);
  const entries = (base.byDate || []).filter(tx => tx.date?.startsWith(value));
  const prevEntries = (base.byDate || []).filter(tx => tx.date?.startsWith(prevVal));

  const calcTotals = list => {
    let cashIn = 0;
    let cashOut = 0;
    let savingsTotal = 0;
    const expenseByCategory = Object.fromEntries(Object.keys(categories).map(k => [k, 0]));
    for (const item of list) {
      if (isSavingsTransfer(item)) {
        savingsTotal += Math.abs(item.amount);
        continue;
      }
      if (isNonExpenseTransfer(item)) continue;
      if (item.amount > 0) cashIn += item.amount;
      else if (item.amount < 0) {
        const abs = Math.abs(item.amount);
        cashOut += abs;
        expenseByCategory[item.category] = (expenseByCategory[item.category] || 0) + abs;
      }
    }
    return { cashIn, cashOut, savingsTotal, expenseByCategory };
  };

  const curr = calcTotals(entries);
  const prev = calcTotals(prevEntries);
  const totalDebt = sumMoney((state.workspace.debts || []).map(d => Math.max(0, Number(d.balance) || 0)));
  const allSavingsTransfers = sumMoney((base.byDate || []).filter(isSavingsTransfer).map(item => Math.abs(item.amount)));

  return {
    ...base,
    periodMode: mode,
    periodValue: value,
    periodLabel: formatPeriodLabel(value, mode),
    entries,
    cashIn: curr.cashIn,
    cashOut: curr.cashOut,
    savingsTotal: curr.savingsTotal,
    goalBalance: base.goalBalance + allSavingsTransfers,
    previousIncome: prev.cashIn,
    previousSpend: prev.cashOut,
    expenseByCategory: curr.expenseByCategory,
    totalDebt,
  };
}

function periodBar(state) {
  const { mode, value, options } = resolvePeriod(state);
  return `<div class="period-bar" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
    <div class="segmented" aria-label="Timeframe">
      ${button('Monthly', 'period-mode', '', '', `data-mode="month" aria-pressed="${mode === 'month'}"`)}
      ${button('Yearly', 'period-mode', '', '', `data-mode="year" aria-pressed="${mode === 'year'}"`)}
    </div>
    <select id="period-select" aria-label="Select ${mode}" style="min-width:165px;">
      ${options.map(opt => `<option value="${esc(opt)}" ${opt === value ? 'selected' : ''}>${esc(formatPeriodLabel(opt, mode))}</option>`).join('')}
    </select>
  </div>`;
}

export function shell(state) {
  const selected = pages.find(([key]) => key === state.page) || pages[0];
  const [headline, subtitle] = pageCopy[state.page];
  const cadence = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const controls = {
    overview: button('Import', 'import', 'upload') + button('New transaction', 'transaction', 'plus', 'primary'),
    transactions: button('Export CSV', 'export-csv', 'download') + button('Import', 'import', 'upload') + button('New transaction', 'transaction', 'plus', 'primary'),
    budgets: button('New budget', 'budget', 'plus', 'primary'), goals: button('New goal', 'goal', 'plus', 'primary'),
    automations: button('New rule', 'rule', 'plus', 'primary'), challenges: '',
  };
  return `<div class="layout ${state.menu ? 'menu-open' : ''}">
    <button class="menu-scrim" type="button" aria-label="Close navigation" data-action="menu"></button>
    <aside class="sidebar" id="sidebar" aria-label="Sidebar">
      <a href="#overview" class="brand" data-page="overview" aria-label="Vault Money home"><span class="brand-mark">${icon('vault', 24)}</span><span>Vault<span class="brand-dot">.</span></span></a>
      <div class="workspace-label">Personal finance · by Luis Guevara</div>
      <nav class="primary-nav" aria-label="Workspace navigation"><p class="nav-label">Workspace</p>${pages.map(([key, name, glyph]) => `<a href="#${key}" class="nav-link ${key === state.page ? 'active' : ''}" data-page="${key}" ${key === state.page ? 'aria-current="page"' : ''}>${icon(glyph, 19)}<span>${name}</span>${key === state.page ? '<i></i>' : ''}</a>`).join('')}</nav>
      <div class="sidebar-bottom">
        <div class="sidebar-note"><span class="sidebar-orbit" aria-hidden="true"></span><span class="note-icon">${icon('leaf', 17)}</span><strong>Make room for more.</strong><small>Small steps. Better habits.</small></div>
        <button type="button" class="nav-link" data-action="settings">${icon('settings', 19)}<span>Settings</span></button>
        <button type="button" class="sidebar-profile" data-action="${state.user ? 'settings' : 'account'}"><span class="avatar">${esc(initials(state.user))}</span><span><strong>${esc(state.user?.name || state.user?.email || 'Vault Guest')}</strong><small>${state.user ? 'Private workspace' : 'Demo workspace'}</small></span>${icon('chevron', 15)}</button>
      </div>
    </aside>
    <div class="workspace" ${state.menu ? 'inert' : ''}>
      <header class="topbar"><div class="crumb">${iconButton('Toggle navigation', 'menu', 'menu', `aria-expanded="${state.menu}" aria-controls="sidebar"`)}<span>Workspace</span>${icon('chevron', 13)}<strong>${selected[1]}</strong></div>
        <div class="top-actions"><button type="button" class="mode" data-action="${state.user ? 'settings' : 'account'}"><span></span>${state.loading ? 'Opening workspace…' : state.user ? 'Private workspace' : 'Demo mode'}</button>
        ${iconButton('Upcoming reminders', 'reminders', 'bell')}<button class="avatar top-avatar" type="button" aria-label="${state.user ? 'Account settings' : 'Sign in'}" data-action="${state.user ? 'settings' : 'account'}">${esc(initials(state.user))}</button></div></header>
      <main id="main" tabindex="-1" class="main"><section class="page-head"><div><p class="eyebrow">${icon('calendar', 14)} ${esc(cadence)}</p><h1>${headline}</h1><p class="subtitle">${subtitle}</p></div><div class="page-actions">${controls[state.page]}</div></section>
        ${state.loading ? `<div class="work-loading" role="status"><div></div><div></div><span>Opening your private workspace…</span></div>` : state.loadError ? `<section class="card">${empty('circle', 'Private workspace unavailable', esc(state.loadError), button('Try again', 'reload', 'right', 'primary') + button('Sign out', 'logout'))}</section>` : `<div class="page-body">${['overview', 'transactions', 'budgets'].includes(state.page) ? periodBar(state) : ''}${renderPage(state)}</div>`}
      </main>
      <footer class="footer"><span>${icon('vault', 14)} Vault Money</span><span>${state.user ? 'Personal workspace' : 'Sample data · Changes reset on refresh'}</span></footer>
    </div>
    <nav class="bottom-nav" aria-label="Quick navigation">${pages.slice(0, 4).map(([key, name, glyph]) => `<a href="#${key}" data-page="${key}" class="${key === state.page ? 'active' : ''}" ${key === state.page ? 'aria-current="page"' : ''}>${icon(glyph, 20)}<span>${name}</span></a>`).join('')}<button type="button" data-action="menu" aria-label="More pages" aria-expanded="${state.menu}">${icon('menu', 20)}<span>More</span></button></nav>
  </div>`;
}

function signed(value, format, digits = 2) {
  return value < 0 ? `−${format(-value, digits)}` : `+${format(value, digits)}`;
}

function trend(current, prior, mode = 'month', invert = false) {
  const unit = mode === 'year' ? 'year' : 'month';
  if (!prior || current === prior) return `<span class="trend-label neutral">This ${unit}</span>`;
  const change = Math.round((current - prior) / prior * 1000) / 10;
  if (!change) return `<span class="trend-label neutral">Flat vs last ${unit}</span>`;
  return `<span class="trend-label ${(change > 0) !== invert ? 'positive' : 'negative'}">${icon(change > 0 ? 'up-right' : 'down-right', 13)} ${Math.abs(change)}%</span><span class="trend-caption">vs last ${unit}</span>`;
}

function stats(summary, format, state) {
  const net = summary.cashIn - summary.cashOut;
  const label = summary.periodMode === 'year' ? summary.periodValue : summary.periodLabel;
  return `<div class="metrics">
    <article class="card metric" role="button" tabindex="0" data-action="stat-filter" data-stat="income" style="cursor:pointer;"><div>${badge('down-right', 'sage', 17)}<span>Income</span></div><strong>${format(summary.cashIn)}</strong><p>${state.hidden ? esc(label) : trend(summary.cashIn, summary.previousIncome, summary.periodMode)}</p></article>
    <article class="card metric" role="button" tabindex="0" data-action="stat-filter" data-stat="expenses" style="cursor:pointer;"><div>${badge('up-right', 'sand', 17)}<span>Expenses</span></div><strong>${format(summary.cashOut)}</strong><p>${state.hidden ? esc(label) : trend(summary.cashOut, summary.previousSpend, summary.periodMode, true)}</p></article>
    <article class="card metric" role="button" tabindex="0" data-action="stat-filter" data-stat="debt" style="cursor:pointer;"><div>${badge('wallet', 'blue', 17)}<span>Credit Card Debt</span></div><strong>${format(summary.totalDebt)}</strong><p>${state.workspace.debts.length} tracked ${state.workspace.debts.length === 1 ? 'card' : 'cards'}${summary.savingsTotal ? ` · ${format(summary.savingsTotal)} saved` : ''}</p></article>
  </div><span class="sr-only">Net cash flow: ${signed(net, format)}</span>`;
}

function flowChart(state, summary, format) {
  const isYearly = summary.periodMode === 'year';
  const range = isYearly ? '12M' : state.range;
  const anchor = isYearly
    ? new Date(Number(summary.periodValue), 11, 31, 12)
    : asDate(`${summary.periodValue}-28`);
  const monthly = isYearly || range !== '1M';

  let periods = isYearly
    ? Array.from({ length: 12 }, (_, index) => {
        const start = new Date(Number(summary.periodValue), index, 1, 12);
        const end = new Date(Number(summary.periodValue), index + 1, 0, 12);
        return { start: dayDate(start), end: dayDate(end), label: start.toLocaleDateString('en-US', { month: 'short' }) };
      })
    : monthly
      ? Array.from({ length: Number(range[0]) }, (_, index) => {
          const start = new Date(anchor.getFullYear(), anchor.getMonth() - Number(range[0]) + 1 + index, 1, 12);
          const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 12);
          return { start: dayDate(start), end: dayDate(end), label: start.toLocaleDateString('en-US', { month: 'short' }) };
        })
      : Array.from({ length: 10 }, (_, index) => {
          const start = dayDate(moveDate(anchor, -29 + index * 3));
          const end = dayDate(moveDate(anchor, -27 + index * 3));
          return { start, end, label: dateLabel(end) };
        });

  // Don't plot periods that haven't started yet; they read as a collapse to zero. Keep them only if too few points remain for a line.
  const started = periods.filter(period => period.start <= summary.today);
  if (started.length >= 2) periods = started;
  for (const period of periods) {
    const entries = summary.byDate.filter(item => !isNonExpenseTransfer(item) && item.date >= period.start && item.date <= period.end);
    period.income = total(entries.filter(item => item.amount > 0));
    period.expense = Math.abs(total(entries.filter(item => item.amount < 0)));
  }

  const ceiling = Math.max(1, ...periods.flatMap(item => [item.income, item.expense]));
  const scale = 10 ** Math.floor(Math.log10(ceiling));
  const top = Math.ceil(ceiling / scale) * scale;
  const point = (period, index, kind) => [index * 600 / (periods.length - 1), 154 - period[kind] / top * 145];
  const line = kind => {
    const points = periods.map((period, index) => point(period, index, kind));
    return points.map(([left, height], index) => {
      if (index === 0) return `M${left},${height}`;
      const [prior, last] = points[index - 1];
      const midpoint = (prior + left) / 2;
      return `C${midpoint},${last} ${midpoint},${height} ${left},${height}`;
    }).join(' ');
  };
  const tabs = isYearly ? '' : `<div class="segmented" aria-label="Cash flow range">${['1M', '3M', '6M'].map(key => button(key, 'chart-range', '', '', `data-range="${key}" aria-pressed="${range === key}"`)).join('')}</div>`;
  const chartDesc = isYearly
    ? `Monthly income and expenses across ${summary.periodValue}.`
    : range === '1M'
      ? `Income and expenses for ${summary.periodLabel}.`
      : `Income and expenses over ${range[0]} months ending ${summary.periodLabel}.`;

  return `<section class="card flow-card">${cardHeader('Cash flow', chartDesc, tabs)}
    <div class="flow-legend"><span><i></i> Income</span><span><i></i> Expenses</span></div>
    ${!summary.byDate.length ? empty('trend', 'No cash flow yet', 'Log a transaction to see where your money goes.') : state.hidden ? empty('eye-off', 'Amounts hidden', 'Use the eye icon to reveal your cash flow.') : `<div class="plot-layout"><div class="chart-axis">${[top, top * 2 / 3, top / 3, 0].map(value => `<span>${format(value, 0)}</span>`).join('')}</div>
      <div class="plot"><svg viewBox="0 0 600 155" preserveAspectRatio="none" role="img" aria-label="Line chart of income and expenses. Select a point for details.">
        <defs><linearGradient id="income-fill" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#74a78a" stop-opacity=".3"/><stop offset="1" stop-color="#74a78a" stop-opacity="0"/></linearGradient></defs>
        ${[9, 57, 106, 154].map(height => `<path d="M0 ${height}H600" stroke="#e3e7df" stroke-width="1" vector-effect="non-scaling-stroke" stroke-dasharray="4 5"/>`).join('')}
        <path d="${line('income')} L600 154 H0Z" fill="url(#income-fill)"/><path d="${line('expense')}" fill="none" stroke="#bd8c51" stroke-width="2.2" vector-effect="non-scaling-stroke"/><path d="${line('income')}" fill="none" stroke="#37785c" stroke-width="2.6" vector-effect="non-scaling-stroke"/>
      </svg><div class="plot-points">${periods.map((period, index) => {
        const left = index / (periods.length - 1) * 100;
        const height = point(period, index, 'income')[1] / 155 * 100;
        const label = monthly ? dateLabel(period.start, { month: 'long', year: 'numeric' }) : `${dateLabel(period.start)} – ${dateLabel(period.end)}`;
        return `<button class="plot-point" type="button" style="--left:${left}%;--height:${height}%" data-action="chart-point" data-detail="${esc(`${label} · ${format(period.income)} income · ${format(period.expense)} expenses`)}" aria-label="${esc(`${label}, ${format(period.income)} income, ${format(period.expense)} expenses`)}"><i></i></button>`;
      }).join('')}</div><div class="chart-x">${periods.filter((_, index) => monthly || index % 3 === 0).map(item => `<span>${esc(item.label)}</span>`).join('')}</div></div></div><div class="plot-detail" aria-live="polite">Select a point to see the breakdown.</div>`}
    </section>`;
}

function changeCard(state, format) {
  if (state.hidden) return `<section class="card change-card">${cardHeader('What changed', 'Month so far vs. the same days last month')}${empty('eye-off', 'Hidden', 'Reveal amounts to see this.')}</section>`;
  const change = monthlyChange(state.workspace, new Date());
  const delta = (now, before, goodWhenUp) => {
    const diff = Math.round((now - before) * 100) / 100;
    if (!diff) return '<span class="delta flat">no change</span>';
    const good = (diff > 0) === goodWhenUp;
    return `<span class="delta ${good ? 'good' : 'bad'}">${icon(diff > 0 ? 'up-right' : 'down-right', 13)} ${format(Math.abs(diff), 0)}</span>`;
  };
  const moves = change.moves.map(move => `<li><span>${catName(move.category)}</span><span>${delta(move.current, move.prior, false)}</span></li>`).join('');
  return `<section class="card change-card">${cardHeader('What changed', 'Month so far vs. the same days last month')}
    <dl class="change-grid"><div><dt>Income</dt><dd>${format(change.income, 0)} ${delta(change.income, change.priorIncome, true)}</dd></div><div><dt>Spending</dt><dd>${format(change.spend, 0)} ${delta(change.spend, change.priorSpend, false)}</dd></div><div><dt>Saved</dt><dd>${format(change.net, 0)}${change.savingsRate === null ? '' : ` <small>${change.savingsRate}% of income</small>`}</dd></div></dl>
    ${moves ? `<p class="change-label">Biggest category moves</p><ul class="change-moves">${moves}</ul>` : '<p class="change-label">Nothing to compare yet. Log a few transactions.</p>'}</section>`;
}

function netWorthCard(state, format) {
  if (state.hidden) return `<section class="card networth-card">${cardHeader('Net worth', 'Accounts minus debt')}${empty('eye-off', 'Hidden', 'Reveal amounts to see this.')}</section>`;
  const worth = accountBalances(state.workspace);
  return `<section class="card networth-card">${cardHeader('Net worth', 'Accounts minus debt')}
    <div class="networth-total ${worth.netWorth < 0 ? 'negative' : ''}">${format(worth.netWorth)}</div>
    <ul class="account-list">${worth.rows.map(row => `<li><span>${esc(row.name)}</span><strong>${format(row.balance)}</strong></li>`).join('')}${worth.debt ? `<li class="debt"><span>Debt owed</span><strong>−${format(worth.debt)}</strong></li>` : ''}</ul></section>`;
}

function overview(state, summary, format) {
  const recent = summary.entries.slice(0, 5);
  const topSpending = Object.entries(summary.expenseByCategory).filter(([, value]) => value > 0).sort((left, right) => right[1] - left[1]);
  const palette = ['#467b61', '#8aa68a', '#d3a46d', '#b9a9ca', '#d7dcd0'];
  const leading = topSpending.slice(0, 4);
  const remainder = topSpending.slice(4).reduce((sum, [, amount]) => sum + amount, 0);
  const slices = remainder ? [...leading, ['remainder', remainder]] : leading;
  let distance = 0;
  const wedges = slices.map(([, value], index) => {
    const start = distance;
    distance += summary.cashOut ? (value / summary.cashOut * 100) : 0;
    return `${palette[index]} ${start}% ${distance}%`;
  });
  const nearBill = summary.due[0];
  const dateDelta = nearBill ? Math.round((+asDate(nearBill.date) - +asDate(summary.today)) / 86400000) : null;
  const balance = new Intl.NumberFormat('en-US', { style: 'currency', currency: state.workspace.currency, minimumFractionDigits: 2 }).formatToParts(summary.balance);
  const displayBalance = state.hidden ? format(summary.balance) : balance.map(part => ['decimal', 'fraction'].includes(part.type) ? `<span>${esc(part.value)}</span>` : esc(part.value)).join('');
  const anchorDate = summary.periodMode === 'year' ? asDate(`${summary.periodValue}-12-31`) : asDate(`${summary.periodValue}-15`);
  const rankings = merchantRankings(state.workspace, anchorDate, 5);
  const alerts = spendingAlerts(state.workspace, anchorDate);
  return `<div class="dashboard-grid"><div class="dashboard-main">
    <section class="balance-card" aria-label="Total balance">${svgArt}<div class="balance-top"><span>${icon('wallet', 18)} Total balance</span>${iconButton(state.hidden ? 'Show amounts' : 'Hide amounts', 'privacy', state.hidden ? 'eye-off' : 'eye', `aria-pressed="${state.hidden}"`)}</div>
      <div class="balance-amount">${displayBalance}</div><div class="balance-bottom">${summary.entries.length ? `<span class="balance-trend">${icon(summary.cashIn >= summary.cashOut ? 'up-right' : 'down-right', 14)} ${signed(summary.cashIn - summary.cashOut, format)}</span><span>net cash flow in ${esc(summary.periodLabel)}</span>` : `<span>No transactions logged for ${esc(summary.periodLabel)}.</span>`}</div></section>
    ${stats(summary, format, state)}${flowChart(state, summary, format)}
    <section class="card recent-card">${cardHeader(`Transactions (${summary.periodLabel})`, 'Latest activity in this period.', button('View all', 'goto', 'right', 'text-button', 'data-page-target="transactions"'))}
      ${recent.length ? `<div class="entries">${recent.map(item => transactionRow(item, format)).join('')}</div>` : empty('switch', 'Nothing in this period', 'Switch months above or import a statement.', button('New transaction', 'transaction', 'plus', 'primary'))}</section>
    </div><aside class="dashboard-rail" aria-label="Financial insights">
      <section class="card safe-card"><div class="safe-top">${badge('shield', 'sage')}<div><h2>Safe to spend</h2><p>Estimated daily allowance</p></div>${iconButton('How the allowance is calculated', 'safe-explainer', 'circle')}</div>
        <div class="safe-amount">${format(summary.safe)}</div><div class="safe-caption">per day for the rest of ${dateLabel(summary.today, { month: 'long' })}</div>
        <div class="safe-foot"><span><i></i> ${summary.remaining} ${summary.remaining === 1 ? 'day' : 'days'} remaining</span><button type="button" data-action="goto" data-page-target="budgets">View plan ${icon('chevron', 13)}</button></div></section>
      ${netWorthCard(state, format)}${changeCard(state, format)}
      <section class="card alerts-card">${cardHeader('Spending alerts', 'Budget limits and merchant spikes')}${state.hidden ? empty('eye-off', 'Alerts hidden', 'Reveal amounts to view spending alerts.') : spendingAlertsCard(alerts)}</section>
      <section class="card rankings-card">${cardHeader('Top merchants', `Highest spend (${summary.periodLabel})`)}${state.hidden ? empty('eye-off', 'Rankings hidden', 'Reveal amounts to view merchant rankings.') : merchantRankingsCard(rankings, format)}</section>
      <section class="insight-card"><div class="insight-head">${icon('sparkle', 17)}<span>Vault insight</span></div><h2>${nearBill ? 'A little heads-up.' : leading.length ? 'Meet your top category.' : 'Start with the basics.'}</h2><p>${nearBill ? `<strong>${esc(nearBill.name)}</strong> is due ${dateDelta === 0 ? 'today' : dateDelta === 1 ? 'tomorrow' : `on ${dateLabel(nearBill.date)}`} for <strong>${format(nearBill.amount)}</strong>.` : leading.length ? `<strong>${catName(leading[0][0])}</strong> makes up ${percent(leading[0][1], summary.cashOut)}% of ${esc(summary.periodLabel)} spending.` : 'Add recurring bills to see what’s coming up before you spend.'}</p>
        ${button(nearBill ? 'See upcoming bills' : leading.length ? 'See budgets' : 'Set up a bill', nearBill || leading.length ? 'goto' : 'bill', 'right', 'text-button', `data-page-target="${nearBill ? 'automations' : 'budgets'}"`)}</section>
      <section class="card breakdown">${cardHeader('Spending breakdown', `${summary.periodLabel} by category`)}
        ${slices.length && !state.hidden ? `<div class="donut" style="--wedges:conic-gradient(${wedges.join(', ')})"><div><span>Spent</span><strong>${format(summary.cashOut, 0)}</strong></div></div><div class="category-list">${slices.map(([key, amount], index) => {
          const row = `<span><i style="--dot:${palette[index]}"></i>${key === 'remainder' ? 'All other expenses' : catName(key)}</span><strong>${format(amount, 0)}</strong>`;
          return key === 'remainder' ? `<div>${row}</div>` : `<button type="button" data-action="browse-category" data-category="${key}" title="See ${catName(key).toLowerCase()} transactions">${row}</button>`;
        }).join('')}</div>` : empty(state.hidden ? 'eye-off' : 'pie', state.hidden ? 'Breakdown hidden' : 'Nothing to break down yet', state.hidden ? 'Reveal amounts to see categories.' : 'Expenses show up here as you log them.')}</section>
      <section class="card goals-widget">${cardHeader('Savings goals', 'A little closer with every step.', iconButton('Open goals', 'goto', 'chevron', 'data-page-target="goals"'))}${state.workspace.goals.length ? state.workspace.goals.slice(0, 2).map(item => goalCard(item, format)).join('') : empty('target', 'What are you saving for?', 'Set a target and track your progress.', button('New goal', 'goal', 'plus'))}</section>
    </aside></div>`;
}

export function filteredTransactions(state) {
  const { value } = resolvePeriod(state);
  const lookup = state.search.trim().toLowerCase();
  return state.workspace.transactions.filter(item => {
    if (value && !item.date?.startsWith(value)) return false;
    if (state.filter === 'income' && (item.amount <= 0 || isNonExpenseTransfer(item))) return false;
    if (state.filter === 'expenses' && (item.amount >= 0 || isNonExpenseTransfer(item))) return false;
    if (state.category) {
      if (state.category === 'savings' && !isSavingsTransfer(item)) return false;
      else if (state.category === 'debt' && item.category !== 'debt' && !CARD_PAY_RE.test(item.name || '')) return false;
      else if (state.category !== 'savings' && state.category !== 'debt' && item.category !== state.category) return false;
    }
    if (lookup && !`${item.name} ${catName(item.category)}`.toLowerCase().includes(lookup)) return false;
    return true;
  }).sort((first, second) => second.date.localeCompare(first.date));
}

export function transactionList(state, format) {
  const list = filteredTransactions(state);
  const selectedSet = state.selectedIds instanceof Set ? state.selectedIds : new Set();
  const visible = list.slice(0, state.listLimit);
  const allMatchingSelected = list.length > 0 && list.every(item => selectedSet.has(item.id));
  return list.length
    ? `<div class="list-toolbar"><p class="result-count">${list.length} ${list.length === 1 ? 'transaction' : 'transactions'}</p>${button(allMatchingSelected ? 'Deselect all' : 'Select all', 'select-all', '', 'text-button')}</div>${bulkActionBar(selectedSet.size, Boolean(state.confirmingBulkDelete))}<div class="entries">${visible.map(item => transactionRow(item, format, { selectable: true, selected: selectedSet.has(item.id) })).join('')}</div>${list.length > state.listLimit ? `<div class="load-more">${button('Show more', 'more', 'down')}</div>` : ''}`
    : empty('search', state.workspace.transactions.length ? 'No matches in this period' : 'No transactions yet', state.workspace.transactions.length ? 'Try another month/year or clear your filters.' : 'Import a statement or add a transaction to get started.', state.workspace.transactions.length ? button('Clear filters', 'reset-filter') : button('New transaction', 'transaction', 'plus', 'primary'));
}

function transactions(state, summary, format) {
  return `${stats(summary, format, state)}<section class="card table-card">${cardHeader(`Transaction history · ${summary.periodLabel}`, 'Select entries to bulk-delete or click a row to edit.')}
    <div class="table-filters"><label class="search">${icon('search', 18)}${input('search', state.search, 'placeholder="Search transactions or account…" aria-label="Search transactions"')}</label><select id="category-filter" aria-label="Filter by category"><option value="">All categories</option>${categoryOptions(Object.keys(categories), state.category)}</select>
    <div class="segmented" aria-label="Transaction type">${['all', 'income', 'expenses'].map(type => button(type === 'all' ? 'All' : type[0].toUpperCase() + type.slice(1), 'filter', '', '', `data-filter="${type}" aria-pressed="${state.filter === type}"`)).join('')}</div></div>
    <div id="transaction-list">${transactionList(state, format)}</div></section>`;
}

function billsCalendar(state, summary, format) {
  const offset = state.calendarOffset;
  const anchor = asDate(summary.today);
  const first = new Date(anchor.getFullYear(), anchor.getMonth() + offset, 1, 12);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const month = dayDate(first).slice(0, 7);
  const schedule = state.workspace.bills.map(bill => ({ ...bill, date: `${month}-${String(Math.min(bill.day, length)).padStart(2, '0')}` }));
  const dates = Array.from({ length }, (_, index) => {
    const date = dayDate(moveDate(first, index));
    const due = schedule.filter(bill => bill.date === date).length;
    return `<button type="button" class="calendar-day ${date === summary.today ? 'today' : ''}" data-action="calendar-day" data-date="${date}" aria-label="${dateLabel(date)}${due ? `, ${due} ${due === 1 ? 'bill' : 'bills'}` : ''}" aria-pressed="${date === state.calendarDate}"><span>${index + 1}</span>${due ? '<i></i>' : ''}</button>`;
  }).join('');
  const selected = state.calendarDate?.startsWith(month) ? state.calendarDate : '';
  const items = selected ? schedule.filter(bill => bill.date === selected) : schedule.filter(bill => offset !== 0 || bill.date >= summary.today).sort((first, second) => first.date.localeCompare(second.date));
  const monthName = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const arrows = `<div class="calendar-arrows">${iconButton('Previous month', 'calendar-month', 'chevron', 'data-step="-1"')}${iconButton('Next month', 'calendar-month', 'chevron', 'data-step="1"')}</div>`;
  return `<section class="card feature-card">${cardHeader('Bill calendar', monthName, arrows)}<div class="calendar-grid">${['S','M','T','W','T','F','S'].map(day => `<span>${day}</span>`).join('')}${'<span></span>'.repeat(first.getDay())}${dates}</div>
    <p class="result-count">${selected ? dateLabel(selected) : offset === 0 ? 'Upcoming this month' : 'Scheduled this month'}</p>${items.length ? `<div class="entries">${items.map(bill => billRow(bill, format, true)).join('')}</div>` : '<p class="fine-print">No scheduled bills here.</p>'}</section>`;
}

function budgets(state, summary, format) {
  const multiplier = summary.periodMode === 'year' ? 12 : 1;
  const planned = total(state.workspace.budgets) * multiplier;
  const tracked = sumMoney(state.workspace.budgets.map(item => summary.expenseByCategory[item.id] || 0));
  return `<div class="secondary-grid"><section class="card feature-card">${cardHeader(summary.periodMode === 'year' ? 'Yearly budgets' : 'Monthly budgets', `Your category limits for ${summary.periodLabel}.`)}
    ${state.workspace.budgets.length ? state.workspace.budgets.map(item => {
      const limit = item.amount * multiplier;
      const used = summary.expenseByCategory[item.id] || 0;
      const progress = percent(used, limit);
      return `<div class="budget-item"><div class="list-row">${catIcon(item.id)}<div><strong>${catName(item.id)}</strong><small>${format(used)} of ${format(limit)}</small></div>${tag(`${progress}% used`, progress >= 100 ? 'rose' : 'sage')}${iconButton('Edit budget', 'budget', 'dots', `data-id="${item.id}"`)}</div>${gauge(progress, progress >= 100 ? 'rose' : 'sage')}</div>`;
    }).join('') : empty('pie', 'No spending limits yet', 'Start with a category you’d like to keep an eye on.', button('New budget', 'budget', 'plus', 'primary'))}</section>
    <div class="detail-stack"><section class="card feature-card budget-summary">${cardHeader('Budget at a glance', `Across your budgeted categories (${summary.periodLabel}).`)}<div class="summary-amount">${format(Math.abs(planned - tracked))}</div><p>${planned - tracked < 0 ? 'over your total budget' : 'left in your total budget'}</p>${gauge(percent(tracked, planned), tracked > planned ? 'rose' : 'sage')}<div class="summary-line"><span>Budgeted</span><strong>${format(planned)}</strong></div><div class="summary-line"><span>Spent</span><strong>${format(tracked)}</strong></div>${button('Download report', 'report', 'download', 'wide')}</section>${billsCalendar(state, summary, format)}</div></div>`;
}

function goals(state, summary, format) {
  const projection = forecastDebt(state.workspace.debts, Math.max(0, Number(state.extra) || 0), state.strategy);
  return `<div class="secondary-grid"><section class="card feature-card">${cardHeader('Savings goals', `${format(summary.goalBalance)} set aside across your goals & savings transfers.`)}
    ${state.workspace.goals.length ? state.workspace.goals.map(item => goalCard(item, format)).join('') : empty('target', 'Give your savings a purpose', 'Add a goal and update what you’ve set aside as you go.', button('New goal', 'goal', 'plus', 'primary'))}</section>
    <section class="card feature-card">${cardHeader('Debt planner', 'Credit cards and loans tracked automatically from your statements.', iconButton('Add debt', 'debt', 'plus'))}
    ${state.workspace.debts.length ? `${state.workspace.debts.map(item => `<div class="list-row debt-row">${badge('wallet', 'sand')}<div><strong>${esc(item.name)}</strong><small>${item.apr}% APR · ${format(item.minimum)} minimum</small></div><strong>${format(item.balance)}</strong>${iconButton('Edit debt', 'debt', 'dots', `data-id="${esc(item.id)}"`)}</div>`).join('')}
      <div class="debt-form"><label class="field">Extra monthly payment${input('extra', state.extra, 'type="number" min="0" max="1000000" step="0.01"')}</label><label class="field">Strategy<select id="debt-strategy"><option value="avalanche" ${state.strategy === 'avalanche' ? 'selected' : ''}>Highest APR first</option><option value="snowball" ${state.strategy === 'snowball' ? 'selected' : ''}>Smallest balance first</option></select></label></div>
      <div class="forecast"><strong>${projection ? `${projection.months} ${projection.months === 1 ? 'month' : 'months'}` : 'Over 50 years'}</strong><span>${projection ? `${format(projection.interest)} estimated interest` : 'Try a higher monthly payment.'}</span></div><p class="fine-print">Estimate only. Assumes fixed rates, no new charges, and monthly payments.</p>` : empty('wallet', 'No debts to track', 'Add a balance and compare repayment strategies.', button('Add debt', 'debt', 'plus'))}</section></div>`;
}

export function billRow(bill, format, scheduled = false) {
  return `<button type="button" class="entry-row bill-row" data-action="bill" data-id="${esc(bill.id)}">${catIcon(bill.category)}<span class="entry-name"><strong>${esc(bill.name)}</strong><small>${bill.date ? `${scheduled ? 'Scheduled' : 'Next due'} ${dateLabel(bill.date)}` : `Day ${bill.day} each month`}</small></span><strong>${format(bill.amount)}</strong>${icon('chevron', 15)}</button>`;
}

function automations(state, summary, format) {
  const suggestions = guessBills(state.workspace);
  return `<div class="secondary-grid"><section class="card feature-card">${cardHeader('Category rules', 'The first enabled match categorizes new or imported entries.')}
    ${state.workspace.rules.length ? state.workspace.rules.map(rule => `<div class="list-row rule-row">${badge('bolt', 'sage')}<div><strong>“${esc(rule.name)}”</strong><small>Merchant includes · ${catName(rule.category)}</small></div><button type="button" class="toggle ${rule.enabled ? 'on' : ''}" role="switch" aria-checked="${rule.enabled}" aria-label="Enable rule for ${esc(rule.name)}" data-action="toggle-rule" data-id="${esc(rule.id)}"><span></span></button>${iconButton('Edit rule', 'rule', 'dots', `data-id="${esc(rule.id)}"`)}</div>`).join('') : empty('bolt', 'Put categories on autopilot', 'Add a keyword to file matching transactions automatically.', button('New rule', 'rule', 'plus', 'primary'))}
    <p class="fine-print">Rules don’t change historical entries. They never access a bank account or move money.</p></section>
    <section class="card feature-card">${cardHeader('Recurring bills', 'Upcoming bills are included in your daily allowance.', iconButton('Add recurring bill', 'bill', 'plus'))}
    ${summary.due.length ? `<div class="entries">${summary.due.map(item => billRow(item, format)).join('')}</div>` : empty('calendar', 'No upcoming bills', 'Add monthly bills so they’re factored into your plan.', button('Add bill', 'bill', 'plus'))}
    ${suggestions.length ? `<div class="suggestions"><h3>${icon('sparkle', 17)} Possible recurring charges</h3><p>Similar amounts from the same merchant, about a month apart.</p>${suggestions.map(item => `<div class="list-row"><div><strong>${esc(item.name)}</strong><small>${format(item.amount)} · Day ${item.day}</small></div>${button('Review', 'suggest-bill', '', '', `data-id="${esc(item.id)}"`)}</div>`).join('')}</div>` : ''}</section></div>`;
}

export function challengeItems(state) {
  const today = dayDate();
  const totalDebt = sumMoney((state.workspace.debts || []).map(item => Math.max(0, Number(item.balance) || 0)));
  const hasCardPayment = (state.workspace.transactions || []).some(item => item.isCardPayment || CARD_PAY_RE.test(item.name || ''));
  return [
    { id: 'setup', type: 'setup', icon: 'switch', title: 'Log your first transaction', body: 'The first small step toward a clearer picture.', done: state.workspace.transactions.length > 0, points: 30 },
    { id: 'debt-tracked', type: 'budget', icon: 'wallet', title: 'Track your card balances', body: 'Add or import a credit card statement into your debt tracker.', done: (state.workspace.debts || []).length > 0, points: 35 },
    { id: 'card-payment', type: 'goal', icon: 'check', title: 'Record a credit card payment', body: 'Log or import a payment toward one of your cards.', done: hasCardPayment, points: 45 },
    { id: 'debt-free-milestone', type: 'goal', icon: 'star', title: 'Zero out a tracked balance', body: 'Bring total tracked debt down to $0.', done: (state.workspace.debts || []).length > 0 && totalDebt === 0, points: 100 },
    { id: `checkin-${today}`, type: 'checkin', icon: 'calendar', title: 'Daily money check-in', body: 'Log or import an entry dated today.', done: state.workspace.transactions.some(item => item.date === today), points: 15 },
  ];
}

function challenges(state) {
  const lookup = { setup: 30, budget: 35, goal: 45, checkin: 15 };
  const points = state.workspace.claims.reduce((sum, claim) => sum + (lookup[claim.type] || 0), 0);
  return `<div class="secondary-grid"><section class="card feature-card">${cardHeader('Your challenges', 'Claim points as you build your money habits.')}${challengeItems(state).map(item => {
    const claimed = state.workspace.claims.some(claim => claim.id === item.id);
    return `<div class="list-row challenge-row">${badge(item.icon, 'sage')}<div><strong>${item.title}</strong><small>${item.body}</small></div>${claimed ? tag('Claimed', 'sage') : button(`+${item.points} XP`, 'claim', item.done ? 'star' : 'lock', item.done ? 'primary' : '', `data-id="${item.id}" ${item.done ? '' : 'disabled'}`)}</div>`;
  }).join('')}</section><section class="card feature-card challenge-score">${cardHeader('Your progress', 'Keep showing up for yourself.')}<div class="score-icon">${icon('star', 32)}</div><div class="summary-amount">${points} XP</div><p>Level ${Math.floor(points / 100) + 1}</p>${gauge(points % 100)}<p class="fine-print">${100 - points % 100} XP to the next level.</p></section></div>`;
}

export function renderPage(state) {
  const summary = buildPeriodSummary(state);
  const format = moneyFormatter(state.workspace.currency, state.hidden);
  return { overview, transactions, budgets, goals, automations, challenges }[state.page](state, summary, format);
}

export const unusedBudgetCategories = (workspace, current) => spendCategories.filter(category => category === current || !workspace.budgets.some(item => item.id === category));
