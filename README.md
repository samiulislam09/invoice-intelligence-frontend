# Web interface

Next.js (App Router), React and TypeScript, with [shadcn/ui](https://ui.shadcn.com) and Tailwind CSS. Colours are set in `app/globals.css`. Start the backend first (see [invoice-intelligence-backend](https://github.com/samiulislam09/invoice-intelligence-backend)).

```bash
npm install
cp .env.example .env.local     # then set API_KEY to the value in the backend's .env
npm run build && npm start     # http://127.0.0.1:3210   (npm run dev while developing)
```

| Page | What it does |
|---|---|
| Documents | Upload many files, follow progress, filter by status |
| A document | Original next to the extracted values. Clicking a value marks where it was read. Correct, approve, reprocess |
| Search | Exact words, similar meaning, or both, with filters |
| Cross-check | Compare a PDF with another PDF or a spreadsheet, invoice by invoice |

**The API key stays on the server.** The browser calls `/api/*` here, and
[`app/api/[...path]/route.ts`](app/api/%5B...path%5D/route.ts) adds the key and forwards the request. It refuses
requests from other sites and unknown host names. There is no login: anyone who can open this site can use it,
so it listens on `127.0.0.1` only. Put it behind your sign-in before exposing it.
