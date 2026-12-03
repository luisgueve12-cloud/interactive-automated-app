import {
  authHeaders,
  getCurrentUser,
  loadWorkspace,
  refreshSession,
  saveWorkspace,
  WorkspaceConflictError,
  signInWithEmail,
  signOutUser,
  signUpWithEmail,
  supabase,
} from './cloudSync.js';
import { categorize, dayDate, demoWorkspace, emptyWorkspace, guessBills, id, merchantRankings, normalizeCategory, round, spendCategories, spendingAlerts, summarize, validateWorkspace } from './model.js';
import { badge, button, catName, empty, esc, icon, moneyFormatter } from './ui.js';
import { billRow, challengeItems, filteredTransactions, pages, shell, transactionList } from './views.js';
import { accountDialog, changeReviewDirection, deleteLabel, directionChange, entityDialog, importDialog, reviewDialog, reviewTally, settingsDialog, showDialog } from './dialogs.js';
import './styles.css';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const collections = { transaction: 'transactions', budget: 'budgets', goal: 'goals', bill: 'bills', rule: 'rules', debt: 'debts' };
const getPage = () => pages.some(([key]) => `#${key}` === location.hash) ? location.hash.slice(1) : 'overview';
const state = {
  page: getPage(),
  lang: localStorage.getItem('vault_lang') || '',
  workspace: demoWorkspace(),
  user: null,
  revision: 0,
  range: '1M',
  periodMode: 'month',
  periodValue: '',
  search: '',
  filter: 'all',
  category: '',
  calendarOffset: 0,
  calendarDate: '',
  listLimit: 50,
  hidden: false,
  menu: false,
  extra: 0,
  strategy: 'avalanche',
  loading: false,
  loadError: '',
  selectedIds: new Set(),
  confirmingBulkDelete: false,
};
let saving = false;
let toastTimer;
let importScan;
let pendingDebtUpdates = [];

export function workspaceInsights(currentState = state) {
  return {
    rankings: merchantRankings(currentState.workspace),
    alerts: spendingAlerts(currentState.workspace),
    selectedIds: currentState.selectedIds,
    confirmingBulkDelete: currentState.confirmingBulkDelete,
  };
}

function openLanguagePrompt() {
  showDialog(
    'Choose your language / Elige tu idioma',
    'Select how you want to view Vault. / Selecciona el idioma para usar Vault.',
    `<div class="dialog-actions" style="justify-content:center; gap:12px;">
      ${button('English', 'set-lang', '', 'primary', 'data-lang="en"')}
      ${button('Español', 'set-lang', '', 'primary', 'data-lang="es"')}
    </div>`,
    { focusTitle: true }
  );
}

function mountAiButton() {
  if (document.querySelector('#ai-fab')) return;
  const btn = document.createElement('button');
  btn.id = 'ai-fab';
  btn.type = 'button';
  btn.dataset.action = 'ai-open';
  btn.innerHTML = `${icon('sparkle', 16)}<span>Ask AI</span>`;
  btn.setAttribute('aria-label', 'Ask the AI assistant');
  document.body.append(btn);
}

function mountDemoBanner() {
  document.querySelector('#demo-banner')?.remove();
  if (state.user) return;
  const es = state.lang === 'es';
  const banner = document.createElement('div');
  banner.id = 'demo-banner';
  banner.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:12px;padding:10px 16px;background:#111;color:#fff;font-size:14px;flex-wrap:wrap;';
  banner.innerHTML = `
    <span>${es ? 'Estás en modo demo. Crea una cuenta gratis para guardar tus finanzas.' : 'You’re in Demo Mode. Create a free account to save your own finances.'}</span>
    <button type="button" data-action="signup" style="padding:6px 12px;border-radius:6px;border:none;background:#fff;color:#111;font-weight:600;cursor:pointer;">
      ${es ? 'Crear cuenta' : 'Sign up'}
    </button>
  `;
  document.body.prepend(banner);
}

function openAiDialog(replyText = '') {
  const es = state.lang === 'es';
  showDialog(
    es ? 'Asistente Vault AI' : 'Vault AI Assistant',
    es ? 'Háblame o escribe para registrar gastos o pedir consejos.' : 'Talk or type to log expenses, goals, or ask for financial advice.',
    `${replyText ? `<div class="summary-line" style="margin-bottom:12px;white-space:pre-wrap;">${esc(replyText)}</div>` : ''}
    <form data-form="ai">
      <label class="field">
        ${es ? '¿Qué necesitas?' : 'What do you need?'}
        <input id="ai-input" name="prompt" type="text" required placeholder="${es ? 'Ej: Gasté $15 en tacos / ¿Debería comprar esto de $70?' : 'Ex: Spent $15 on tacos / Should I buy this $70 item?'}" autocomplete="off">
      </label>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">
        ${button(es ? '🎙️ Hablar' : '🎙️ Talk', 'ai-mic')}
        <span class="spacer"></span>
        ${button(es ? 'Cerrar' : 'Close', 'close')}
        <button type="submit" class="button primary">${es ? 'Enviar' : 'Send'}</button>
      </div>
    </form>`,
    { focusTitle: false }
  );
}

async function submitAiPrompt(form) {
  const prompt = textVal(new FormData(form), 'prompt');
  if (!prompt) return;
  const summary = summarize(state.workspace);
  const snapshot = {
    currency: state.workspace.currency,
    balance: summary.balance,
    cashIn: summary.cashIn,
    cashOut: summary.cashOut,
    upcomingBills: summary.reserved,
    daysLeftInMonth: summary.remaining,
    debts: state.workspace.debts,
    goals: state.workspace.goals,
  };

  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ message: prompt, lang: state.lang || 'en', summary: snapshot }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'AI request failed.');

  const a = data.action;
  let saveNote = '';
  if (a?.type) {
    try {
      await save(next => applyAiAction(next, a), data.reply || 'Updated.');
    } catch (error) {
      saveNote = `

(I couldn’t save that: ${error.message})`;
    }
  }
  openAiDialog((data.reply || 'Done.') + saveNote);
}

// The model's output is untrusted: clamp every field into what validateWorkspace accepts.
function applyAiAction(next, a) {
  const name = String(a.name || '').trim().slice(0, 80);
  const money = value => Math.abs(round(Number(value) || 0));
  const spendOnly = category => spendCategories.includes(category) ? category : 'other';
  if (a.type === 'transaction') {
    const amount = round(Number(a.amount) || 0);
    if (!amount) throw new Error('The amount can’t be zero.');
    next.transactions.push({ id: id(), name: name || 'Transaction', date: dayDate(), amount, category: a.category ? normalizeCategory(a.category, amount) : categorize(name, amount, next.rules) });
  } else if (a.type === 'bill') {
    const amount = money(a.amount);
    if (!amount) throw new Error('A bill needs an amount.');
    next.bills.push({ id: id(), name: name || 'Bill', amount, day: Math.min(31, Math.max(1, Math.round(Number(a.day) || 1))), category: spendOnly(a.category) });
  } else if (a.type === 'goal') {
    next.goals.push({ id: id(), name: name || 'Goal', date: dayDate(), target: money(a.target) || 100, saved: money(a.saved) });
  } else if (a.type === 'debt') {
    next.debts.push({ id: id(), name: name || 'Debt', balance: money(a.balance), minimum: money(a.minimum) || 25, apr: Math.min(100, money(a.apr)) });
  }
}

function render() {
  app.innerHTML = shell(state);
  document.title = state.page === 'overview' ? 'Vault — Money in focus' : `${pages.find(([key]) => key === state.page)[1]} — Vault Money`;
  mountAiButton();
  mountDemoBanner();
}

let undoAction = null;
function notify(message, type = '', undo = null) {
  clearTimeout(toastTimer);
  undoAction = undo;
  toast.className = `toast visible ${type}`;
  toast.innerHTML = `${icon(type === 'error' ? 'circle' : 'check', 17)}<span>${esc(message)}</span>${undo ? '<button type="button" class="toast-undo" data-action="undo">Undo</button>' : ''}`;
  toastTimer = setTimeout(() => { toast.className = 'toast'; undoAction = null; }, undo ? 9000 : 4600);
}

function navigate(page, updateHistory = true) {
  if (!pages.some(([key]) => key === page)) return;
  if (updateHistory && location.hash !== `#${page}`) history.pushState(null, '', `#${page}`);
  state.page = page;
  state.menu = false;
  state.confirmingBulkDelete = false;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('#main')?.focus({ preventScroll: true });
}

function setFilter(reset = false) {
  if (reset) { state.search = ''; state.filter = 'all'; state.category = ''; }
  state.listLimit = 50;
  state.confirmingBulkDelete = false;
  const list = document.querySelector('#transaction-list');
  if (list && !reset) list.innerHTML = transactionList(state, moneyFormatter(state.workspace.currency, state.hidden));
  else render();
}

async function readCloudWorkspace(userId) {
  try {
    return await loadWorkspace(userId);
  } catch (error) {
    if (error instanceof WorkspaceConflictError) throw error;
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('jwt') || msg.includes('auth') || error?.status === 401) {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed) return await loadWorkspace(userId);
      throw new Error('Your sign-in is no longer valid. Sign out, then sign in again to open your workspace.');
    }
    throw new Error('Vault couldn’t reach your private workspace. Check your connection and try again.');
  }
}

async function writeCloudWorkspace(userId, nextWorkspace, nextRevision) {
  try {
    return await saveWorkspace(userId, nextWorkspace, nextRevision);
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('jwt') || msg.includes('auth') || error?.status === 401) {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed) return await saveWorkspace(userId, nextWorkspace, nextRevision);
      throw new Error('Your sign-in is no longer valid. Sign out, then sign in again to open your workspace.');
    }
    throw new Error('Vault couldn’t save your changes. Check your connection and try again.');
  }
}

async function load(user) {
  if (state.user?.id !== user.id) {
    if (dialog.open && dialog.querySelector('#import-files, #import-progress, [data-form="review"]')) {
      importScan?.abort();
      dialog.close();
    }
    state.selectedIds.clear();
    pendingDebtUpdates = [];
    Object.assign(state, { search: '', filter: 'all', category: '', extra: 0, strategy: 'avalanche', confirmingBulkDelete: false });
  }
  state.user = user;
  state.workspace = emptyWorkspace();
  state.revision = 0;
  state.loading = true;
  state.loadError = '';
  render();
  try {
    const record = await readCloudWorkspace(user.id);
    if (state.user?.id !== user.id) return false;
    if (!record) {
      const initial = emptyWorkspace();
      const created = await writeCloudWorkspace(user.id, initial, 1);
      if (state.user?.id !== user.id) return false;
      state.workspace = validateWorkspace(created?.data) ? created.data : initial;
      state.revision = Number.isInteger(created?.revision) ? created.revision : 1;
      return true;
    }
    const { data, revision } = record;
    if (!Number.isInteger(revision) || revision < 0 || !validateWorkspace(data)) {
      throw new Error('Vault couldn’t read this workspace.');
    }
    state.workspace = data;
    state.revision = revision;
    return true;
  } catch (error) {
    if (state.user?.id === user.id) state.loadError = error.message || 'Vault couldn’t open your private workspace.';
    return false;
  } finally {
    if (state.user?.id === user.id) { state.loading = false; render(); }
  }
}

async function save(updater, message, undo = null) {
  if (saving || state.loading || state.loadError) throw new Error('Please wait until Vault finishes opening or saving your workspace.');
  const next = structuredClone(state.workspace);
  updater(next);
  if (!validateWorkspace(next)) throw new Error('Check your dates and amounts, or try saving fewer entries.');
  saving = true;
  try {
    if (state.user) {
      const nextRevision = (Number(state.revision) || 0) + 1;
      const saved = await writeCloudWorkspace(state.user.id, next, nextRevision);
      state.revision = Number.isInteger(saved?.revision) ? saved.revision : nextRevision;
    }
    state.workspace = next;
    const validIds = new Set(next.transactions.map(tx => tx.id));
    for (const selectedId of [...state.selectedIds]) {
      if (!validIds.has(selectedId)) state.selectedIds.delete(selectedId);
    }
    state.confirmingBulkDelete = false;
    render();
    notify(message, '', undo);
  } finally { saving = false; }
}

const textVal = (data, name) => String(data.get(name) ?? '').trim();
const amountVal = (data, name) => round(Number(data.get(name)));

async function submitEntity(form) {
  const data = new FormData(form);
  const type = form.dataset.type;
  const key = form.dataset.id;
  const collection = collections[type];
  const name = textVal(data, 'name');
  const category = textVal(data, 'category');
  const date = textVal(data, 'date');
  const amount = amountVal(data, 'amount') * (type === 'transaction' && data.get('direction') === 'expenses' ? -1 : 1);
  const itemId = key || id();
  const drafts = {
    transaction: { id: itemId, name, date, amount, category: category === 'auto' ? categorize(name, amount, state.workspace.rules) : normalizeCategory(category, amount) },
    budget: { id: category, amount },
    goal: { id: itemId, name, date, target: amountVal(data, 'target'), saved: amountVal(data, 'saved') },
    bill: { id: itemId, name, amount, day: Number(data.get('day')), category },
    rule: { id: itemId, name, category, enabled: data.has('enabled') },
    debt: { id: itemId, name, balance: amountVal(data, 'balance'), minimum: amountVal(data, 'minimum'), apr: amountVal(data, 'apr') },
  };
  await save(next => {
    const index = next[collection].findIndex(item => item.id === key);
    if (index === -1) next[collection].push(drafts[type]);
    else next[collection][index] = drafts[type];
  }, key ? 'Changes saved.' : type === 'transaction' ? 'Transaction added.' : 'Added to your workspace.');
  dialog.close();
}

async function submitAuth(form) {
  const values = new FormData(form);
  const email = textVal(values, 'email');
  const password = String(values.get('password') || '');
  const mode = form.dataset.mode;
  let user;
  try {
    if (mode === 'signup') {
      const res = await signUpWithEmail(email, password, textVal(values, 'name'));
      if (!res?.session) {
        accountDialog('login', 'Check your email for a confirmation link, then sign in.');
        return;
      }
      user = res.user || await getCurrentUser();
    } else if (mode === 'request') {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
      accountDialog('login', 'If that address has an account, check your inbox for a reset link.');
      return;
    } else if (mode === 'reset') {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      user = data?.user || await getCurrentUser();
    } else {
      const res = await signInWithEmail(email, password);
      user = res?.user || await getCurrentUser();
    }
  } catch (error) {
    const status = error?.status;
    if (mode === 'request' && status === 404) { accountDialog('login', 'If that address has an account, check your inbox for a reset link.'); return; }
    if (status === 401 || (status === 400 && mode === 'login')) throw new Error('Check your email and password, and confirm your email if you just signed up.');
    if (status === 422) throw new Error('Check your email or try a longer password.');
    if (status === 429) throw new Error('Too many attempts. Please wait before trying again.');
    throw new Error(error?.message || 'Vault couldn’t complete that account request. Please try again.');
  }
  if (!user) throw new Error('Vault couldn’t open that account.');
  dialog.close();
  if (await load(user)) notify(mode === 'reset' ? 'Password updated.' : 'Your private workspace is ready.');
}

async function importFiles(files) {
  if (!files.length) return;
  importScan?.abort();
  const scan = importScan = new AbortController();
  const workspace = state.workspace;
  const owner = state.user?.id;
  const current = () => importScan === scan && !scan.signal.aborted && dialog.open && owner === state.user?.id && document.querySelector('#import-progress');
  const monthFirst = document.querySelector('#date-format')?.value !== 'dmy';
  showDialog('Reading your files', 'Vault sends each file to an AI service to read it. Nothing is saved until you approve it.', `<div class="import-reading" role="status"><span class="spinner" aria-hidden="true"></span><strong id="import-progress">Preparing to read…</strong></div><div class="dialog-actions">${button('Cancel import', 'close')}</div>`);
  try {
    const { scanFiles } = await import('./importer.js');
    if (!current()) return;
    const { entries, notices, debtUpdates = [] } = await scanFiles(files.slice(0, 10), workspace, { monthFirst }, message => {
      const status = current();
      if (status) status.textContent = message;
    }, scan.signal);
    pendingDebtUpdates = debtUpdates;
    if (current()) reviewDialog(entries, files.length > 10 ? [...notices, 'Only the first 10 files were read. Import the rest in another batch.'] : notices);
  } catch {
    if (current()) reviewDialog([], ['The reader couldn’t start. Try again or import a CSV file.']);
  } finally { if (importScan === scan) importScan = undefined; }
}

async function submitReview(form) {
  const entries = [...form.querySelectorAll('.review-entry')].filter(row => row.querySelector('.review-include').checked).map(row => {
    const read = key => row.querySelector(`[name="${key}"]`).value.trim();
    const amount = round(Number(read('amount')));
    return { id: row.dataset.id, name: read('name'), amount, date: read('date'), category: normalizeCategory(read('category'), amount) };
  });
  if (!entries.length) throw new Error('Select at least one transaction to import.');
  await save(next => {
    next.transactions.push(...entries);
    next.debts = Array.isArray(next.debts) ? next.debts : [];
    for (const update of pendingDebtUpdates) {
      if (!update?.name || !entries.some(entry => entry.name.startsWith(`[${update.name}]`))) continue;
      const idx = next.debts.findIndex(d => String(d.name || '').trim().toLowerCase() === update.name.trim().toLowerCase());
      const targetBalance = update.statementBalance !== null
        ? round(Math.max(0, update.statementBalance))
        : round(Math.max(0, (idx >= 0 ? Number(next.debts[idx].balance) || 0 : 0) + (Number(update.netActivityDelta) || 0)));

      if (idx >= 0) {
        next.debts[idx] = { ...next.debts[idx], balance: targetBalance };
      } else {
        next.debts.push({
          id: id(),
          name: update.name,
          balance: targetBalance,
          minimum: update.minimum > 0 ? update.minimum : round(Math.max(25, targetBalance * 0.02)),
          apr: update.apr >= 0 && update.apr <= 100 ? update.apr : 21.99,
        });
      }
    }
  }, `${entries.length} ${entries.length === 1 ? 'transaction' : 'transactions'} imported & debt updated.`);
  pendingDebtUpdates = [];
  dialog.close();
}

function download(filename, data, type) {
  const file = new Blob([data], { type });
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function exportCSV() {
  const { default: Papa } = await import('papaparse');
  const rows = filteredTransactions(state);
  if (!rows.length) { notify('No transactions match these filters.', 'error'); return; }
  download(`vault-transactions-${dayDate()}.csv`, Papa.unparse({ fields: ['date', 'description', 'amount', 'category'], data: rows.map(item => [item.date, item.name, item.amount, catName(item.category)]) }, { escapeFormulae: true }), 'text/csv;charset=utf-8');
  notify('CSV downloaded.');
}

async function exportReport() {
  const workspace = state.workspace;
  const { jsPDF } = await import('jspdf');
  const format = moneyFormatter(workspace.currency, false);
  const summary = summarize(workspace);
  const report = new jsPDF();
  let position = 22;
  const line = (copy, size = 10, bold = false) => {
    report.setFontSize(size);
    report.setFont('helvetica', bold ? 'bold' : 'normal');
    for (const paragraph of report.splitTextToSize(copy, 170)) {
      if (position > 274) { report.addPage(); position = 22; }
      report.text(paragraph, 20, position);
      position += size * 0.42 + 2;
    }
  };
  line(`Vault Money / ${summary.month}`, 22, true);
  line(`Income: ${format(summary.cashIn)}   Expenses: ${format(summary.cashOut)}   Balance: ${format(summary.balance)}`, 11);
  position += 5;
  line('Spending by category', 14, true);
  for (const [key, value] of Object.entries(summary.expenseByCategory)) if (value) line(`${catName(key)}: ${format(value)}`);
  position += 5;
  line('Transactions', 14, true);
  if (!summary.entries.length) line('No transactions this month.');
  for (const item of summary.entries) line(`${item.date}   ${item.name}   ${format(item.amount)}`);
  report.save(`vault-${summary.month}.pdf`);
  notify('Monthly report downloaded.');
}

function openEntity(type, key) {
  const item = state.workspace[collections[type]].find(entry => entry.id === key);
  entityDialog(type, state.workspace, item);
}

async function restoreBackup(form) {
  const file = form.elements.backup.files[0];
  if (!file || file.size > 1_750_000) throw new Error('Choose a Vault backup smaller than 1.75 MB.');
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('This is not a readable Vault backup.'); }
  if (data?.version !== 1 || !validateWorkspace(data.workspace)) throw new Error('This file is not a valid Vault workspace backup.');
  await save(next => Object.assign(next, data.workspace), 'Workspace restored from backup.');
  dialog.close();
}

const restricted = new Set([...Object.keys(collections), 'import', 'settings', 'report', 'export-csv', 'backup', 'restore', 'reminders', 'start-over', 'confirm-start-over', 'toggle-select', 'select-all', 'clear-selection', 'request-bulk-delete', 'confirm-bulk-delete']);

const actions = {
  undo: async () => { const run = undoAction; undoAction = null; toast.className = 'toast'; if (run) await run(); },
  'stat-filter': control => {
    const stat = control.dataset.stat;
    const next = { income: ['income', ''], expenses: ['expenses', ''], debt: ['all', 'debt'], savings: ['all', 'savings'] }[stat];
    if (!next) return;
    Object.assign(state, { search: '', listLimit: 50, filter: next[0], category: next[1] });
    if (state.page !== 'transactions') navigate('transactions');
    else render();
  },
  'set-lang': control => {
    const lang = control.dataset.lang === 'es' ? 'es' : 'en';
    state.lang = lang;
    localStorage.setItem('vault_lang', lang);
    document.documentElement.lang = lang;
    dialog.close();
    render();
    notify(lang === 'es' ? 'Idioma cambiado a Español.' : 'Language set to English.');
  },
  'ai-open': () => openAiDialog(),
  'ai-mic': control => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { notify('Voice input is not supported in this browser.', 'error'); return; }
    const rec = new SpeechRecognition();
    rec.lang = state.lang === 'es' ? 'es-US' : 'en-US';
    control.textContent = state.lang === 'es' ? '🎙️ Escuchando...' : '🎙️ Listening...';
    rec.onresult = e => {
      const input = document.querySelector('#ai-input');
      if (input) input.value = e.results[0][0].transcript;
      control.textContent = state.lang === 'es' ? '🎙️ Hablar' : '🎙️ Talk';
    };
    rec.onerror = () => { control.textContent = state.lang === 'es' ? '🎙️ Hablar' : '🎙️ Talk'; };
    rec.start();
  },
  menu: () => {
    state.menu = !state.menu;
    render();
    if (state.menu) document.querySelector('.nav-link.active')?.focus();
    else document.querySelector('.crumb [data-action="menu"]')?.focus();
  },
  goto: control => navigate(control.dataset.pageTarget),
  'browse-category': control => {
    Object.assign(state, { category: control.dataset.category, filter: 'expenses', search: '', listLimit: 50 });
    navigate('transactions');
  },
  close: () => { if (dialog.dataset.busy !== 'true') dialog.close(); },
  privacy: () => { state.hidden = !state.hidden; render(); document.querySelector('[data-action="privacy"]')?.focus(); },
  'chart-range': control => { state.range = control.dataset.range; render(); document.querySelector(`[data-range="${state.range}"]`)?.focus(); },
  'period-mode': control => {
    state.periodMode = control.dataset.mode === 'year' ? 'year' : 'month';
    state.periodValue = '';
    state.listLimit = 50;
    render();
  },
  'chart-point': control => { document.querySelector('.plot-detail').textContent = control.dataset.detail; },
  'calendar-month': control => {
    state.calendarOffset = Math.max(-120, Math.min(120, state.calendarOffset + Number(control.dataset.step)));
    state.calendarDate = '';
    render();
    document.querySelector(`[data-step="${control.dataset.step}"]`)?.focus();
  },
  'calendar-day': control => {
    const date = control.dataset.date;
    state.calendarDate = date === state.calendarDate ? '' : date;
    render();
    document.querySelector(`[data-date="${date}"]`)?.focus();
  },
  filter: control => { state.filter = control.dataset.filter; setFilter(); document.querySelectorAll('[data-filter]').forEach(item => item.setAttribute('aria-pressed', item === control)); },
  more: () => { state.listLimit += 50; document.querySelector('#transaction-list').innerHTML = transactionList(state, moneyFormatter(state.workspace.currency, state.hidden)); },
  'reset-filter': () => setFilter(true),
  'toggle-select': control => {
    const targetId = control.dataset.id;
    if (!targetId) return;
    if (state.selectedIds.has(targetId)) state.selectedIds.delete(targetId);
    else state.selectedIds.add(targetId);
    state.confirmingBulkDelete = false;
    render();
  },
  'select-all': () => {
    const matching = filteredTransactions(state);
    const allSelected = matching.length > 0 && matching.every(item => state.selectedIds.has(item.id));
    if (allSelected) matching.forEach(item => state.selectedIds.delete(item.id));
    else matching.forEach(item => state.selectedIds.add(item.id));
    state.confirmingBulkDelete = false;
    render();
  },
  'clear-selection': () => {
    state.selectedIds.clear();
    state.confirmingBulkDelete = false;
    render();
  },
  'request-bulk-delete': () => {
    if (!state.selectedIds.size) return;
    state.confirmingBulkDelete = true;
    render();
  },
  'confirm-bulk-delete': async () => {
    if (!state.selectedIds.size) return;
    const count = state.selectedIds.size;
    const idsToDelete = new Set(state.selectedIds);
    const removed = state.workspace.transactions.filter(item => idsToDelete.has(item.id));
    await save(
      next => {
        next.transactions = next.transactions.filter(item => !idsToDelete.has(item.id));
      },
      `Deleted ${count} ${count === 1 ? 'transaction' : 'transactions'}.`,
      () => save(next => { next.transactions.push(...removed); }, `Restored ${removed.length} ${removed.length === 1 ? 'transaction' : 'transactions'}.`)
    );
    state.selectedIds.clear();
    render();
  },
  direction: control => directionChange(control.dataset.direction),
  settings: () => settingsDialog(state),
  account: () => accountDialog(), signup: () => accountDialog('signup'), recover: () => accountDialog('request'),
  reload: () => {
    if (!state.user || state.loading) return;
    if (dialog.open) dialog.close();
    return load(state.user);
  },
  logout: async () => {
    if (saving) return;
    await signOutUser();
    state.selectedIds.clear();
    pendingDebtUpdates = [];
    Object.assign(state, { user: null, workspace: demoWorkspace(), revision: 0, loading: false, loadError: '', search: '', filter: 'all', category: '', extra: 0, strategy: 'avalanche', confirmingBulkDelete: false });
    dialog.close();
    navigate('overview');
    notify('You’re signed out.');
  },
  'reset-demo': () => {
    state.selectedIds.clear();
    pendingDebtUpdates = [];
    state.workspace = demoWorkspace();
    state.confirmingBulkDelete = false;
    render();
    dialog.close();
    notify('Demo reset.');
  },
  'start-over': () => showDialog('Start from zero', state.user ? 'This erases every transaction, budget, goal, bill, debt and rule in your private workspace. Download a backup first if you might want them back. You can undo right after.' : 'This clears the sample data so you can start with an empty workspace.', `<div class="dialog-actions">${state.user ? button('Download backup', 'backup', 'download') : ''}<span class="spacer"></span>${button('Cancel', 'close')}${button('Erase everything', 'confirm-start-over', 'check', 'danger')}</div>`),
  'confirm-start-over': async () => {
    const previous = structuredClone(state.workspace);
    const blank = { ...emptyWorkspace(), currency: previous.currency };
    state.selectedIds.clear();
    pendingDebtUpdates = [];
    if (state.user) {
      await save(next => Object.assign(next, blank), 'Workspace cleared. You’re starting from zero.', () => save(next => Object.assign(next, previous), 'Your data is back.'));
    } else {
      state.workspace = blank;
      state.confirmingBulkDelete = false;
      render();
      notify('Workspace cleared.', '', () => { state.workspace = previous; render(); notify('Your data is back.'); });
    }
    if (dialog.open) dialog.close();
  },
  import: () => importDialog(),
  sample: () => download('vault-sample.csv', `date,description,amount\n${dayDate()},Saturday Coffee,-5.75\n${dayDate()},Sample Payroll,1265.42\n`, 'text/csv;charset=utf-8'),
  'export-csv': exportCSV, report: exportReport,
  backup: () => { download(`vault-backup-${dayDate()}.json`, JSON.stringify({ version: 1, workspace: state.workspace }, null, 2), 'application/json'); notify('Workspace backup downloaded.'); },
  restore: () => showDialog('Restore a backup', 'This replaces the transactions and settings in your private workspace. Download a backup first if you need to keep your current data.', `<form data-form="restore"><label class="field">Vault backup file<input type="file" name="backup" accept=".json,application/json" required></label><p class="form-error" role="alert" hidden></p><div class="dialog-actions"><span class="spacer"></span>${button('Cancel', 'close')}<button type="submit" class="button primary">Restore workspace</button></div></form>`),
  'safe-explainer': () => {
    const summary = summarize(state.workspace);
    const format = moneyFormatter(state.workspace.currency, state.hidden);
    showDialog('How we estimate your allowance', 'This is a planning estimate based on what you’ve logged, not a live bank balance.', `<div class="summary-line"><span>Tracked balance</span><strong>${format(summary.balance)}</strong></div><div class="summary-line"><span>Set aside in goals</span><strong>${format(summary.goalBalance)}</strong></div><div class="summary-line"><span>Bills still due this month</span><strong>${format(summary.reserved)}</strong></div><div class="summary-line"><span>Days left, including today</span><strong>${summary.remaining}</strong></div><p class="fine-print">Vault subtracts goals and this month’s upcoming bills, then divides the remainder by the days left. If it’s negative, your daily estimate is zero.</p>`);
  },
  reminders: () => {
    const summary = summarize(state.workspace);
    const format = moneyFormatter(state.workspace.currency, state.hidden);
    showDialog('Upcoming reminders', 'The next due date for each bill you’re tracking.', summary.due.length ? `<div class="entries">${summary.due.map(item => billRow(item, format)).join('')}</div>` : empty('calendar', 'All quiet here', 'Add a recurring bill to get a reminder here.', button('Add bill', 'bill', 'plus', 'primary')));
  },
  'suggest-bill': control => {
    const suggestion = guessBills(state.workspace).find(item => item.id === control.dataset.id);
    if (suggestion) entityDialog('bill', state.workspace, null, suggestion);
  },
  'toggle-rule': async control => {
    await save(next => { const rule = next.rules.find(item => item.id === control.dataset.id); if (rule) rule.enabled = !rule.enabled; }, 'Rule updated.');
    [...document.querySelectorAll('[data-action="toggle-rule"]')].find(item => item.dataset.id === control.dataset.id)?.focus();
  },
  claim: async control => {
    const challenge = challengeItems(state).find(item => item.id === control.dataset.id && item.done);
    if (!challenge || state.workspace.claims.some(item => item.id === challenge.id)) return;
    await save(next => next.claims.push({ id: challenge.id, type: challenge.type }), `Nice work. You earned ${challenge.points} XP.`);
  },
  delete: control => {
    const { type, id: key } = control.dataset;
    const item = state.workspace[collections[type]].find(entry => entry.id === key);
    if (!item) return;
    showDialog('Delete this item?', `“${esc(deleteLabel(type, item))}” will be removed from your workspace.`, `<form data-form="delete" data-type="${type}" data-id="${esc(key)}"><p class="form-error" role="alert" hidden></p><div class="dialog-actions"><span class="spacer"></span>${button('Go back', type, '', '', `data-id="${esc(key)}"`)}<button class="button danger filled" type="submit">Delete item</button></div></form>`);
  },
};

document.addEventListener('click', async event => {
  const link = event.target.closest('[data-page]');
  if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(link.dataset.page); return; }
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled || dialog.dataset.busy === 'true') return;
  const action = control.dataset.action;
  if (state.loadError && restricted.has(action)) {
    showDialog('Private workspace unavailable', esc(state.loadError), `<div class="dialog-actions"><span class="spacer"></span>${button('Sign out', 'logout')}${button('Try again', 'reload', 'right', 'primary')}</div>`, { focusTitle: true });
    return;
  }
  if (state.loading && restricted.has(action)) {
    notify('Wait for your private workspace to open, then try again.', 'error');
    return;
  }
  try {
    if (Object.hasOwn(collections, action)) openEntity(action, control.dataset.id);
    else if (Object.hasOwn(actions, action)) await actions[action](control);
  } catch (error) { notify(error.message || 'That action couldn’t be completed.', 'error'); }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-form]');
  if (!form) return;
  event.preventDefault();
  if (dialog.dataset.busy === 'true') return;
  const errorBox = form.querySelector('.form-error');
  errorBox.hidden = true;
  dialog.dataset.busy = 'true';
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    switch (form.dataset.form) {
      case 'entity': await submitEntity(form); break;
      case 'ai': await submitAiPrompt(form); break;
      case 'settings': {
        const values = new FormData(form);
        await save(next => { next.opening = amountVal(values, 'opening'); next.currency = textVal(values, 'currency'); }, 'Settings saved.');
        dialog.close();
        break;
      }
      case 'account': await submitAuth(form); break;
      case 'review': await submitReview(form); break;
      case 'restore': await restoreBackup(form); break;
      case 'delete': {
        const key = collections[form.dataset.type];
        await save(next => { next[key] = next[key].filter(item => item.id !== form.dataset.id); }, 'Item deleted.');
        dialog.close();
        break;
      }
      default: break;
    }
  } catch (error) {
    errorBox.textContent = error.message || 'Your changes couldn’t be saved.';
    errorBox.hidden = false;
  } finally { dialog.dataset.busy = 'false'; submit.disabled = false; }
});

document.addEventListener('input', event => {
  if (event.target.name === 'search') { state.search = event.target.value; setFilter(); }
  changeReviewDirection(event);
});

document.addEventListener('change', event => {
  const target = event.target;
  if (target.id === 'import-files') void importFiles([...target.files]);
  else if (target.id === 'category-filter') { state.category = target.value; setFilter(); }
  else if (target.id === 'period-select') {
    state.periodValue = target.value;
    state.listLimit = 50;
    render();
  } else if (target.id === 'debt-strategy' || target.name === 'extra') {
    const selector = target.id ? '#debt-strategy' : '[name="extra"]';
    if (target.name === 'extra') state.extra = Math.max(0, Math.min(1e6, Number(target.value) || 0));
    else state.strategy = target.value;
    render();
    document.querySelector(selector)?.focus();
  } else if (target.classList.contains('review-include')) {
    target.closest('.review-entry').querySelector('fieldset').disabled = !target.checked;
    document.querySelector('#review-selected').textContent = reviewTally(dialog.querySelectorAll('.review-include:checked').length, dialog.querySelectorAll('.review-include').length);
  }
});

document.addEventListener('dragover', event => {
  const zone = event.target.closest('#import-zone');
  if (zone) { event.preventDefault(); zone.classList.add('dragging'); }
});
document.addEventListener('dragleave', event => {
  const zone = event.target.closest('#import-zone');
  if (zone && !(event.relatedTarget instanceof Node && zone.contains(event.relatedTarget))) zone.classList.remove('dragging');
});
document.addEventListener('drop', event => {
  const zone = event.target.closest('#import-zone');
  if (!zone) return;
  event.preventDefault();
  zone.classList.remove('dragging');
  void importFiles([...event.dataTransfer.files]);
});
document.addEventListener('mouseover', event => {
  const point = event.target.closest('.plot-point');
  if (point) actions['chart-point'](point);
});
document.addEventListener('focusin', event => {
  if (event.target.classList.contains('plot-point')) actions['chart-point'](event.target);
});
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && state.menu && !dialog.open) actions.menu();
  const tile = event.target.closest?.('article[role="button"][data-action]');
  if (tile && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); tile.click(); }
});
dialog.addEventListener('cancel', event => { if (dialog.dataset.busy === 'true') event.preventDefault(); });
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    importScan?.abort();
    dialog.innerHTML = '';
    if (document.activeElement === document.body) document.querySelector('#main')?.focus({ preventScroll: true });
  }
});
window.matchMedia('(max-width: 900px)').addEventListener('change', event => { if (!event.matches && state.menu) { state.menu = false; render(); } });
window.addEventListener('hashchange', () => { if (location.hash !== '#main' && getPage() !== state.page) navigate(getPage(), false); });

async function boot() {
  if (state.lang) document.documentElement.lang = state.lang;
  render();
  const hash = location.hash || '';
  const isRecovery = /type=recovery/.test(hash);
  if (!state.lang && !isRecovery) openLanguagePrompt();

  try {
    const isSignupConfirm = /type=signup|type=email_change/.test(hash);
    const user = await getCurrentUser();
    if (user) {
      if (isRecovery) { accountDialog('reset'); return; }
      const loaded = await load(user);
      if (loaded && isSignupConfirm) {
        notify(state.lang === 'es'
          ? 'Correo confirmado. Tu espacio de trabajo está listo.'
          : 'Email confirmed. Your workspace is ready.');
      }
    }
  } catch {
    accountDialog('login', state.lang === 'es'
      ? 'No se pudo usar ese enlace. Inicia sesión o solicita uno nuevo.'
      : 'That account link couldn’t be used. Sign in or request a new link.');
  }
}

void boot();
