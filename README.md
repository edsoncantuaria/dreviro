# Datvik

Migrate a Microsoft Access database (`.mdb` / `.accdb`) to the web: upload the
file, inspect every table, field and Access type with a row preview, migrate,
then keep editing the records in the browser and export CSV, JSON or SQL
whenever needed.

![Datvik landing](docs/assets/landing-1440.png)
![Migration sheet](docs/assets/folha-1440.png)
![Table records](docs/assets/crud-1440.png)
![Mobile](docs/assets/folha-390.png)

## What it does

- Account with real session (HttpOnly cookie, scrypt-hashed password) and
  password recovery by e-mail through SMTP.
- Company workspace with logo upload (preview, replace, remove; validated by
  magic bytes).
- Import `.mdb`/`.accdb` (Jet 3 – ACE 17, optional file password), parsed on
  the server with [`mdb-reader`](https://github.com/andipaetzold/mdb-reader).
- Inspection before migrating: tables, fields, Access types, row counts,
  preview rows, and the Access → web type mapping with warnings
  (attachment/OLE, GUID, bigint).
- One migration sheet for every table (search and warning chips, fields and
  warnings on demand, exports in the actions menu, actionable toasts).
- Generated CRUD per imported table: dense list, search, column sorting,
  pagination, create/edit/delete with per-type validation.
- Export CSV, JSON and SQL (`CREATE TABLE` + `INSERT`) per table or for the
  whole migration, plus a migration report.
- Plans with file/table/migration limits; card checkout in 1–12 installments
  or half now and the rest later, via Mercado Pago or Stripe, with
  signature-verified webhooks. No provider configured means a clear error,
  never a fake receipt.
- Interface in Portuguese (pt-BR), English and Spanish.

## Stack

React + Vite + TypeScript, Hono on Node 24, `node:sqlite`, Public Sans.

## Run locally

```sh
npm ci
npm run build
npm start          # http://localhost:8787
```

Development: `npm run dev` (Vite on 5173, proxying `/api` to 8787 — run
`npx tsx server/index.ts` in another terminal).

## Configuration

Copy `.env.example` to `.env` and fill in what you use. All values are read
from the environment; nothing secret lives in the repository.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default 8787) |
| `DATVIK_DB` | SQLite file path (default `data/datvik.db`) |
| `APP_URL` | Public base URL, used in e-mail links and payment returns |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Password-recovery e-mail. Without SMTP, recovery fails with a visible error. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe checkout + webhook (`POST /api/webhooks/stripe`) |
| `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` | Mercado Pago checkout + webhook (`POST /api/webhooks/mercadopago`) |

## Deploy (Docker / VPS)

```sh
cp .env.example .env   # fill in APP_URL, SMTP and payment keys
docker compose up -d --build
```

The SQLite database lives in the `datvik-data` volume. Put a reverse proxy
with HTTPS in front and point the payment providers' webhooks at
`https://your-domain/api/webhooks/stripe` and
`https://your-domain/api/webhooks/mercadopago`.

## Tests

```sh
npm run check       # typecheck + lint
npm test            # Vitest unit tests (incl. parsing the sample .accdb)
npm run test:e2e    # Playwright full flow
npm run screenshots # captures at 390/768/1366/1440
```

The sample database in `test/fixtures/access-sample.accdb` comes from the
`mdb-reader` test suite (MIT) and doubles as the in-app downloadable example.

## License

MIT — see [LICENSE](LICENSE). Português: [README.pt-BR.md](README.pt-BR.md) ·
Español: [README.es.md](README.es.md)
