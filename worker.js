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
        // Skip to next model on high demand, rate limit, or unsupported model
        if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
          throw new Error(lastError);
        }
      } catch (err) {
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
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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

        const { filename = 'statement', mimeType = 'application/pdf', data } = await request.json();
        if (!data) return Response.json({ error: 'No file data provided.' }, { status: 400 });

        const systemPrompt = `You are a bank statement parser for a personal finance app.
Extract EVERY real transaction from the attached bank or credit card statement.

Rules:
1. Clean up merchant names (e.g. "POS DEBIT UBER EATS 8492" -> "Uber Eats").
2. Format every date as YYYY-MM-DD. Use the statement year if only MM/DD is shown.
3. Expenses, purchases, fees, and withdrawals MUST be negative numbers (e.g., -42.50).
4. Deposits, payroll, refunds, and credits MUST be positive numbers (e.g., 1250.00).
5. Ignore summary lines, opening/ending balances, and page headers.
6. Assign each transaction the best category from: housing, food, transport, bills, health, shopping, entertainment, subscriptions, travel, debt, income, transfer, other.
7. If this is a credit card statement with a New Balance / Statement Balance, include it in "debtUpdates". Otherwise return an empty array.

Return ONLY valid JSON matching this exact shape:
{
  "entries": [
    { "name": "Uber Eats", "amount": -24.50, "date": "2026-03-14", "category": "food" }
  ],
  "debtUpdates": [
    { "name": "Chase Sapphire", "statementBalance": 1240.55, "netActivityDelta": 0 }
  ],
  "notices": []
}`;

        const result = await callGemini(apiKey, {
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data } },
                { text: `Parse all transactions and balances from this statement file: ${filename}` },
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
