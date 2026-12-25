# Document Intelligence System: web interface

Upload invoices and receipts, watch them being processed, review and correct the values next to the original, search, and
cross-check two documents. Built with Next.js (App Router), React, TypeScript, [shadcn/ui](https://ui.shadcn.com) and Tailwind CSS.

This is the frontend. The backend, with the project overview, measured results and architecture, is in
**[invoice-intelligence-backend](https://github.com/samiulislam09/invoice-intelligence-backend)**.

![A wrong total is explained, and the value is marked on the page](docs/review.png)

## Set up

You need Node 20+ and the backend running (see its README).

```bash
npm install
cp .env.example .env.local     # then set API_KEY to the value in the backend's .env
npm run build && npm start     # http://127.0.0.1:3210   (npm run dev while developing)
```

Colours are set in `app/globals.css`.

## Pages

| Page | What it does |
|---|---|
| Log in, Sign up | Every user sees only their own documents |
| Documents | Upload many files, follow progress, filter by status |
| A document | Original next to the extracted values. Clicking a value marks where it was read. Correct, approve, reprocess |
| Search | Exact words, similar meaning, or both, with filters |
| Cross-check | Compare a PDF with another PDF or a spreadsheet, invoice by invoice |

## Security

**The API key stays on the server.** The browser calls `/api/*` here, and
[`app/api/[...path]/route.ts`](app/api/%5B...path%5D/route.ts) adds the key and forwards the request. It refuses
requests from other sites and unknown host names. After logging in, the session token is kept in a cookie that scripts on the
page can't read. Without a session, [`proxy.ts`](proxy.ts) leads to the login page, and the backend refuses every request.
The site listens on `127.0.0.1`. To expose it, put HTTPS in front and add its name to `ALLOWED_HOSTS`.

## Tests

```bash
npm run typecheck
npm run test:e2e       # about 1 minute, needs Google Chrome
```

The browser tests start the real backend with an empty temporary database next to this site, so your own documents are not
touched. They need the backend's setup to be done and its database running. The backend is looked for in `../backend` and
`../invoice-intelligence-backend`, or set `BACKEND_DIR`. Without Chrome: `npx playwright install chromium`, then
`E2E_CHANNEL=chromium npm run test:e2e`.

## Project layout

```
app/            pages, and api/[...path] which forwards to the backend
components/     page view, invoice form, navigation, login form, and shadcn/ui in ui/
lib/            API types and calls, session, formatting
proxy.ts        leads to the login page when there is no session
e2e/            browser tests
```
