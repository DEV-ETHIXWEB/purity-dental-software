# Purity

Software for running a dental practice: scheduling, patient records, billing and messages. There is one portal each for dentists, hygienists, the front desk, admins and patients.

**Putting it online for a real practice?** Follow [docs/GO-LIVE.md](docs/GO-LIVE.md).

## Run it on your computer

You need Node 22 and Postgres 16.

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a local database.
2. Install, create the tables, add sample data and start:

```bash
npm install
```

```bash
npx prisma migrate deploy
```

```bash
npm run db:sample
```

```bash
npm run dev
```

3. Open http://localhost:3000. The sample sign-ins and their password are in `prisma/seed.ts`. Sample data only loads into a database on your own computer.

## Check a change

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Types |
| `npm run lint` | Code rules |
| `npm test` | The rules behind bookings, bills, permissions and dates |
| `npm run test:e2e` | Pages, redirects and security headers with the database down, and with every setting blank |
| `npm run build && npm run test:flows` | Whole visits in a real browser: every role, every page at 4 screen sizes, payments, emails and attacks |

`test:flows` makes its own database, `purity_flows`, with stand-ins for email and Stripe. It never touches yours. Put `FLOWS_BROWSER=webkit` (Safari's engine) or `FLOWS_BROWSER=firefox` in front to run it in another browser. It needs `openssl` and `pdftotext` on the computer.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/app` | Pages, one folder per portal, and the few API routes |
| `src/components` | What the pages are built from |
| `src/lib/actions` | Everything that changes data |
| `src/lib/data` | Everything that reads data |
| `src/lib/auth` | Sign-in, sessions, roles and permissions |
| `prisma` | Tables, their updates and the sample data |

## Rules to keep

- Every action checks who is asking on the server (`requirePermission`), and looks records up inside that person's practice. Hiding a button is not enough.
- Patient records are never deleted. They are archived, voided or hidden. The one exception is a treatment step that is still only planned, and the activity log keeps what it said.
- Money is whole cents. Times are stored in UTC and shown in the practice's time zone.
- Forms people meet before signing in use `formProps`, so a tap before the page is ready can't put a password in the address.
- Treatment, balances and message text never go into emails. Stripe gets an invoice number and an amount. Logs get no patient details. Use `reportFailure` to log an error.
- Table changes go through a new folder in `prisma/migrations`. Never edit one that has already run.
