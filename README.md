# Vault Money

Vault is a personal finance workspace for tracking transactions, planning bills, and seeing progress toward savings goals. Explore with sample data or sign in to start a private workspace. Changes in the demo reset on refresh and aren’t copied into private accounts.

## What you can do

- View cash flow and spending breakdowns, then filter or export the underlying transactions.
- Import CSV statements, PDFs, and JPEG, PNG, WebP, or browser-supported HEIC receipt photos using the native file picker or drag and drop. Vault reads files in the browser and flags possible duplicates. Review categories, amounts, and dates before saving anything. CSV is the most reliable format; PDF layouts and OCR accuracy vary.
- Set category rules, review suggested recurring bills, and see upcoming dates on the bill calendar. These automations don’t connect to banks, transfer money, or make payments.
- Track budgets and savings, compare estimated debt payoff strategies, and complete money habits challenges. The daily spending allowance is a planning estimate based on the data entered, not a live bank balance.

## Run locally

Use Node.js 24 or later and npm:

```sh
npm ci
npm run dev
```

This runs the Vite frontend and its demo. Use a deployed Netlify environment to exercise sign-in, email confirmation, and private workspace storage end to end.

The frontend uses JavaScript, CSS, SVG, and Vite. Netlify Identity provides accounts, and a Netlify Server API stores private workspace data in Netlify Database via Drizzle. Migrations are applied by Netlify during deployment. Imports use Papa Parse, PDF.js, and browser-side Tesseract OCR; the OCR language model loads from Vault on first use. PDF reports use jsPDF.

Production and Deploy Previews verify logins against this project's primary Netlify Identity endpoint. If you deploy Vault to a different Netlify project, update `identityEndpoint` in `netlify/server/index.mjs` to that project's primary site URL and Identity user path before enabling sign-ins.
