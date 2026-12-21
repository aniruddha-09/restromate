# Pass

Orders, tables, kitchen and billing for one restaurant, sharing the same live data.
See `PLAN.md` for the data model, rules and folder plan.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Data is saved in your browser; "Reset demo" restores the sample data.

| Command | What it does |
|---|---|
| `npm test` | Rules: bills, tax, splits, status changes, undo, saving |
| `npm run typecheck` | Type checking |
| `npm run lint` | Linting |
| `npm run build` | Production build |
