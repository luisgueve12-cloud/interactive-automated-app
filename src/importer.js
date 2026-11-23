import Papa from 'papaparse';
import { categorize, dayDate, id, keyFor, round, validDate } from './model.js';

class ImportReadError extends Error {}

const keys = {
  date: ['date', 'day', 'transactiondate', 'postingdate', 'posteddate', 'valuedate', 'completeddate', 'fecha'],
  name: ['description', 'merchant', 'payee', 'name', 'memo', 'transaction', 'details', 'narrative', 'descripcion', 'concepto'],
  amount: ['amount', 'transactionamount', 'netamount', 'total', 'monto', 'importe'],
  credit: ['credit', 'credits', 'deposit', 'deposits', 'paidin', 'moneyin', 'creditamount', 'abono'],
  debit: ['debit', 'debits', 'withdrawal', 'withdrawals', 'paidout', 'moneyout', 'debitamount', 'cargo'],
  type: ['type', 'direction', 'creditdebit', 'transactiontype', 'drcr'],
};

function readDate(value, fallbackYear, monthFirst = true) {
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s|T|$)/);
  const pair = !iso && text.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/);
  const named = !iso && !pair && text.match(/^([a-z]{3,9})\s+(\d{1,2})(?:,?\s+(\d{2}|\d{4}))?$/i);
  const names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let parts = iso ? iso.slice(1, 4) : pair ? [pair[3] || fallbackYear, pair[monthFirst ? 1 : 2], pair[monthFirst ? 2 : 1]] : named ? [named[3] || fallbackYear, names.indexOf(named[1].slice(0, 3).toLowerCase()) + 1, named[2]] : null;
  if (!parts?.[0]) return '';
  parts = parts.map(String);
  if (parts[0].length === 2) parts[0] = `20${parts[0]}`;
  const date = parts.map((part, index) => index ? part.padStart(2, '0') : part).join('-');
  return validDate(date) ? date : '';
}

function readAmount(value) {
  const text = String(value ?? '').trim().replace(/[−–]/g, '-');
  if (!text) return NaN;
  const negative = /^\(|^-|-$|\sDR$/i.test(text) || /-/.test(text);
  let digits = text.replace(/(?:USD|EUR|GBP|CAD|MXN|COP|BRL|CR|DR)/ig, '').replace(/[$€£\s()+-]/g, '');
  digits = /,\d{1,2}$/.test(digits) ? digits.replaceAll('.', '').replace(',', '.') : digits.replaceAll(',', '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(digits)) return NaN;
  return round(Number(digits) * (negative ? -1 : 1));
}

function fromCSV(text, settings) {
  const { data } = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: header => header.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') });
  return data.map(row => {
    const get = name => keys[name].map(key => row[key]).find(value => value != null && String(value).trim() !== '');
    const debit = readAmount(get('debit'));
    const credit = readAmount(get('credit'));
    const type = String(get('type') || '').toLowerCase();
    let amount = readAmount(get('amount'));
    if (/debit|withdraw|expense|^dr$/.test(type)) amount = -Math.abs(amount);
    if (/credit|deposit|income|^cr$/.test(type)) amount = Math.abs(amount);
    if ((Number.isFinite(debit) && debit !== 0) || (Number.isFinite(credit) && credit !== 0)) amount = (Math.abs(credit) || 0) - (Math.abs(debit) || 0);
    return { date: readDate(get('date'), null, settings.monthFirst), name: String(get('name') || '').replace(/^'(?=[=+\-@\t\r])/, ''), amount };
  });
}

function fromStatement(text, settings, receipt = false) {
  const year = text.match(/\b20\d{2}\b/)?.[0] || String(new Date().getFullYear());
  const datePattern = '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}(?:[-/.]\\d{2,4})?|[A-Za-z]{3,9}\\s+\\d{1,2}(?:,?\\s+20\\d{2})?)';
  const linePattern = new RegExp(`^(${datePattern})\\s+(.*)$`, 'i');
  const amounts = /(?:[-+−]\s*)?(?:\(\s*)?(?:[$€£]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?:\s*\))?(?:\s*[CD]R\b)?-?/gi;
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const entries = lines.flatMap(line => {
    const matched = line.match(linePattern);
    if (!matched) return [];
    const [, rawDate, details] = matched;
    const values = [...details.matchAll(amounts)];
    if (!values.length) return [];
    const value = values[0];
    const name = details.slice(0, value.index).replace(new RegExp(`^${datePattern}\\s+`, 'i'), '').trim();
    if (!name || /(?:opening|closing|beginning|ending|available) balance|total (?:payments|deposits|purchases|withdrawals)|subtotal/i.test(name)) return [];
    const amount = readAmount(value[0]);
    const incoming = amount > 0 && (/\b(?:deposit|payroll|salary|refund|interest|credit)\b/i.test(name) || /\bCR\s*$/i.test(value[0]) || /^\s*\+/.test(value[0]));
    return [{ date: readDate(rawDate, year, settings.monthFirst), name, amount: incoming ? Math.abs(amount) : -Math.abs(amount) }];
  });
  if (entries.length || !receipt) return entries;
  const foundDate = [...text.matchAll(new RegExp(`\\b${datePattern}\\b`, 'gi'))].map(match => readDate(match[0], year, settings.monthFirst)).find(Boolean);
  const computed = lines.filter(line => /^(?:grand\s+)?total(?:\s+(?:due|paid|amount))?\b/i.test(line)).map(line => [...line.matchAll(amounts)].at(-1)?.[0]).filter(Boolean).at(-1);
  const name = lines.find(line => /^[A-Za-z][\w &'.-]{2,45}$/.test(line) && !/receipt|invoice|subtotal|date|payment/i.test(line)) || 'Receipt';
  return computed ? [{ date: foundDate || dayDate(), name, amount: -Math.abs(readAmount(computed)) }] : [];
}

const textLines = content => {
  const lines = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const horizontal = item.transform[4];
    const vertical = item.transform[5];
    let line = lines.find(row => Math.abs(row.vertical - vertical) < 3);
    if (!line) { line = { vertical, items: [] }; lines.push(line); }
    line.items.push({ horizontal, text: item.str });
  }
  return lines.sort((left, right) => right.vertical - left.vertical).map(row => row.items.sort((left, right) => left.horizontal - right.horizontal).map(item => item.text).join(' ')).join('\n');
};

async function pdfEntries(file, settings, ocr, progress, signal) {
  const [pdfjs, workerUrl] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  if (signal.aborted) return [];
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, maxImageSize: 16_000_000 });
  try {
    const document = await task.promise;
    if (document.numPages > 15) throw new ImportReadError('PDF limit is 15 pages.');
    const entries = [];
    for (let index = 1; index <= document.numPages; index += 1) {
      if (signal.aborted) break;
      progress(`Reading PDF page ${index} of ${document.numPages}…`);
      const page = await document.getPage(index);
      const text = textLines(await page.getTextContent());
      if (text.trim().length > 25) entries.push(...fromStatement(text, settings, true));
      else {
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2.3, 2200 / Math.max(original.width, original.height)) });
        const canvas = window.document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        entries.push(...fromStatement(await ocr(await canvasImage(canvas)), settings, true));
      }
    }
    return entries;
  } finally { await task.destroy(); }
}

function canvasImage(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      canvas.width = canvas.height = 0;
      if (blob) resolve(blob);
      else reject(new ImportReadError('Could not prepare the photo. Try a JPEG or PNG copy.'));
    });
  });
}

async function preparePhoto(file, isHeic) {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    try { await image.decode(); } catch {
      throw new ImportReadError(isHeic ? 'This browser can’t read this HEIC photo. Choose a JPEG or PNG copy instead.' : 'Could not open this photo. Try a JPEG or PNG copy.');
    }
    const scale = Math.min(1, 2800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvasImage(canvas);
  } finally { URL.revokeObjectURL(source); }
}

async function readWithinLimit(read, signal, timeout) {
  if (signal.aborted) throw new Error('Import canceled.');
  const attempt = new AbortController();
  const stop = () => attempt.abort();
  const timer = setTimeout(stop, timeout);
  signal.addEventListener('abort', stop, { once: true });
  const stopped = new Promise((resolve, reject) => {
    attempt.signal.addEventListener('abort', () => reject(new ImportReadError('The image reader stopped responding. Try again or use a CSV file.')), { once: true });
  });
  try { return await Promise.race([stopped, Promise.resolve().then(() => read(attempt.signal))]); }
  finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
}

async function startImageReader(signal) {
  const [tesseract, workerPath, corePath, language] = await Promise.all([
    import('tesseract.js/dist/tesseract.esm.min.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ]);
  if (signal.aborted) throw new Error('Import canceled.');
  const langPath = new URL('.', new URL(language.default, location.href)).href;
  return new Promise((resolve, reject) => {
    const unavailable = () => reject(new ImportReadError('The image reader couldn’t start. Check your connection, try again, or use CSV.'));
    tesseract.default.createWorker('eng', 1, { workerPath: workerPath.default, corePath: corePath.default, langPath, cacheMethod: 'none', workerBlobURL: false, errorHandler: unavailable }).then(reader => {
      if (signal.aborted) return reader.terminate();
      resolve(reader);
    }, unavailable);
  });
}

export async function scanFiles(files, workspace, settings, progress, signal) {
  const known = new Set(workspace.transactions.map(keyFor));
  const entries = [];
  const notices = [];
  let worker;
  const ocr = async source => {
    if (!worker) {
      progress('Loading the on-device text reader…');
      worker = await readWithinLimit(startImageReader, signal, 60000);
    }
    progress('Reading image text on this device…');
    try { return (await readWithinLimit(() => worker.recognize(source), signal, 90000)).data.text; }
    catch (error) {
      await worker.terminate();
      worker = undefined;
      if (error instanceof ImportReadError) throw error;
      throw new ImportReadError('The image reader couldn’t read this photo. Try a clear JPEG or PNG copy.');
    }
  };
  try {
    for (const [index, file] of files.entries()) {
      if (signal.aborted) break;
      progress(`Reading file ${index + 1} of ${files.length}…`);
      if (file.size > 15 * 1024 * 1024) { notices.push(`${file.name}: exceeds the 15 MB limit.`); continue; }
      try {
        let rows;
        const isHeic = /\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]$/.test(file.type);
        if (/\.csv$/i.test(file.name) || file.type === 'text/csv') rows = fromCSV(await file.text(), settings);
        else if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') rows = await pdfEntries(file, settings, ocr, progress, signal);
        else if (isHeic || /\.(?:jpe?g|png|webp)$/i.test(file.name) || /^image\/(?:jpeg|png|webp)$/.test(file.type)) rows = fromStatement(await ocr(await preparePhoto(file, isHeic)), settings, true);
        else { notices.push(`${file.name}: choose a CSV, PDF, JPEG, PNG, WebP, or compatible HEIC file.`); continue; }
        if (signal.aborted) break;
        const valid = rows.filter(row => validDate(row.date) && row.name.trim() && Number.isFinite(row.amount) && row.amount !== 0 && Math.abs(row.amount) <= 1e10);
        if (!valid.length) notices.push(`${file.name}: no readable transactions. Try a CSV export or add them manually.`);
        else if (valid.length < rows.length) notices.push(`${file.name}: skipped ${rows.length - valid.length} incomplete or unreadable rows.`);
        for (const row of valid) {
          if (entries.length >= 1000) break;
          const entry = { ...row, name: row.name.trim().slice(0, 100), id: id() };
          const key = keyFor(entry);
          const duplicate = known.has(key);
          known.add(key);
          entries.push({ ...entry, category: categorize(entry.name, entry.amount, workspace.rules), duplicate });
        }
      } catch (error) {
        if (signal.aborted) break;
        const message = error instanceof ImportReadError
          ? error.message : 'Could not read this file. Check that it is unlocked and clearly legible, or try a CSV export.';
        notices.push(`${file.name}: ${message}`);
      }
    }
    if (entries.length === 1000) notices.push('Showing the first 1,000 entries. Split large files into smaller imports.');
    return { entries, notices };
  } finally { if (worker) await worker.terminate(); }
}
