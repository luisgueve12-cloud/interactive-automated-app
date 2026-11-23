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

const MONTH_NAMES = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function cleanMerchantName(rawName) {
  return String(rawName || '')
    .replace(/^'(?=[=+\-@\t\r])/, '')
    .replace(/\b(?:POS|DEBIT|PURCHASE|CARD|AUTH|PENDING|CHECKCARD)\b\s*#?\d*/gi, ' ')
    .replace(/^(?:SQ\s*\*|TST\s*\*|PAYPAL\s*\*|SP\s*\*|APPLEPAY\s+|GOOGLE\s*\*)\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 100);
}

function readDate(value, fallbackYear = new Date().getFullYear(), monthFirst = true) {
  const text = String(value || '').trim();
  if (!text) return '';
  const defaultYear = fallbackYear || new Date().getFullYear();

  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s|T|$)/);
  if (iso) {
    const date = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    return validDate(date) ? date : '';
  }

  const pair = text.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/);
  if (pair) {
    let year = pair[3] || String(defaultYear);
    if (year.length === 2) year = `20${year}`;
    const first = Number(pair[1]);
    const second = Number(pair[2]);
    let month = monthFirst ? first : second;
    let day = monthFirst ? second : first;

    // Auto-disambiguate if one side is > 12
    if (month > 12 && day <= 12) {
      [month, day] = [day, month];
    }

    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return validDate(date) ? date : '';
  }

  const named = text.match(/^([a-z]{3,9})\s+(\d{1,2})(?:,?\s+(\d{2}|\d{4}))?$/i);
  if (named) {
    const month = MONTH_NAMES[named[1].slice(0, 3).toLowerCase()];
    if (!month) return '';
    let year = named[3] || String(defaultYear);
    if (year.length === 2) year = `20${year}`;
    const date = `${year}-${String(month).padStart(2, '0')}-${named[2].padStart(2, '0')}`;
    return validDate(date) ? date : '';
  }

  return '';
}

function readAmount(value) {
  const raw = String(value ?? '').trim().replace(/[−–—]/g, '-');
  if (!raw) return NaN;

  const isNegative =
    /^\s*\(/.test(raw) ||
    /^\s*-/.test(raw) ||
    /-\s*$/.test(raw) ||
    /\bDR\b/i.test(raw);

  const isPositive = /^\s*\+/.test(raw) || /\bCR\b/i.test(raw);

  let cleaned = raw
    .replace(/\b(?:USD|EUR|GBP|CAD|MXN|COP|BRL|CR|DR)\b/gi, '')
    .replace(/[$€£¥+\-\s()]/g, '');

  if (!cleaned) return NaN;

  // Handle comma decimal (e.g. 1.234,56) vs comma thousands (e.g. 1,234.56)
  if (/,\d{1,2}$/.test(cleaned) && !/\.\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replaceAll('.', '').replace(',', '.');
  } else {
    cleaned = cleaned.replaceAll(',', '');
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return NaN;

  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric)) return NaN;

  if (isNegative && !isPositive) return round(-numeric);
  return round(numeric);
}

function fromCSV(text, settings = {}) {
  const monthFirst = settings?.monthFirst !== false;
  const fallbackYear = new Date().getFullYear();
  const { data } = Papa.parse(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: header =>
      String(header || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, ''),
  });

  return data.map(row => {
    const get = name =>
      keys[name]
        .map(key => row[key])
        .find(value => value != null && String(value).trim() !== '');

    const debit = readAmount(get('debit'));
    const credit = readAmount(get('credit'));
    const type = String(get('type') || '').toLowerCase().trim();
    let amount = readAmount(get('amount'));

    if ((Number.isFinite(debit) && debit !== 0) || (Number.isFinite(credit) && credit !== 0)) {
      amount = round((Math.abs(Number.isFinite(credit) ? credit : 0)) - (Math.abs(Number.isFinite(debit) ? debit : 0)));
    } else if (Number.isFinite(amount)) {
      if (/\b(debit|withdraw|withdrawal|expense|purchase|payment|dr)\b/.test(type)) {
        amount = -Math.abs(amount);
      } else if (/\b(credit|deposit|income|refund|cr)\b/.test(type)) {
        amount = Math.abs(amount);
      }
    }

    return {
      date: readDate(get('date'), fallbackYear, monthFirst),
      name: cleanMerchantName(get('name')),
      amount,
    };
  });
}

function fromStatement(text, settings = {}, receipt = false) {
  const monthFirst = settings?.monthFirst !== false;
  const year = text.match(/\b(20\d{2})\b/)?.[1] || String(new Date().getFullYear());
  const datePattern = '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}(?:[-/.]\\d{2,4})?|[A-Za-z]{3,9}\\s+\\d{1,2}(?:,?\\s+20\\d{2})?)';
  const linePattern = new RegExp(`^(${datePattern})\\s+(.*)$`, 'i');
  const amountsPattern = /(?:[+\-−–]\s*)?(?:\(\s*)?(?:[$€£]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?(?:\s*\))?(?:\s*[CD]R\b)?[+\-−–]?/gi;

  const lines = String(text || '')
    .split(/\r?\n/)
    .map(line => line.replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);

  const entries = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const matched = line.match(linePattern);
    if (!matched) continue;

    const [, rawDate, rest] = matched;
    const parsedDate = readDate(rawDate, year, monthFirst);
    if (!parsedDate) continue;

    // Look ahead one line if no amount is on the same line as the date
    let details = rest;
    const sameLineMatches = [...details.matchAll(amountsPattern)].filter(m => /\d/.test(m[0]));
    if (!sameLineMatches.length && i + 1 < lines.length && !linePattern.test(lines[i + 1])) {
      const nextMatches = [...lines[i + 1].matchAll(amountsPattern)].filter(m => /\d/.test(m[0]));
      if (nextMatches.length) {
        details = `${details} ${lines[i + 1]}`;
        i += 1;
      }
    }

    const values = [...details.matchAll(amountsPattern)].filter(m => /\d/.test(m[0]));
    if (!values.length) continue;

    // Use the first transaction amount before any trailing balance column
    const chosen = values[0];
    const rawName = details.slice(0, chosen.index).trim();
    const name = cleanMerchantName(rawName);

    if (
      !name ||
      /(?:opening|closing|beginning|ending|available|previous|new)\s+balance|total\s+(?:payments|deposits|purchases|withdrawals|credits|debits)|subtotal|statement\s+period/i.test(name)
    ) {
      continue;
    }

    const parsedAmount = readAmount(chosen[0]);
    if (!Number.isFinite(parsedAmount) || parsedAmount === 0) continue;

    const isCredit =
      parsedAmount > 0 &&
      (/\b(?:deposit|payroll|direct\s*dep|salary|refund|interest|credit|cashback|transfer\s*in)\b/i.test(name) ||
        /\bCR\b/i.test(chosen[0]) ||
        /^\s*\+/.test(chosen[0]));

    entries.push({
      date: parsedDate,
      name,
      amount: isCredit ? Math.abs(parsedAmount) : -Math.abs(parsedAmount),
    });
  }

  if (entries.length || !receipt) return entries;

  const foundDate = [...text.matchAll(new RegExp(`\\b${datePattern}\\b`, 'gi'))]
    .map(match => readDate(match[0], year, monthFirst))
    .find(Boolean);

  const totalLine = [...lines].reverse().find(line => /^(?:grand\s+)?total(?:\s+(?:due|paid|amount))?\b/i.test(line));
  const totalMatches = totalLine ? [...totalLine.matchAll(amountsPattern)].filter(m => /\d/.test(m[0])) : [];
  const computed = totalMatches.at(-1)?.[0];

  const merchantLine = lines.find(
    line =>
      /^[A-Za-z][\w &'.-]{2,45}$/.test(line) &&
      !/^(?:receipt|invoice|subtotal|total|date|payment|tax|cash|change|card)\b/i.test(line)
  );

  if (!computed) return [];
  const amt = readAmount(computed);
  if (!Number.isFinite(amt) || amt === 0) return [];

  return [{
    date: foundDate || dayDate(),
    name: cleanMerchantName(merchantLine || 'Receipt'),
    amount: -Math.abs(amt),
  }];
}

function classifyTransaction(entry, rules) {
  const safeRules = Array.isArray(rules) ? rules : [];
  const normalized = cleanMerchantName(entry.name);
  const category = categorize(normalized, entry.amount, safeRules);
  return category || (entry.amount > 0 ? 'Income' : 'Uncategorized');
}

const textLines = content => {
  const lines = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const horizontal = item.transform[4];
    const vertical = item.transform[5];
    let line = lines.find(row => Math.abs(row.vertical - vertical) < 3);
    if (!line) {
      line = { vertical, items: [] };
      lines.push(line);
    }
    line.items.push({ horizontal, text: item.str });
  }
  return lines
    .sort((left, right) => right.vertical - left.vertical)
    .map(row =>
      row.items
        .sort((left, right) => left.horizontal - right.horizontal)
        .map(item => item.text)
        .join(' ')
    )
    .join('\n');
};

async function pdfEntries(file, settings, ocr, progress, signal) {
  const [pdfjs, workerUrl] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  if (signal.aborted) return [];
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    maxImageSize: 16_000_000,
  });
  try {
    const document = await task.promise;
    if (document.numPages > 15) throw new ImportReadError('PDF limit is 15 pages.');
    const entries = [];
    for (let index = 1; index <= document.numPages; index += 1) {
      if (signal.aborted) break;
      progress(`Reading PDF page ${index} of ${document.numPages}…`);
      const page = await document.getPage(index);
      const text = textLines(await page.getTextContent());
      if (text.trim().length > 25) {
        entries.push(...fromStatement(text, settings, true));
      } else {
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(2.3, 2200 / Math.max(original.width, original.height)),
        });
        const canvas = window.document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        entries.push(...fromStatement(await ocr(await canvasImage(canvas)), settings, true));
      }
    }
    return entries;
  } finally {
    await task.destroy();
  }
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
    try {
      await image.decode();
    } catch {
      throw new ImportReadError(
        isHeic
          ? 'This browser can’t read this HEIC photo. Choose a JPEG or PNG copy instead.'
          : 'Could not open this photo. Try a JPEG or PNG copy.'
      );
    }
    const scale = Math.min(1, 2800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvasImage(canvas);
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function readWithinLimit(read, signal, timeout) {
  if (signal.aborted) throw new Error('Import canceled.');
  const attempt = new AbortController();
  const stop = () => attempt.abort();
  const timer = setTimeout(stop, timeout);
  signal.addEventListener('abort', stop, { once: true });
  const stopped = new Promise((_, reject) => {
    attempt.signal.addEventListener(
      'abort',
      () => reject(new ImportReadError('The image reader stopped responding. Try again or use a CSV file.')),
      { once: true }
    );
  });
  try {
    return await Promise.race([stopped, Promise.resolve().then(() => read(attempt.signal))]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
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
    const unavailable = () =>
      reject(new ImportReadError('The image reader couldn’t start. Check your connection, try again, or use CSV.'));
    tesseract.default
      .createWorker('eng', 1, {
        workerPath: workerPath.default,
        corePath: corePath.default,
        langPath,
        workerBlobURL: false,
        errorHandler: unavailable,
      })
      .then(reader => {
        if (signal.aborted) return reader.terminate();
        resolve(reader);
      }, unavailable);
  });
}

export async function scanFiles(files, workspace, settings, progress, signal) {
  const existingTx = Array.isArray(workspace?.transactions) ? workspace.transactions : [];
  const known = new Set(existingTx.map(keyFor));
  const entries = [];
  const notices = [];
  let worker;

  const ocr = async source => {
    if (!worker) {
      progress('Loading the on-device text reader…');
      worker = await readWithinLimit(startImageReader, signal, 60000);
    }
    progress('Reading image text on this device…');
    try {
      return (await readWithinLimit(() => worker.recognize(source), signal, 90000)).data.text;
    } catch (error) {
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
      if (file.size > 15 * 1024 * 1024) {
        notices.push(`${file.name}: exceeds the 15 MB limit.`);
        continue;
      }
      try {
        let rows;
        const isHeic = /\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]$/.test(file.type);
        if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
          rows = fromCSV(await file.text(), settings);
        } else if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
          rows = await pdfEntries(file, settings, ocr, progress, signal);
        } else if (isHeic || /\.(?:jpe?g|png|webp)$/i.test(file.name) || /^image\/(?:jpeg|png|webp)$/.test(file.type)) {
          rows = fromStatement(await ocr(await preparePhoto(file, isHeic)), settings, true);
        } else {
          notices.push(`${file.name}: choose a CSV, PDF, JPEG, PNG, WebP, or compatible HEIC file.`);
          continue;
        }

        if (signal.aborted) break;
        const valid = rows.filter(
          row =>
            validDate(row.date) &&
            row.name &&
            row.name.trim() &&
            Number.isFinite(row.amount) &&
            row.amount !== 0 &&
            Math.abs(row.amount) <= 1e10
        );

        if (!valid.length) {
          notices.push(`${file.name}: no readable transactions. Try a CSV export or add them manually.`);
        } else if (valid.length < rows.length) {
          notices.push(`${file.name}: skipped ${rows.length - valid.length} incomplete or unreadable rows.`);
        }

        for (const row of valid) {
          if (entries.length >= 1000) break;
          const entry = {
            ...row,
            name: cleanMerchantName(row.name),
            id: id(),
          };
          const key = keyFor(entry);
          const duplicate = known.has(key);
          known.add(key);
          entries.push({
            ...entry,
            category: classifyTransaction(entry, workspace?.rules),
            duplicate,
          });
        }
      } catch (error) {
        if (signal.aborted) break;
        const message =
          error instanceof ImportReadError
            ? error.message
            : 'Could not read this file. Check that it is unlocked and clearly legible, or try a CSV export.';
        notices.push(`${file.name}: ${message}`);
      }
    }

    if (entries.length === 1000) {
      notices.push('Showing the first 1,000 entries. Split large files into smaller imports.');
    }
    return { entries, notices };
  } finally {
    if (worker) await worker.terminate();
  }
}
