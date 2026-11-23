# Vault Money project guide

- `src/app.js` owns the browser state, navigation, and event handlers. `src/views.js`, `src/dialogs.js`, `src/ui.js`, and `src/styles.css` define the dashboard and its UI. Escape interpolated user content with `esc` from `src/ui.js`.
- `src/model.js` contains shared validation and financial calculations. Positive amounts are income; negative amounts are expenses. Dates are local calendar dates serialized as `YYYY-MM-DD`, and currency settings change formatting rather than converting amounts.
- `src/importer.js` parses statement data in the browser. Source files are never uploaded; save only entries selected and reviewed by the user. Keep PDF and OCR dependencies lazy-loaded.
- `netlify/server/index.mjs` owns `/api/workspace`. It verifies a Netlify Identity session before resolving the owner and uses optimistic revisions to prevent concurrent writes from silently overwriting data. Keep unsigned demo sessions separate from empty, private accounts.
- `db/schema.ts` is the Drizzle schema. Update it and generate a migration with `npx drizzle-kit generate --name <description>` for schema changes. Keep the Netlify Identity feature marker and use Node.js 24 or newer.
