# Vault Money project guide

See `CLAUDE.md` for architecture, conventions and run instructions. Key rules:

- `src/app.js` owns browser state, navigation and handlers. Escape interpolated user content with `esc` from `src/ui.js`.
- `src/model.js` holds validation and money math. Positive amounts are income, negative are expenses. Dates are local `YYYY-MM-DD`.
- Storage is Supabase with revision-checked saves; the AI and import endpoints live in `worker.js` and require a signed-in session.
