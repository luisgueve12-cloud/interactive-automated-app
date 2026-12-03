import { authHeaders } from './cloudSync.js';
import { categorize, dayDate, id, keyFor, normalizeCategory, round } from './model.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatAccountLabel(account = {}) {
  const base = String(account.accountName || account.institution || 'Account').trim();
  const last4 = String(account.last4 || '').replace(/\D/g, '').slice(-4);
  return last4 ? `${base} ••${last4}` : base;
}

function getKnownAccounts(workspace) {
  const names = new Set();
  for (const d of workspace?.debts || []) {
    if (d?.name) names.add(d.name);
  }
  for (const a of workspace?.accounts || []) {
    if (a?.name) names.add(a.name);
  }
  return Array.from(names);
}

export async function scanFiles(files, workspace, _options = {}, onProgress = () => {}, signal) {
  const entries = [];
  const notices = [];
  const debtUpdates = [];
  const knownAccounts = getKnownAccounts(workspace);
  const seen = new Set((workspace?.transactions || []).map(keyFor));

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i];
    onProgress(`AI is reading ${file.name} (${i + 1}/${files.length})…`);

    try {
      const base64 = await fileToBase64(file);
      const mimeType = file.type || (file.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/pdf');

      const res = await fetch('/api/import', {
        method: 'POST',
        headers: await authHeaders(),
        signal,
        body: JSON.stringify({
          filename: file.name,
          mimeType,
          data: base64,
          knownAccounts,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to read ${file.name}`);

      const account = data.account || {};
      const accountType = account.accountType || 'checking';
      const isCreditCard = accountType === 'credit_card';
      const accountLabel = formatAccountLabel(account);
      const typeTag = isCreditCard ? 'Credit Card' : accountType === 'savings' ? 'Savings' : 'Checking';

      const parsed = Array.isArray(data.entries) ? data.entries : [];
      for (const item of parsed) {
        const amount = round(Number(item.amount) || 0);
        if (!amount) continue;
        const rawName = String(item.name || 'Transaction').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : dayDate();
        const category = item.category
          ? normalizeCategory(item.category, amount)
          : categorize(rawName, amount, workspace?.rules || []);

        const entry = {
          id: id(),
          name: `[${accountLabel}] ${rawName}`,
          merchant: rawName,
          amount,
          date,
          category,
          account: accountLabel,
          accountType,
          institution: account.institution || '',
          last4: account.last4 || '',
        };
        const key = keyFor(entry);
        entry.duplicate = seen.has(key);
        seen.add(key);
        entries.push(entry);
      }

      // Automatically track Credit Card statements in Debts
      if (isCreditCard && account.endingBalance != null) {
        debtUpdates.push({
          name: accountLabel,
          statementBalance: round(Math.abs(Number(account.endingBalance) || 0)),
          minimum: account.minimumPayment ? round(Number(account.minimumPayment)) : undefined,
          apr: account.apr ? round(Number(account.apr)) : undefined,
          netActivityDelta: 0,
        });
      }

      const balText = account.endingBalance != null ? ` | Balance: $${round(Number(account.endingBalance)).toFixed(2)}` : '';
      notices.push(`${file.name} → ${accountLabel} (${typeTag}): ${parsed.length} transactions${balText}`);
      if (Array.isArray(data.notices)) notices.push(...data.notices);
    } catch (err) {
      if (err.name === 'AbortError') break;
      notices.push(`${file.name}: ${err.message || 'Could not parse file.'}`);
    }
  }

  return { entries, notices, debtUpdates };
}
