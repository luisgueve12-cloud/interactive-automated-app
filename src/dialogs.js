import { categories, currencies, dayDate, incomeCategories, normalizeCategory, spendCategories } from './model.js';
import { badge, button, catName, categoryOptions, esc, field, icon, iconButton, input, options, tag } from './ui.js';
import { unusedBudgetCategories } from './views.js';

export function showDialog(title, description, content, { wide = false, focusTitle = false } = {}) {
  const dialog = document.querySelector('#dialog');
  dialog.className = wide ? 'dialog-wide' : '';
  dialog.innerHTML = `<div class="dialog-head"><div><p class="dialog-eyebrow">${icon('vault', 13)} Vault Money</p><h2 id="dialog-title" tabindex="-1">${title}</h2>${description ? `<p>${description}</p>` : ''}</div>${iconButton('Close dialog', 'close', 'close')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  (dialog.querySelector(focusTitle ? '#dialog-title' : 'input:not([type=hidden], [type=file]), select') || dialog.querySelector('.dialog-head button'))?.focus({ preventScroll: true });
  return dialog;
}

const fieldError = '<p class="form-error" role="alert" hidden></p>';
const formActions = (label, remove, formType, itemId) => `<div class="dialog-actions">${remove ? button('Delete', 'delete', '', 'danger', `data-type="${formType}" data-id="${esc(itemId)}"`) : ''}<span class="spacer"></span>${button('Cancel', 'close')}<button class="button primary" type="submit">${icon('check', 17)}<span>${label}</span></button></div>`;
const number = (name, value, minimum = 0) => input(name, value, `type="number" min="${minimum}" max="10000000000" step="0.01" required inputmode="decimal"`);
const text = (name, value, placeholder = '') => input(name, value, `type="text" maxlength="100" placeholder="${placeholder}" required`);
const select = (name, keys, current) => `<select name="${name}" required>${categoryOptions(keys, current)}</select>`;

export function entityDialog(type, workspace, item, defaults = {}) {
  const current = item || defaults;
  let body = '';
  const descriptors = {
    transaction: ['transaction', 'Record money coming in or going out.'],
    budget: ['budget', 'Set a spending limit that repeats each month.'],
    goal: ['savings goal', 'Track an amount you’ve set aside. Vault doesn’t transfer money.'],
    bill: ['recurring bill', 'Reserve room for a bill each month. Vault doesn’t make payments.'],
    rule: ['category rule', 'Automatically categorize matching new entries.'],
    debt: ['debt', 'Add a balance for the repayment planner.'],
  };
  if (type === 'transaction') {
    const direction = current.amount > 0 ? 'income' : 'expenses';
    body = `<div class="direction segmented" aria-label="Transaction direction">${button('Expense', 'direction', 'up-right', '', `data-direction="expenses" aria-pressed="${direction === 'expenses'}"`)}${button('Income', 'direction', 'down-right', '', `data-direction="income" aria-pressed="${direction === 'income'}"`)}</div><input type="hidden" name="direction" value="${direction}">
      ${field('Merchant or payer', text('name', current.name, 'e.g. Saturday Market'))}<div class="form-grid">${field('Amount', number('amount', current.amount == null ? '' : Math.abs(current.amount), 0.01))}${field('Date', input('date', current.date || dayDate(), 'type="date" required'))}</div>
      ${field('Category', `<select name="category"><option value="auto">Suggest automatically</option>${categoryOptions(direction === 'income' ? incomeCategories : spendCategories, current.category || 'auto')}</select>`)}`;
  } else if (type === 'budget') {
    const categories = unusedBudgetCategories(workspace, current.id);
    if (!categories.length) return showDialog('All categories budgeted', 'Edit an existing budget to change its limit.', `<div class="dialog-actions"><span class="spacer"></span>${button('Done', 'close', 'check', 'primary')}</div>`);
    body = field('Category', select('category', categories, current.id)) + field('Monthly limit', number('amount', current.amount, 0.01));
  } else if (type === 'goal') {
    body = `${field('Goal name', text('name', current.name, 'e.g. Summer trip'))}<div class="form-grid">${field('Target amount', number('target', current.target, 0.01))}${field('Already saved', number('saved', current.saved ?? 0))}</div>${field('Target date (optional)', input('date', current.date, 'type="date"'))}`;
  } else if (type === 'bill') {
    body = `${field('Bill name', text('name', current.name, 'e.g. Internet'))}<div class="form-grid">${field('Amount', number('amount', current.amount, 0.01))}${field('Day of the month', input('day', current.day ?? 1, 'type="number" min="1" max="31" step="1" required'), 'Short months use the last day.')}</div>${field('Category', select('category', spendCategories, current.category || 'bills'))}`;
  } else if (type === 'rule') {
    body = `${field('Merchant contains', text('name', current.name, 'e.g. coffee'), 'Matches are not case-sensitive.')}${field('Set category to', select('category', Object.keys(categories), current.category || 'food'))}<label class="check-field"><input type="checkbox" name="enabled" ${current.enabled !== false ? 'checked' : ''}> Apply this rule to matching transactions</label>`;
  } else if (type === 'debt') {
    body = `${field('Debt name', text('name', current.name, 'e.g. Student loan'))}${field('Current balance', number('balance', current.balance))}<div class="form-grid">${field('APR (%)', input('apr', current.apr ?? 0, 'type="number" min="0" max="100" step="0.01" required'))}${field('Monthly minimum', number('minimum', current.minimum, 0.01))}</div>`;
  }
  const [noun, description] = descriptors[type];
  return showDialog(item ? `Edit ${noun}` : `New ${noun}`, description, `<form data-form="entity" data-type="${type}" data-id="${esc(item?.id || '')}">${body}${fieldError}${formActions(item ? 'Save changes' : `Add ${noun}`, item, type, item?.id)}</form>`);
}

export function settingsDialog(state) {
  return showDialog('Workspace settings', state.user ? `Signed in as ${esc(state.user.email || state.user.name || 'a Vault member')}.` : 'You’re exploring with sample data. Changes reset when you refresh.', `<form data-form="settings">
    <div class="form-grid">${field('Display currency', `<select name="currency">${options(currencies.map(currency => [currency, currency]), state.workspace.currency)}</select>`, 'Changes the label, not the values.')}${field('Opening balance', number('opening', state.workspace.opening, -1e10), 'Balance before your first tracked entry.')}</div>${fieldError}${formActions('Save settings')}
    </form><div class="settings-actions"><p class="dialog-eyebrow">YOUR WORKSPACE</p>
      ${state.user ? button('Download backup', 'backup', 'download') + button('Restore backup', 'restore', 'upload') + button('Start from zero', 'start-over', 'close', 'danger') + button('Sign out', 'logout', 'right') : button('Sign in to save', 'account', 'lock', 'primary') + button('Reset demo', 'reset-demo', 'right') + button('Start from zero', 'start-over', 'close', 'danger')}
    </div>`);
}

export function accountDialog(mode = 'login', message = '') {
  const create = mode === 'signup';
  const request = mode === 'request';
  const reset = mode === 'reset' || mode === 'invite';
  const heading = create ? 'Create your workspace' : request ? 'Reset your password' : reset ? 'Choose a new password' : 'Sign in to Vault';
  const description = create ? 'Start with a clean workspace, separate from the demo.' : request ? 'We’ll email you a link to reset your password.' : reset ? 'Use at least eight characters.' : 'Sign in to save your transactions and plans privately.';
  return showDialog(heading, description, `<form data-form="account" data-mode="${mode}">
    ${message ? `<p class="form-message" role="status">${esc(message)}</p>` : ''}
    ${create ? field('Name', input('name', '', 'autocomplete="name" maxlength="100" required')) : ''}
    ${reset ? '' : field('Email', input('email', '', 'type="email" autocomplete="email" maxlength="254" required'))}
    ${request ? '' : field('Password', input('password', '', `type="password" autocomplete="${create || reset ? 'new-password' : 'current-password'}" ${create || reset ? 'minlength="8"' : ''} maxlength="200" required`))}
    ${fieldError}<div class="dialog-actions"><span class="spacer"></span><button class="button primary" type="submit">${icon('lock', 16)}<span>${create ? 'Create account' : request ? 'Send reset link' : reset ? 'Save password' : 'Sign in'}</span></button></div>
    </form><div class="account-links">${!create && !request && !reset ? button('Create an account', 'signup', '', 'text-button') + button('Forgot password?', 'recover', '', 'text-button') : button('Back to sign in', 'account', '', 'text-button')}</div>`);
}

export function importDialog() {
  return showDialog('Import transactions', 'Choose a statement or receipt. You’ll review every entry before it’s added.', `<div class="import-zone" id="import-zone">${badge('upload', 'sage', 23)}<label for="import-files">Choose statement or receipt files</label><input type="file" id="import-files" accept=".csv,text/csv,.pdf,application/pdf,.jpg,.jpeg,image/jpeg,.png,image/png,.webp,image/webp,.heic,.heif,image/heic,image/heif" multiple aria-describedby="import-formats"><span id="import-formats">CSV, PDF, JPEG, PNG, WebP or compatible HEIC photos · up to 15 MB each. You can also drop files here.</span></div>
    ${field('Numeric date format', '<select id="date-format"><option value="mdy">Month / day / year</option><option value="dmy">Day / month / year</option></select>')}
    <div class="import-hints"><p>${icon('shield', 15)} Files are sent to an AI service (Google Gemini) to be read and are not stored by Vault. Only approved transactions are saved in a private workspace.</p><p>For the most accurate results, use CSV with date, description, and signed amount (or separate debit and credit columns).</p>${button('Download sample CSV', 'sample', 'download', 'text-button')}</div>`, { focusTitle: true });
}

export const reviewTally = (checked, all) => `${checked} of ${all} selected`;

export function reviewDialog(entries, notices) {
  const feedback = notices.length ? `<div class="import-notices" role="status">${notices.map(notice => `<p>${esc(notice)}</p>`).join('')}</div>` : '';
  if (!entries.length) return showDialog('No entries found', 'Vault couldn’t detect any transactions to review.', `${feedback}<div class="dialog-actions"><span class="spacer"></span>${button('Try another file', 'import', 'upload', 'primary')}</div>`);
  const duplicates = entries.filter(entry => entry.duplicate).length;
  return showDialog('Review your import', 'Check the dates, amounts, signs, and categories. Income is positive; expenses are negative.', `<form data-form="review">${feedback}
    <div class="review-head"><span id="review-selected" aria-live="polite">${reviewTally(entries.length - duplicates, entries.length)}</span>${duplicates ? tag(`${duplicates} possible ${duplicates === 1 ? 'duplicate' : 'duplicates'}`, 'sand') : ''}</div>
    <div class="review-list">${entries.map(entry => `<div class="review-entry" data-id="${esc(entry.id)}">
      <label class="review-check"><input class="review-include" type="checkbox" ${entry.duplicate ? '' : 'checked'} aria-label="Include ${esc(entry.name)}">${entry.duplicate ? '<span>Possible duplicate</span>' : ''}</label>
      <fieldset class="review-input-group" ${entry.duplicate ? 'disabled' : ''} aria-label="Entry details">${field('Description', input('name', entry.name, 'maxlength="100" required'))}${field('Amount', number('amount', entry.amount, -1e10))}${field('Date', input('date', entry.date, 'type="date" required'))}${field('Category', select('category', entry.amount > 0 ? incomeCategories : spendCategories, normalizeCategory(entry.category, entry.amount)))}</fieldset></div>`).join('')}</div>
    ${fieldError}${formActions('Add selected transactions')}</form>`, { wide: true, focusTitle: true });
}

export function changeReviewDirection(event) {
  const row = event.target.closest('.review-entry');
  if (!row || event.target.name !== 'amount') return;
  const select = row.querySelector('[name="category"]');
  const amount = Number(event.target.value);
  const list = amount > 0 ? incomeCategories : spendCategories;
  const current = normalizeCategory(select.value, amount);
  if (!list.includes(select.value)) select.innerHTML = categoryOptions(list, current);
}

export function directionChange(direction) {
  const form = document.querySelector('[data-form="entity"]');
  if (!form) return;
  form.elements.direction.value = direction;
  for (const item of form.querySelectorAll('[data-direction]')) item.setAttribute('aria-pressed', item.dataset.direction === direction);
  const select = form.elements.category;
  const current = select.value;
  select.innerHTML = '<option value="auto">Suggest automatically</option>' + categoryOptions(direction === 'income' ? incomeCategories : spendCategories, current);
}

export const deleteLabel = (type, item) => type === 'budget' ? `${catName(item.id)} budget` : item.name;
