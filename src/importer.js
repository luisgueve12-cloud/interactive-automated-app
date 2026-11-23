import { categorize, id, normalizeCategory, round } from './model.js';

const CREDIT_CARD_SIGNALS = [
  /\bcredit\s*card\b/i,
  /\bstatement\s*balance\b/i,
  /\bminimum\s*payment\s*(due)?\b/i,
  /\bcredit\s*limit\b/i,
  /\bnew\s*balance\b/i,
  /\bprevious\s*balance\b/i,
  /\bapr\b/i,
  /\bautopay\b/i,
  /\bpayment\s*[-–—]?\s*thank\s*you\b/i,
  /\bcard\s*ending\s*(in)?\s*\d{4}\b/i,
  /\b(visa|mastercard|amex|american\s*express|discover)\b/i,
];

const CHECKING_SIGNALS = [
  /\bchecking\b/i,
  /\bshare\s*draft\b/i,
  /\bbeginning\s*balance\b/i,
  /\bending\s*balance\b/i,
  /\bopening\s*balance\b/i,
  /\bclosing\s*balance\b/i,
  /\bdirect\s*dep(osit)?\b/i,
  /\bpayroll\b/i,
  /\bach\s*(credit|debit)\b/i,
  /\boverdraft\b/i,
  /\bavailable\s*balance\b/i,
];

const KNOWN_CARD_PATTERNS = [
  { label: 'American Express', regex: /\b(american\s*express|amex|blue\s*cash|gold\s*card|platinum\s*card)\b/i },
  { label: 'Chase Card', regex: /\b(chase|sapphire|freedom\s*(unlimited|flex)?|slate)\b/i },
  { label: 'Capital One', regex: /\b(capital\s*one|quicksilver|savor|venture)\b/i },
  { label: 'Discover Card', regex: /\bdiscover(\s*it)?\b/i },
  { label: 'Citi Card', regex: /\b(citi|citibank|double\s*cash|custom\s*cash)\b/i },
  { label: 'Apple Card', regex: /\bapple\s*card\b/i },
  { label: 'Wells Fargo Card', regex: /\b(wells\s*fargo|active\s*cash|autograph)\b/i },
  { label: 'Bank of America Card', regex: /\b(bank\s*of\s*america|bofa|customized\s*cash)\b/i },
];

const PAYMENT_DESCRIPTION_PATTERNS = [
  /\b(payment\s*thank\s*you|autopay|auto\s*pay|online\s*payment|mobile\s*payment|bill\s*pay(ment)?|card\s*payment|payment\s*received|thank\s*you\s*payment)\b/i,
];

const INCOME_DESCRIPTION_PATTERNS = [
  /\b(direct\s*dep(osit)?|payroll|paycheck|salary|wage|deposit|refund|cashback|rebate|dividend|interest\s*earned|transfer\s*from)\b/i,
];

export function detectAccountType(sampleText = '', rows = []) {
  const combined = `${sampleText}\n${rows.map(r => (Array.isArray(r) ? r.join(' ') : String(r))).join('\n')}`;
  let ccScore = 0;
  let chkScore = 0;

  for (const pattern of CREDIT_CARD_SIGNALS) {
    if (pattern.test(combined)) ccScore += 2;
  }
  for (const pattern of CHECKING_SIGNALS) {
    if (pattern.test(combined)) chkScore += 2;
  }

  const lower = combined.toLowerCase();
  if (lower.includes('payment') && (lower.includes('balance') || lower.includes('statement'))) {
    ccScore += 1;
  }
  if (lower.includes('direct deposit') || lower.includes('payroll')) {
    chkScore += 2;
  }

  if (ccScore > chkScore) return 'credit_card';
  if (chkScore > ccScore) return 'checking';
  return 'unknown';
}

export function detectCardName(text = '', debts = [], fileName = '') {
  const haystack = `${fileName}\n${text}`;

  // 1. Check if any existing debt account name matches in the statement
  for (const debt of debts) {
    const cleanName = String(debt?.name || '').trim();
    if (cleanName.length >= 3) {
      const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(haystack)) {
        return cleanName;
      }
    }
  }

  // 2. Check known card brands/products
  let baseLabel = '';
  for (const item of KNOWN_CARD_PATTERNS) {
    if (item.regex.test(haystack)) {
      baseLabel = item.label;
      break;
    }
  }

  // 3. Extract ending digits if present (e.g., "ending in 4821" or "••4821")
  const last4Match = haystack.match(/(?:card\s*(?:ending\s*(?:in)?|number)?|acct\s*(?:ending\s*(?:in)?|#)?|[•*x]{2,})\s*(\d{4})\b/i);
  const last4 = last4Match ? ` ••${last4Match[1]}` : '';

  if (baseLabel) return `${baseLabel}${last4}`;
  if (last4) return `Credit Card${last4}`;
  return 'Credit Card';
}

function extractStatementBalance(text = '') {
  const patterns = [
    /(?:new\s*balance|statement\s*balance|current\s*balance|ending\s*balance)\s*[:\-]?\s*\$?\s*([\d,]+\.\d{2})/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val >= 0) return round(val);
    }
  }
  return null;
}

function parseDate(raw, monthFirst = true) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';

  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const slashMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (slashMatch) {
    let [, first, second, year] = slashMatch;
    if (year.length === 2) year = Number(year) >= 70 ? `19${year}` : `20${year}`;
    const month = monthFirst ? first : second;
    const day = monthFirst ? second : first;
    const mNum = Number(month);
    const dNum = Number(day);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return `${year}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return '';
}

function parseAmount(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const str = String(raw || '').trim();
  if (!str) return NaN;
  const isParenNegative = /^\(.*\)$/.test(str);
  const hasMinus = /-/.test(str) || /\b(dr|debit)\b/i.test(str);
  const hasPlus = /\b(cr|credit)\b/i.test(str);
  const numeric = Number(str.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric)) return NaN;
  if (isParenNegative || (hasMinus && !hasPlus)) return -Math.abs(numeric);
  return numeric;
}

function normalizeEntry(rawName, rawAmount, rawDate, accountType, accountLabel, rules, monthFirst) {
  const name = String(rawName || '').replace(/\s+/g, ' ').trim();
  const date = parseDate(rawDate, monthFirst);
  let amount = parseAmount(rawAmount);
  if (!name || !date || !Number.isFinite(amount) || amount === 0) return null;

  const isPayment = PAYMENT_DESCRIPTION_PATTERNS.some(p => p.test(name));
  const isIncomeKeyword = INCOME_DESCRIPTION_PATTERNS.some(p => p.test(name));

  if (accountType === 'credit_card') {
    if (isPayment) {
      amount = Math.abs(amount);
    } else if (amount > 0 && !isIncomeKeyword) {
      amount = -Math.abs(amount);
    }
  } else if (accountType === 'checking') {
    if (isIncomeKeyword && !isPayment && amount < 0) {
      amount = Math.abs(amount);
    } else if (!isIncomeKeyword && !isPayment && amount > 0 && /\b(debit|pos|purchase|withdrawal|fee)\b/i.test(name)) {
      amount = -Math.abs(amount);
    }
  }

  amount = round(amount);
  const category = normalizeCategory(categorize(name, amount, rules), amount);
  return {
    id: id(),
    name: accountType === 'credit_card' && accountLabel ? `${name} (${accountLabel})` : name,
    amount,
    date,
    category,
    sourceAccountType: accountType,
    accountLabel: accountLabel || '',
    isCardPayment: accountType === 'credit_card' && isPayment,
  };
}

function splitDelimitedLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseDelimitedText(text, accountType, accountLabel, rules, monthFirst) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];

  const sampleLine = lines.find(l => l.includes(',') || l.includes('\t')) || lines[0];
  const delimiter = sampleLine.includes('\t') && !sampleLine.includes(',') ? '\t' : ',';
  const rows = lines.map(l => splitDelimitedLine(l, delimiter));

  const entries = [];
  for (const cols of rows) {
    if (cols.length < 2) continue;
    if (/^(date|posting\s*date|trans\s*date)/i.test(cols[0]) && /(description|merchant|amount|debit|credit)/i.test(cols.join(' '))) {
      continue;
    }

    const dateCol = cols.find(c => parseDate(c, monthFirst)) ?? cols[0];
    const amountCol = [...cols].reverse().find(c => !Number.isNaN(parseAmount(c)) && !parseDate(c, monthFirst)) ?? cols[cols.length - 1];
    const descCol = cols.find(c => c !== dateCol && c !== amountCol && /[a-zA-Z]/.test(c)) ?? cols[1] ?? '';

    const entry = normalizeEntry(descCol, amountCol, dateCol, accountType, accountLabel, rules, monthFirst);
    if (entry) entries.push(entry);
  }
  return entries;
}

function parseFreeformLines(text, accountType, accountLabel, rules, monthFirst) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const entries = [];
  const lineRegex = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?)\s+(.+?)\s+(-?\$?\(?[\d,]+\.\d{2}\)?(?:\s*(?:CR|DR))?)$/i;

  for (const line of lines) {
    const match = line.match(lineRegex);
    if (!match) continue;
    const [, rawDate, rawName, rawAmount] = match;
    const entry = normalizeEntry(rawName, rawAmount, rawDate, accountType, accountLabel, rules, monthFirst);
    if (entry) entries.push(entry);
  }
  return entries;
}

async function extractTextFromFile(file) {
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.pdf')) {
    try {
      const pdfjsLib = await import('pdfjs-dist');
      const buffer = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: buffer }).promise;
      const pagesText = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        pagesText.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
      }
      return pagesText.join('\n');
    } catch {
      return await file.text().catch(() => '');
    }
  }
  return await file.text().catch(() => '');
}

export async function scanFiles(files, workspace = {}, options = {}, onProgress = () => {}, signal) {
  const rules = Array.isArray(workspace?.rules) ? workspace.rules : [];
  const debts = Array.isArray(workspace?.debts) ? workspace.debts : [];
  const monthFirst = options?.monthFirst !== false;
  const entries = [];
  const notices = [];
  const debtUpdates = [];

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i];
    onProgress(`Reading ${file.name} (${i + 1} of ${files.length})…`);

    const text = await extractTextFromFile(file);
    if (!text.trim()) {
      notices.push(`Could not read text from "${file.name}". If it's a scanned image PDF, try exporting a CSV or text statement.`);
      continue;
    }

    const detectedType = detectAccountType(text);
    const cardName = detectedType === 'credit_card' ? detectCardName(text, debts, file.name) : '';
    const statementBalance = detectedType === 'credit_card' ? extractStatementBalance(text) : null;

    const parsed = text.includes(',') || text.includes('\t')
      ? parseDelimitedText(text, detectedType, cardName, rules, monthFirst)
      : parseFreeformLines(text, detectedType, cardName, rules, monthFirst);

    const finalEntries = parsed.length ? parsed : parseFreeformLines(text, detectedType, cardName, rules, monthFirst);
    entries.push(...finalEntries);

    if (detectedType === 'credit_card') {
      // Net debt delta from entries: negative amounts are charges (+debt), positive payments reduce debt (-debt)
      const netActivityDelta = round(finalEntries.reduce((sum, item) => sum + (-item.amount), 0));
      debtUpdates.push({
        name: cardName,
        statementBalance,
        netActivityDelta,
      });
      notices.push(`${file.name}: Credit card (${cardName}) — ${finalEntries.length} ${finalEntries.length === 1 ? 'entry' : 'entries'}${statementBalance !== null ? `, statement balance $${statementBalance.toFixed(2)}` : `, net balance change ${netActivityDelta >= 0 ? '+' : ''}${netActivityDelta.toFixed(2)}`}.`);
    } else if (detectedType === 'checking') {
      notices.push(`${file.name}: Checking statement — ${finalEntries.length} ${finalEntries.length === 1 ? 'entry' : 'entries'}.`);
    } else {
      notices.push(`${file.name}: Statement — ${finalEntries.length} ${finalEntries.length === 1 ? 'entry' : 'entries'}.`);
    }
  }

  return { entries, notices, debtUpdates };
}
