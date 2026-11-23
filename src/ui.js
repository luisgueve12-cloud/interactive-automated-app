import { categories, dateLabel, percent } from './model.js';

const icons = {
  vault: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5zM4 7.5 12 12l8-4.5M12 12v9m-4-11.2 8-4.5"/>',
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
  switch: '<path d="M4 7h15l-4-4m5 14H5l4 4M19 7l-4 4M5 17l4-4"/>',
  pie: '<path d="M11 3a9 9 0 1 0 10 10H11zM14 3v7h7a8 8 0 0 0-7-7Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  star: '<path d="m12 3 2.9 5.9 6.5 1-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.9l6.5-1z"/>',
  settings: '<path d="m9 3-.7 2.2-2 .9L4 5.6l-2 3.5 1.6 1.8v2.2L2 14.9l2 3.5 2.3-.5 2 .9L9 21h6l.7-2.2 2-.9 2.3.5 2-3.5-1.6-1.8v-2.2L22 9.1l-2-3.5-2.3.5-2-.9L15 3z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>',
  download: '<path d="M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>', 'up-right': '<path d="M6 18 18 6M7 6h11v11"/>', 'down-right': '<path d="m6 6 12 12M7 18h11V7"/>',
  wallet: '<path d="M20 8V5a1 1 0 0 0-1-1H6a3 3 0 0 0 0 6h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m19 6h-5a1.5 1.5 0 0 0 0 3h5"/>',
  safe: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="12" r="4"/><path d="M12 10v4m-2-2h4"/>', trend: '<path d="m3 17 6-6 4 4 7-8m-6 0h6v6"/>',
  sparkle: '<path d="M12 3c.8 4.9 3.1 7.2 8 8-4.9.8-7.2 3.1-8 8-.8-4.9-3.1-7.2-8-8 4.9-.8 7.2-3.1 8-8Zm7 14v5m-2.5-2.5h5M4 2v5M1.5 4.5h5"/>',
  coffee: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 2h2a2 2 0 0 1 0 4h-2M2 21h19M8 3v2m5-2v2"/>',
  basket: '<path d="M3 10h18l-2 9H5zm4 0 4-6m6 6-4-6M9 13v3m6-3v3"/>',
  home: '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>', car: '<path d="m5 11 2-6h10l2 6m-16 0h18v7H3zM5 18v2m14-2v2M7 14h1m8 0h1"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12a20 20 0 0 0 18 0m-9 0v3"/>',
  bag: '<path d="M5 8h14l2 13H3zM9 9V6a3 3 0 0 1 6 0v3"/>', heart: '<path d="M12 20 4 12a4.5 4.5 0 1 1 8-4 4.5 4.5 0 1 1 8 4z"/>', play: '<path d="M8 5v14l12-7z"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 6-2 7-2 9h16c0-2-2-3-2-9m-8 12a2 2 0 0 0 4 0"/>',
  leaf: '<path d="M20 4c-9 0-15 3-15 9a5 5 0 0 0 5 5c6 0 9-6 10-14ZM4 21 15 10"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  'eye-off': '<path d="m3 3 18 18M10 6a11 11 0 0 1 2 0c6 0 10 6 10 6a16 16 0 0 1-3 3M6 7a16 16 0 0 0-4 5s4 6 10 6a11 11 0 0 0 4-1"/>',
  check: '<path d="m4 12 5 5L20 6"/>', file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6"/>', lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm-3-10 2 2 4-4"/>', circle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>',
};

export const icon = (name, size = 20) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.dots}</svg>`;
export const esc = value => String(value ?? '').replace(/[&<>"']/g, token => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[token]));
export const titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);
export const moneyFormatter = (currency, hidden) => (amount, digits = 2) => hidden ? '••••••' : new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
export const badge = (name, color = 'sage', size = 18) => `<span class="icon-tile ${color}">${icon(name, size)}</span>`;
export const catName = key => categories[key]?.[0] ?? 'Other';
export const catIcon = key => badge(categories[key]?.[1], categories[key]?.[2]);
export const button = (label, action, glyph = '', variant = '', attrs = '') => `<button type="button" class="button ${variant}" data-action="${action}" ${attrs}>${glyph ? icon(glyph, 17) : ''}<span>${label}</span></button>`;
export const iconButton = (label, action, glyph, attrs = '') => `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(glyph, 19)}</button>`;
export const gauge = (value, color = '') => `<div class="progress ${color}" role="progressbar" aria-label="Progress" aria-valuenow="${Math.min(100, value)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.min(100, value)}%"></span></div>`;
export const tag = (text, color = '') => `<span class="tag ${color}">${text}</span>`;
export const field = (label, input, hint = '') => `<label class="field">${label}${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
export const input = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
export const options = (items, current) => items.map(([key, label]) => `<option value="${esc(key)}" ${key === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
export const categoryOptions = (keys, current) => options(keys.map(key => [key, catName(key)]), current);
export const empty = (glyph, title, body, action = '') => `<div class="empty">${badge(glyph)}<h3>${title}</h3><p>${body}</p>${action}</div>`;
export const cardHeader = (title, subtitle = '', extra = '') => `<div class="card-head"><div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${extra}</div>`;
export const initials = user => (user?.name || user?.email || 'Vault Guest').trim().split(/[ @._-]+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('') || 'V';

export function transactionRow(item, format, { selectable = false, selected = false } = {}) {
  const sign = item.amount > 0 ? '+' : '−';
  const checkbox = selectable
    ? `<input type="checkbox" class="row-select" data-action="toggle-select" data-id="${esc(item.id)}" aria-label="Select ${esc(item.name)}" ${selected ? 'checked' : ''}>`
    : '';
  return `<div class="entry-row ${selected ? 'is-selected' : ''}" data-id="${esc(item.id)}">
    ${checkbox}
    <button type="button" class="entry-row-main" data-action="transaction" data-id="${esc(item.id)}">
      ${catIcon(item.category)}<span class="entry-name"><strong>${esc(item.name)}</strong><small>${catName(item.category)}</small></span>
      <span class="entry-date">${dateLabel(item.date)}</span><strong class="entry-amount ${item.amount > 0 ? 'positive' : ''}">${sign}${format(Math.abs(item.amount))}</strong>
    </button>
  </div>`;
}

export function bulkActionBar(selectedCount, confirmingDelete = false) {
  if (!selectedCount) return '';
  return `<div class="bulk-bar" role="region" aria-label="Bulk actions">
    <span><strong>${selectedCount}</strong> selected</span>
    <div class="bulk-actions">
      ${button('Clear', 'clear-selection', 'close', 'ghost')}
      ${confirmingDelete
        ? button(`Confirm delete (${selectedCount})`, 'confirm-bulk-delete', 'check', 'danger')
        : button('Delete selected', 'request-bulk-delete', 'close', 'danger')}
    </div>
  </div>`;
}

export function merchantRankingsCard(rankings = [], format) {
  if (!rankings.length) {
    return empty('trend', 'No merchant spending yet', 'Import a statement or add expenses to rank top merchants.');
  }
  return `<div class="ranking-list">${rankings.map(item => `
    <div class="list-row ranking-row">
      <span class="rank-badge">#${item.rank}</span>
      ${catIcon(item.category)}
      <div class="ranking-meta">
        <strong>${esc(item.name)}</strong>
        <small>${catName(item.category)} · ${item.count} ${item.count === 1 ? 'visit' : 'visits'} · ${item.share}%</small>
      </div>
      <strong>${format(item.total)}</strong>
    </div>
  `).join('')}</div>`;
}

export function spendingAlertsCard(alerts = []) {
  if (!alerts.length) {
    return `<div class="alert-item healthy">${badge('shield', 'sage')}<div><strong>Spending looks on track</strong><small>No budget overages or unusual merchant spikes detected.</small></div></div>`;
  }
  return `<div class="alert-list">${alerts.map(alert => {
    const tone = alert.level === 'high' ? 'rose' : 'sand';
    return `<div class="alert-item ${tone}">
      ${badge('bell', tone)}
      <div><strong>${esc(alert.title)}</strong><small>${esc(alert.message)}</small></div>
    </div>`;
  }).join('')}</div>`;
}

export function goalCard(item, format) {
  const progress = percent(item.saved, item.target);
  const tone = item.id === 'travel' || /travel|trip|vacation/i.test(item.name) ? 'sand' : 'sage';
  return `<div class="goal-item"><div class="list-row">${badge(tone === 'sand' ? 'up-right' : 'target', tone)}<div><strong>${esc(item.name)}</strong>${item.date ? `<small>Target: ${dateLabel(item.date, { month: 'short', day: 'numeric', year: 'numeric' })}</small>` : ''}</div>${iconButton('Edit goal', 'goal', 'dots', `data-id="${esc(item.id)}"`)}</div>
    <div class="progress-meta"><span><strong>${format(item.saved, 0)}</strong> of ${format(item.target, 0)}</span><strong>${progress}%</strong></div>${gauge(progress, tone)}</div>`;
}
