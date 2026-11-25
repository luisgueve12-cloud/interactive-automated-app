import { asDate, categories, dayDate, dateLabel, forecastDebt, guessBills, merchantRankings, moveDate, percent, spendCategories, spendingAlerts, summarize, total } from './model.js';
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

const isSavingsTransfer = item =>
  item.category === 'savings' ||
  /online\s*transfer\s*to\s*sav|transfer\s*to\s*sav|to\s*savings|auto\s*save|autosave|savings\s*transfer/i.test(item.name || '');

const isNonExpenseTransfer = item =>
  item.category === 'transfer' ||
  item.category === 'transfer_out' ||
  item.category === 'debt' ||
  isSavingsTransfer(item) ||
  /payment\s*thank\s*
