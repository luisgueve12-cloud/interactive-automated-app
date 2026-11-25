import { categorize, dayDate, id, normalizeCategory, round } from './model.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function scanFiles(files, workspace, _options = {}, onProgress = () => {}, signal) {
  const entries = [];
  const notices = [];
  const debtUpdates = [];

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i];
    onProgress(`AI is reading ${file.name} (${i + 1}/${files.length})…`);

    try {
      const base64 = await fileToBase64(file);
      const mimeType = file.type || (file.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/pdf');

      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          filename: file.name,
          mimeType,
          data: base64,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to read ${file.name}`);

      const parsed = Array.isArray(data.entries) ? data.entries : [];
      for (const item of parsed) {
        const amount = round(Number(item.amount) || 0);
        if (!amount) continue;
        const name = String(item.name || 'Transaction').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : dayDate();
        const category = item.category
          ? normalizeCategory(item.category, amount)
          : categorize(name, amount, workspace?.rules || []);

        entries.push({ id: id(), name, amount, date, category });
      }

      if (Array.isArray(data.debtUpdates)) {
        debtUpdates.push(...data.debtUpdates);
      }

      notices.push(`${file.name}: ${parsed.length} transactions extracted by Vault AI.`);
      if (Array.isArray(data.notices)) notices.push(...data.notices);
    } catch (err) {
      if (err.name === 'AbortError') break;
      notices.push(`${file.name}: ${err.message || 'Could not parse file.'}`);
    }
  }

  return { entries, notices, debtUpdates };
}
