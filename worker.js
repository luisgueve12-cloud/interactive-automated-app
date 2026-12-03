const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
];

async function callGemini(apiKey, payload) {
  let lastError = 'Gemini API error.';
  for (let round = 0; round < 3; round++) {
    for (const model of MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
        const data = await res.json();
        if (res.ok) {
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) return JSON.parse(rawText);
          lastError = 'AI returned an empty response.';
          continue;
        }
        lastError = data?.error?.message || `Gemini error (${res.status})`;
        if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
          const fatal = new Error(lastError);
          fatal.fatal = true;
          throw fatal;
        }
      } catch (err) {
        if (err.fatal) throw err;
        lastError = err.message || lastError;
      }
    }
    if (round < 2) {
      const waitMs = 1500 * Math.pow(2, round) + Math.floor(Math.random() * 500);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw new Error(lastError);
}

const SUPABASE_URL = 'https://pjlprqlsbxinltrbtdaf.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_S1sdFn5vL9hALOmLaK2v7Q_EovZYGsE';
const MAX_BODY_BYTES = 12 * 1024 * 1024;

// Spending the Gemini key requires a valid Supabase session, a same-origin caller, and a bounded body.
async function guardAi(request, url) {
  if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) {
    return Response.json({ error: 'Request not allowed.' }, { status: 403 });
  }
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) {
    return Response.json({ error: 'That file is too large. Try a smaller statement.' }, { status: 413 });
  }
  const token = request.headers.get('authorization')?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return Response.json({ error: 'Sign in to use AI features.' }, { status: 401 });
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
  }).catch(() => null);
  if (!res) return Response.json({ error: 'Could not verify your sign-in. Try again.' }, { status: 503 });
  if (!res.ok) return Response.json({ error: 'Your session expired. Sign in again.' }, { status: 401 });
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'POST' && (url.pathname === '/api/ai' || url.pathname === '/api/import')) {
      const denied = await guardAi(request, url);
      if (denied) return denied;
    }

    if (url.pathname === '/api/ai' && request.method === 'POST') {
      try {
        const apiKey = env.GEMINI_API_KEY;
        if (!apiKey) return Response.json({ error: 'Missing GEMINI_API_KEY in Cloudflare.' }, { status: 500 });

        const { message, lang = 'en', summary = {} } = await request.json();
        if (!message) return Response.json({ error: 'No message provided.' }, { status: 400 });

        const systemPrompt = `You are Vault, a friendly personal finance assistant.
Reply in ${lang === 'es' ? 'Spanish' : 'English'}.
User's current financial snapshot: ${JSON.stringify(summary)}

Rules:
1. If the user asks for financial advice, give a short, honest answer based on their snapshot and set "action" to null.
2. If the user asks to log an expense, income, bill, goal, or debt, set "action" to the matching object and confirm what you did in "reply".
3. Always return ONLY valid JSON matching this exact shape:
{
  "reply": "Short conversational response",
  "action": null | {
    "type": "transaction" | "bill" | "goal" | "debt",
    "name": "Item name",
    "amount": -15.50,
    "category": "food",
    "day": 15,
    "target": 500,
    "saved": 0,
    "balance": 1000,
    "minimum": 35,
    "apr": 19.99
  }
}
For transactions: expenses MUST be negative numbers (e.g., -15), income MUST be positive numbers (e.g., 1200).`;

        const result = await callGemini(apiKey, {
          contents: [{ role: 'user', parts: [{ text: message }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: { responseMimeType: 'application/json' },
        });
        return Response.json(result);
      } catch (err) {
        return Response.json({ error: err.message || 'AI request failed.' }, { status: 500 });
      }
    }

    if (url.pathname === '/api/import' && request.method === 'POST') {
      try {
        const apiKey = env.GEMINI_API_KEY;
        if (!apiKey) return Response.json({ error: 'Missing GEMINI_API_KEY in Cloudflare.' }, { status: 500 });

        const { filename = 'statement', mimeType = 'application/pdf', data, knownAccounts = [] } = await request.json();
        if (!data) return Response.json({ error: 'No file data provided.' }, { status: 400 });

        const systemPrompt = `You are a universal bank and credit card statement parser for a personal finance app.
Read the attached statement, identify the exact bank/issuer and whether it is a bank account or a credit card, and extract EVERY real transaction.

Known user accounts (match these exact names if the statement belongs to one of them):
${JSON.stringify(knownAccounts)}

Step 1 — Account Detection:
- Read headers, logos, footers, and account summaries to identify:
  - "institution": e.g. "Chase", "Discover", "DoorDash", "Uber Pro / Branch", "Bank of America", etc.
  - "accountType": MUST be one of "checking", "savings", or "credit_card".
    * Credit card indicators: "New Balance", "Minimum Payment Due", "Credit Limit", "APR", "Cashback Bonus", "Statement Balance", "Purchases & Adjustments".
    * Checking/Savings indicators: "Beginning Balance", "Ending Balance", "Deposits and Additions", "ATM & Debit Card Withdrawals", "Direct Deposit", "Routing Number".
  - "accountName": Clean, specific label combining institution + product/type (e.g., "Chase Checking", "DoorDash Checking", "Uber Branch Pro Checking", "Chase Credit Card", "Discover Credit Card").
  - "last4": Last 4 digits of the account/card number if shown, otherwise "".
  - "endingBalance": Ending or Statement Balance as a positive number, or null if not shown.
  - "minimumPayment": Minimum payment due (credit cards only), or null.
  - "apr": Purchase APR percentage (credit cards only), or null.

Step 2 — Transaction Rules:
1. Clean up merchant names (e.g., "POS DEBIT UBER EATS 8492" -> "Uber Eats").
2. Format every date as YYYY-MM-DD. Use the statement period year if only MM/DD is shown.
3. Sign rules:
   - On CHECKING/SAVINGS: purchases, debit charges, fees, and withdrawals MUST be negative (-). Payroll, gig payouts (DoorDash, Uber, Veho), deposits, and refunds MUST be positive (+).
   - On CREDIT CARDS: purchases, fees, and interest MUST be negative (-). Card payments, statement credits, and refunds MUST be positive (+).
4. Categorize accurately using ONLY: housing, food, transport, bills, health, shopping, entertainment, subscriptions, travel, debt, income, transfer, other.
   - Payments to a credit card from checking (e.g. "Payment to Chase Card", "Discover E-Payment") MUST be categorized as "debt".
   - Transfers between the user's own accounts (e.g. "Transfer to Checking", "Branch Instant Payout") MUST be categorized as "transfer".
5. Ignore summary rows, opening/ending balance lines, and page headers.

Return ONLY valid JSON matching this exact shape:
{
  "account": {
    "institution": "Chase",
    "accountName": "Chase Credit Card",
    "accountType": "credit_card",
    "last4": "4321",
    "endingBalance": 1240.55,
    "minimumPayment": 35,
    "apr": 21.99
  },
  "entries": [
    { "name": "Amazon", "amount": -42.74, "date": "2026-03-14", "category": "shopping" }
  ],
  "notices": []
}`;

        const result = await callGemini(apiKey, {
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data } },
                { text: `Detect the bank/card account and parse all transactions from: ${filename}` },
              ],
            },
          ],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: { responseMimeType: 'application/json' },
        });

        return Response.json(result);
      } catch (err) {
        return Response.json({ error: err.message || 'Statement parsing failed.' }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
