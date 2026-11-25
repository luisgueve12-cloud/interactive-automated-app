export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/ai' && request.method === 'POST') {
      try {
        const apiKey = env.GEMINI_API_KEY;
        if (!apiKey) {
          return Response.json({ error: 'Missing GEMINI_API_KEY in Cloudflare.' }, { status: 500 });
        }

        const { message, lang = 'en', summary = {} } = await request.json();
        if (!message) {
          return Response.json({ error: 'No message provided.' }, { status: 400 });
        }

        const systemPrompt = `You are Vault, a friendly personal finance assistant.
Reply in ${lang === 'es' ? 'Spanish' : 'English'}.
User's current financial snapshot: ${JSON.stringify(summary)}

Rules:
1. If the user asks for financial advice (e.g., "should I buy this $70 item?"), give a short, honest answer based on their snapshot and set "action" to null.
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

        const res = await fetch(
         `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: message }] }],
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: { responseMimeType: 'application/json' },
            }),
          }
        );

        const data = await res.json();
        if (!res.ok) {
          return Response.json({ error: data?.error?.message || 'Gemini API error.' }, { status: 502 });
        }

        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return Response.json({ error: 'AI returned an empty response.' }, { status: 502 });
        }

        return Response.json(JSON.parse(rawText));
      } catch (err) {
        return Response.json({ error: err.message || 'AI request failed.' }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
