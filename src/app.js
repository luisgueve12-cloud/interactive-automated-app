import {
  getCurrentUser,
  loadWorkspace,
  refreshSession,
  saveWorkspace,
  signInWithEmail,
  signOutUser,
  signUpWithEmail,
  supabase,
} from './cloudSync.js';
import { categorize, dayDate, demoWorkspace, emptyWorkspace, guessBills, id, merchantRankings, normalizeCategory, round, spendingAlerts, summarize, validateWorkspace } from './model.js';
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
  workspace: demoWorkspace(),
  user: null,
  revision: 0,
  range: '1M',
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

function render() {
  app.innerHTML = shell(state);
  document.title = state.page === 'overview' ? 'Vault — Money in focus' : `${pages.find(([key]) => key === state.page)[1]} — Vault Money`;
}

function notify(message, type = '') {
  clearTimeout(toastTimer);
  toast.className = `toast visible ${type}`;
  toast.innerHTML = `${icon(type === 'error' ? 'circle' : 'check', 17)}<span>${esc(message)}</span>`;
  toastTimer = setTimeout(() => { toast.className = 'toast'; }, 4600);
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

async function save(updater, message) {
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
    notify(message);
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
  const values
