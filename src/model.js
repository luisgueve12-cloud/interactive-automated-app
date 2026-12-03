export const categories = {
  salary: ['Salary', 'briefcase', 'sage'], freelance: ['Freelance', 'briefcase', 'sage'], refund: ['Refund', 'up-right', 'sage'],
  transfer: ['Transfer in', 'up-right', 'sage'], investment: ['Investment', 'trend', 'sage'], other_income: ['Other income', 'up-right', 'sage'],
  food: ['Food & dining', 'coffee', 'sand'], groceries: ['Groceries', 'basket', 'sage'], transport: ['Transport', 'car', 'blue'],
  housing: ['Home & rent', 'home', 'lavender'], bills: ['Bills & utilities', 'bolt', 'sand'], shopping: ['Shopping', 'bag', 'rose'],
  health: ['Health', 'heart', 'rose'], fun: ['Entertainment', 'play', 'lavender'],
  savings: ['Savings transfer', 'target', 'sage'],
  debt: ['Credit card & debt', 'wallet', 'sand'], transfer_out: ['Transfer out', 'switch', 'blue'],
  other: ['Other expense', 'dots', 'blue'],
};

export const incomeCategories = ['salary', 'freelance', 'refund', 'transfer', 'investment', 'other_income'];
export const spendCategories = Object.keys(categories).filter(category => !incomeCategories.includes(category));
export const currencies = ['USD', 'EUR', 'GBP', 'CAD', 'MXN', 'COP', 'BRL'];
export const dayDate = (source = new Date()) => `${source.getFullYear()}-${String(source.getMonth() + 1).padStart(2, '0')}-${String(source.getDate()).padStart(2, '0')}`;
export const asDate = value => new Date(`${value}T12:00:00`);
export const moveDate = (source, days) => new Date(source.getFullYear(), source.getMonth(), source.getDate() + days, 12);
export const dateLabel = (value, options = { month: 'short', day: 'numeric' }) => asDate(value).toLocaleDateString('en-US', options);
export const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(+asDate(value)) && dayDate(asDate(value)) === value;
export const round = amount => Math.round((amount + Number.EPSILON) * 100) / 100;
export const id = () => globalThis.crypto.randomUUID();
export const keyFor = entry => `${entry.date}|${String(entry.name || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${Math.round(entry.amount * 100)}`;
// Stored values are dollars with at most 2 decimals (validateWorkspace enforces it). Every sum is done in whole cents so floats never drift.
export const toCents = value => Math.round((Number(value) || 0) * 100);
export const fromCents = cents => cents / 100;
export const sumMoney = values => fromCents(values.reduce((sum, value) => sum + toCents(value), 0));
export const total = (items, field = 'amount') => sumMoney(items.map(item => item[field]));
export const percent = (part, whole) => whole > 0 ? Math.max(0, Math.round(part / whole * 100)) : 0;

const categoryAliases = {
  entertainment: 'fun',
  subscriptions: 'bills',
  travel: 'transport',
  income: 'other_income',
  credit_card: 'debt',
  card_payment: 'debt',
  savings_transfer: 'savings',
};

export const normalizeCategory = (category, amount) => {
  const mapped = categoryAliases[category] || (category === 'transfer' && amount < 0 ? 'transfer_out' : category);
  return (amount > 0 ? incomeCategories : spendCategories).includes(mapped)
    ? mapped
    : (amount > 0 ? 'other_income' : 'other');
};

export const emptyWorkspace = () => ({ opening: 0, currency: 'USD', transactions: [], budgets: [], goals: [], bills: [], rules: [], debts: [], claims: [] });

const isText = (value, max = 100) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const moneyValue = (value, min = 0, max = 1e10) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && round(value) === value;
const validId = value => isText(value, 70) && /^[\w-]+$/.test(value);
const collection = (value, limit, test) => Array.isArray(value) && value.length <= limit && value.every(item => item && test(item)) && new Set(value.map(item => item.id)).size === value.length;

export function validateWorkspace(data) {
  return !!data && Object.keys(data).sort().join() === Object.keys(emptyWorkspace()).sort().join() && currencies.includes(data.currency) && moneyValue(data.opening, -1e10) &&
    collection(data.transactions, 5000, item => validId(item.id) && isText(item.name) && validDate(item.date) && moneyValue(item.amount, -1e10) && item.amount !== 0 && normalizeCategory(item.category, item.amount) === item.category) &&
    collection(data.budgets, spendCategories.length, item => spendCategories.includes(item.id) && moneyValue(item.amount, 0.01)) &&
    collection(data.goals, 100, item => validId(item.id) && isText(item.name) && moneyValue(item.target, 0.01) && moneyValue(item.saved) && (item.date === '' || validDate(item.date))) &&
    collection(data.bills, 100, item => validId(item.id) && isText(item.name) && moneyValue(item.amount, 0.01) && Number.isInteger(item.day) && item.day >= 1 && item.day <= 31 && spendCategories.includes(item.category)) &&
    collection(data.rules, 100, item => validId(item.id) && isText(item.name) && Object.hasOwn(categories, item.category) && typeof item.enabled === 'boolean') &&
    collection(data.debts, 50, item => validId(item.id) && isText(item.name) && moneyValue(item.balance) && moneyValue(item.minimum, 0.01) && moneyValue(item.apr, 0, 100)) &&
    collection(data.claims, 3650, item => validId(item.id) && ['setup', 'budget', 'goal', 'checkin'].includes(item.type));
}

const suggestions = {
  savings: /online\s*transfer\s*to\s*sav|transfer\s*to\s*sav|to\s*savings|auto\s*save|autosave|savings\s*transfer/i,
  debt: /credit\s*card|card\s*payment|payment\s*thank\s*you|autopay|chase\s*card|discover\s*e?-?pay|amex|capital\s*one|citi\s*card|loan\s*payment/i,
  transfer_out: /transfer\s*to|zelle|venmo|cash\s*app|branch\s*instant|instant\s*payout/i,
  housing: /rent|mortgage|landlord|hoa|lease/,
  groceries: /market|grocer|aldi|trader joe|kroger|safeway|publix|heb|costco|whole foods|sprouts|food lion|wegmans/,
  food: /coffee|restaurant|dining|pizza|cafe|bakery|taco|deli|starbucks|dunkin|chipotle|mcdonald|wendy|burger|sushi|doordash|uber\s*eats|grubhub|bar|grill/,
  transport: /uber|lyft|metro|fuel|shell|parking|transit|gas|chevron|exxon|bp|mobil|amtrak|flight|airline|toll|ezpass/,
  bills: /internet|electric|utility|water bill|phone bill|mobile plan|verizon|at&t|t-mobile|comcast|xfinity|duke energy|coned|insurance/,
  shopping: /amazon|target|store|outfitters|walmart|best buy|apple store|ikea|home depot|lowes|marshalls|tj\s*maxx|nordstrom/,
  health: /pharma|medical|fitness|gym|dental|cvs|walgreens|clinic|doctor|hospital|vision|therapy/,
  fun: /netflix|spotify|cinema|hulu|theatre|youtube|museum|disney|hbo|steam|playstation|xbox|ticket|concert|game/,
  salary: /payroll|salary|direct deposit|wages|paycheck/,
  freelance: /invoice|freelance|contractor|client|retainer|consulting|doordash|uber|veho/,
  refund: /refund|rebate|return|cashback|reimbursement/,
  investment: /dividend|interest|yield|brokerage|fidelity|vanguard|schwab/,
  transfer: /transfer|venmo|zelle|cash\s*app|wise/,
};

export function categorize(name, amount, rules = []) {
  const merchant = String(name || '').toLowerCase();
  const options = amount > 0 ? incomeCategories : spendCategories;
  const safeRules = Array.isArray(rules) ? rules : [];
  const rule = safeRules.find(item => item && item.enabled && options.includes(item.category) && typeof item.name === 'string' && merchant.includes(item.name.toLowerCase()));
  return rule?.category || options.find(category => suggestions[category]?.test(merchant)) || options.at(-1);
}

export function upcoming(bills, now = new Date()) {
  const today = dayDate(now);
  return (Array.isArray(bills) ? bills : []).map(bill => {
    const due = offset => {
      const start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
      const last = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
      return dayDate(new Date(start.getFullYear(), start.getMonth(), Math.min(bill.day, last), 12));
    };
    const first = due(0);
    return { ...bill, date: first < today ? due(1) : first };
  }).sort((first, second) => first.date.localeCompare(second.date));
}

export function summarize(workspace, now = new Date()) {
  const today = dayDate(now);
  const month = today.slice(0, 7);
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const txList = Array.isArray(workspace?.transactions) ? workspace.transactions : [];
  const byDate = txList.filter(item => item.date <= today).sort((first, second) => second.date.localeCompare(first.date));
  const entries = byDate.filter(item => item.date.startsWith(month));
  const previous = dayDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  const lastMonth = byDate.filter(item => item.date.startsWith(previous) && Number(item.date.slice(-2)) <= now.getDate());
  const income = list => total(list.filter(item => item.amount > 0));
  const expense = list => Math.abs(total(list.filter(item => item.amount < 0)));
  const due = upcoming(workspace?.bills, now);
  const expenseByCategory = Object.fromEntries(spendCategories.map(category => [category, expense(entries.filter(item => item.category === category))]));
  const reserved = total(due.filter(item => item.date.startsWith(month)));
  const goalBalance = total(workspace?.goals || [], 'saved');
  const balance = round(Number(workspace?.opening || 0) + total(byDate));
  const remaining = lastDay - now.getDate() + 1;
  const safe = round(Math.max(0, balance - goalBalance - reserved) / remaining);
  return { balance, month, today, byDate, entries, previous, cashIn: income(entries), cashOut: expense(entries), previousIncome: income(lastMonth), previousSpend: expense(lastMonth), goalBalance, expenseByCategory, due, reserved, safe, remaining };
}

export function merchantRankings(workspace, now = new Date(), limit = 10) {
  const summary = summarize(workspace, now);
  const map = new Map();
  for (const item of summary.entries.filter(entry => entry.amount < 0)) {
    const key = item.name.trim().toLowerCase();
    const spent = Math.abs(item.amount);
    const current = map.get(key) || {
      name: item.name.trim(),
      category: item.category,
      total: 0,
      count: 0,
      lastDate: item.date,
    };
    current.total = round(current.total + spent);
    current.count += 1;
    if (item.date > current.lastDate) {
      current.lastDate = item.date;
      current.category = item.category;
    }
    map.set(key, current);
  }
  const totalSpend = summary.cashOut || 0;
  return [...map.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, limit)
    .map((entry, index) => ({
      ...entry,
      rank: index + 1,
      share: percent(entry.total, totalSpend),
    }));
}

export function spendingAlerts(workspace, now = new Date()) {
  const summary = summarize(workspace, now);
  const alerts = [];

  for (const budget of Array.isArray(workspace?.budgets) ? workspace.budgets : []) {
    const spent = summary.expenseByCategory[budget.id] || 0;
    const pct = percent(spent, budget.amount);
    const label = categories[budget.id]?.[0] || budget.id;
    if (spent > budget.amount) {
      alerts.push({
        id: `budget-over-${budget.id}`,
        level: 'high',
        title: `${label} over budget`,
        message: `Spent $${spent.toFixed(2)} of $${budget.amount.toFixed(2)} (${pct}%) this month.`,
      });
    } else if (pct >= 80) {
      alerts.push({
        id: `budget-warn-${budget.id}`,
        level: 'medium',
        title: `${label} at ${pct}% of budget`,
        message: `$${round(budget.amount - spent).toFixed(2)} left in ${label} for the month.`,
      });
    }
  }

  const currentMerchantTotals = new Map();
  const prevMerchantTotals = new Map();
  for (const item of summary.entries.filter(entry => entry.amount < 0)) {
    const key = item.name.trim().toLowerCase();
    currentMerchantTotals.set(key, {
      name: item.name.trim(),
      amount: round((currentMerchantTotals.get(key)?.amount || 0) + Math.abs(item.amount)),
    });
  }
  const prevEntries = summary.byDate.filter(item => item.date.startsWith(summary.previous) && item.amount < 0);
  for (const item of prevEntries) {
    const key = item.name.trim().toLowerCase();
    prevMerchantTotals.set(key, round((prevMerchantTotals.get(key) || 0) + Math.abs(item.amount)));
  }

  for (const [key, curr] of currentMerchantTotals.entries()) {
    const prev = prevMerchantTotals.get(key) || 0;
    if (prev >= 25 && curr.amount >= prev * 1.4 && curr.amount - prev >= 20) {
      alerts.push({
        id: `merchant-spike-${key}`,
        level: 'medium',
        title: `Higher spend at ${curr.name}`,
        message: `$${curr.amount.toFixed(2)} so far vs. $${prev.toFixed(2)} last month.`,
      });
    }
  }

  return alerts;
}

export function guessBills(workspace) {
  const groups = new Map();
  for (const item of summarize(workspace).byDate.filter(entry => entry.amount < 0)) {
    const key = item.name.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()].map(([latest, ...prior]) => {
    const match = prior.find(item => {
      const days = (+asDate(latest.date) - +asDate(item.date)) / 86400000;
      return days >= 25 && days <= 35 && Math.abs(item.amount - latest.amount) <= Math.max(2, Math.abs(latest.amount) * 0.05);
    });
    return match && !workspace.bills.some(bill => bill.name.toLowerCase() === latest.name.toLowerCase()) ? { id: latest.id, name: latest.name, amount: -latest.amount, category: latest.category, day: Number(latest.date.slice(-2)) } : null;
  }).filter(Boolean);
}

export function forecastDebt(debts, extra = 0, strategy = 'avalanche') {
  const balances = debts.filter(item => item.balance > 0).map(item => ({ ...item }));
  const budget = total(balances, 'minimum') + extra;
  let interest = 0;
  for (let month = 1; month <= 600; month += 1) {
    if (!balances.some(item => item.balance > 0)) return { months: month - 1, interest: round(interest) };
    let available = budget;
    for (const item of balances.filter(debt => debt.balance > 0)) {
      const charge = round(item.balance * item.apr / 1200);
      interest += charge;
      item.balance += charge;
      const payment = Math.min(item.balance, item.minimum);
      item.balance = round(item.balance - payment);
      available -= payment;
    }
    const priority = balances.filter(item => item.balance > 0).sort((first, second) => strategy === 'snowball' ? first.balance - second.balance : second.apr - first.apr);
    for (const item of priority) {
      const payment = Math.min(Math.max(0, available), item.balance);
      item.balance = round(item.balance - payment);
      available -= payment;
    }
    if (!balances.some(item => item.balance > 0)) return { months: month, interest: round(interest) };
  }
  return null;
}

export function demoWorkspace(now = new Date()) {
  const merchants = [
    ['Whole Foods Market', -92.48, 'groceries', 0], ['Blue Bottle Coffee', -16.25, 'food', 1], ['Studio North Payroll', 2860.42, 'salary', 2],
    ['Spotify Premium', -12.99, 'fun', 3], ['Metro Transit', -34.50, 'transport', 4], ['Sunday Supper', -78.62, 'food', 5],
    ['Fieldwork Design Invoice', 1050.00, 'freelance', 6], ['Neighborhood Market', -126.73, 'groceries', 7], ['REI Co-op', -148.10, 'shopping', 8],
    ['The Corner Cafe', -36.28, 'food', 10], ['Studio North Payroll', 2740.30, 'salary', 11], ['City Light Electric', -83.21, 'bills', 12],
    ['The Good Market', -154.92, 'groceries', 13], ['Oak Street Studio', -1780, 'housing', 15], ['Freelance project', 475.00, 'freelance', 16],
    ['Juniper Fitness', -49.00, 'health', 17], ['Amtrak', -182.99, 'transport', 18], ['Morrow Internet', -59.99, 'bills', 19],
    ['Evergreen Outfitters', -204.14, 'shopping', 20], ['Night Market', -68.94, 'food', 21], ['Studio North Payroll', 1225.00, 'salary', 22],
  ];
  const transactions = Array.from({ length: 6 }, (_, month) => merchants.map(([name, amount, category, offset], index) => {
    const end = month === 0 ? now : new Date(now.getFullYear(), now.getMonth() - month + 1, 0);
    const day = Math.max(1, end.getDate() - offset - (month ? (index * month) % 5 : 0));
    return { id: `demo-${month}-${index}`, name, amount: round(amount * (month && index % 4 === 0 && name !== 'Spotify Premium' ? 0.68 + ((index + month * 3) % 10) * 0.052 : 1)), category, date: dayDate(new Date(end.getFullYear(), end.getMonth(), day)) };
  })).flat();
  const currentBalance = total(transactions);
  return { ...emptyWorkspace(), opening: round(24680.50 - currentBalance), transactions,
    budgets: [{ id: 'food', amount: 320 }, { id: 'groceries', amount: 520 }, { id: 'shopping', amount: 410 }],
    goals: [{ id: 'emergency', name: 'Emergency fund', saved: 3450, target: 5000, date: '' }, { id: 'travel', name: 'Portugal trip', saved: 1160, target: 2200, date: '' }],
    bills: [{ id: 'internet', name: 'Morrow Internet', amount: 59.99, day: Math.min(now.getDate() + 2, 31), category: 'bills' }, { id: 'music', name: 'Spotify Premium', amount: 12.99, day: Math.min(now.getDate() + 5, 31), category: 'fun' }],
    rules: [{ id: 'coffee', name: 'coffee', category: 'food', enabled: true }, { id: 'payroll', name: 'payroll', category: 'salary', enabled: true }],
    debts: [{ id: 'student', name: 'Student loan', balance: 3200, minimum: 150, apr: 4.45 }],
  };
}

// Month-to-date versus the same stretch of the previous month, with the categories that moved most.
export function monthlyChange(workspace, now = new Date()) {
  const today = dayDate(now);
  const month = today.slice(0, 7);
  const previous = dayDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  const day = now.getDate();
  const txs = (workspace?.transactions || []).filter(item => item.date <= today);
  const slice = (prefix, limit) => txs.filter(item => item.date.startsWith(prefix) && Number(item.date.slice(-2)) <= limit);
  const current = slice(month, 31), prior = slice(previous, day);
  const income = list => total(list.filter(item => item.amount > 0));
  const spend = list => Math.abs(total(list.filter(item => item.amount < 0)));
  const byCategory = list => {
    const map = new Map();
    for (const item of list.filter(entry => entry.amount < 0)) map.set(item.category, sumMoney([map.get(item.category) || 0, -item.amount]));
    return map;
  };
  const now_ = byCategory(current), then = byCategory(prior);
  const moves = [...new Set([...now_.keys(), ...then.keys()])]
    .map(category => ({ category, current: now_.get(category) || 0, prior: then.get(category) || 0, change: sumMoney([now_.get(category) || 0, -(then.get(category) || 0)]) }))
    .filter(move => move.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const out = { income: income(current), spend: spend(current), priorIncome: income(prior), priorSpend: spend(prior), moves: moves.slice(0, 4) };
  out.net = sumMoney([out.income, -out.spend]);
  out.savingsRate = out.income > 0 ? Math.round(out.net / out.income * 100) : null;
  return out;
}

// Balance per account (from the "[Account] name" prefix the importer adds), plus net worth after card and loan debt.
export function accountBalances(workspace, now = new Date()) {
  const today = dayDate(now);
  const accounts = new Map();
  for (const item of (workspace?.transactions || []).filter(entry => entry.date <= today)) {
    const label = item.name.match(/^\[([^\]]+)\]/)?.[1] || 'Main';
    accounts.set(label, sumMoney([accounts.get(label) || 0, item.amount]));
  }
  accounts.set('Main', sumMoney([accounts.get('Main') || 0, workspace?.opening || 0]));
  if (accounts.get('Main') === 0 && accounts.size > 1) accounts.delete('Main');
  const rows = [...accounts].map(([name, balance]) => ({ name, balance })).sort((a, b) => b.balance - a.balance);
  const debt = total((workspace?.debts || []).map(d => ({ amount: Math.max(0, d.balance) })));
  const cash = sumMoney(rows.map(row => row.balance));
  return { rows, cash, debt, netWorth: sumMoney([cash, -debt]) };
}
